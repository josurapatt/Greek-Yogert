import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { execFileSync } from "node:child_process";
import { defaultProducts, normalizeProduct } from "../src/data";
import {
  effectiveProductOptionGroups,
  fallbackOptionGroups,
  maxOptionGroupsPerCatalogue,
  mergeOptionGroupsWithFallback,
  normalizeOptionGroup,
  productOptionGroupAssignments,
} from "../src/optionCatalogue";
import {
  buildPublicProjection,
  diffPublicProjection,
  projectionFingerprint,
} from "../src/publicProjection";
import {
  assertOptionChoiceCount,
  normalizeLegacyPrivateOptionGroupDocument,
  normalizePrivateOptionChoiceDocument,
  normalizePrivateOptionGroupDocument,
  optionChoiceReadLimit,
  serializePrivateOptionChoice,
  serializePrivateOptionGroup,
} from "../src/optionCataloguePersistence";
import { normalizePackagingPricing } from "../src/lib";
import { normalizePromotionsSettings } from "../src/utils/discountPricing";
import type {
  OptionGroup,
  Product,
  PromotionsSettings,
  SeparatedPackagingPricing,
  ToppingAvailability,
} from "../src/types";

const productionProject = "greek-yogert";
const uatProject = "greek-yogert-customer-uat-2026";
const offlineProject = "offline-review";
const applyConfirmation = "APPLY_PUBLIC_PROJECTION";
const approvedWriteNamespaces = [
  "optionGroups/*",
  "optionGroups/*/choices/*",
  "publicOptionGroups/*",
  "publicMenu/*",
  "publicSettings/toppingAvailability",
  "publicSettings/promotions",
  "publicSettings/packagingPricing",
  "publicSettings/customerRequestPolicy",
  "publicProjectionControl/current",
] as const;
const forbiddenNamespaces = [
  "users/*",
  "orders/*",
  "customerOrderRequests/*",
  "counters/*",
  "history/*",
  "reports/*",
  "products/*",
  "settings/*",
] as const;

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function required(name: string): string {
  const value = argument(name);
  if (!value || value.startsWith("--")) throw new Error(`Missing --${name}`);
  return value;
}

function exactCurrentValue(actual: unknown, expected: unknown): boolean {
  if (actual === undefined) return false;
  return projectionFingerprint(actual) === projectionFingerprint(expected);
}

function assertProductDocuments(
  products: Array<{ documentId: string; product: Product }>,
) {
  const mismatches = products.flatMap(({ documentId, product }) =>
    product.id === documentId
      ? []
      : [{ documentId, embeddedId: product.id ?? null }],
  );
  if (mismatches.length)
    throw new Error(
      `Private product document IDs do not match embedded IDs: ${JSON.stringify(mismatches)}`,
    );
  if (
    new Set(products.map(({ documentId }) => documentId)).size !==
    products.length
  )
    throw new Error("Private product source contains duplicate document IDs");
}

function assertGroupDocuments(
  groups: Array<{ documentId: string; group: OptionGroup }>,
) {
  const mismatches = groups.flatMap(({ documentId, group }) =>
    group.id === documentId
      ? []
      : [{ documentId, embeddedId: group.id ?? null }],
  );
  if (mismatches.length)
    throw new Error(
      `Private option-group document IDs do not match embedded IDs: ${JSON.stringify(mismatches)}`,
    );
  if (
    new Set(groups.map(({ documentId }) => documentId)).size !== groups.length
  )
    throw new Error(
      "Private option-group source contains duplicate document IDs",
    );
  if (groups.length > maxOptionGroupsPerCatalogue)
    throw new Error(
      "Private option-group source exceeds the bounded read limit",
    );
}

interface ExistingProjectionState {
  privateGroups: Record<string, unknown>;
  publicMenu: Record<string, unknown>;
  publicGroups: Record<string, unknown>;
  publicAvailability?: unknown;
  publicPromotions?: unknown;
  publicPackagingPricing?: unknown;
  publicRequestPolicy?: unknown;
  control?: unknown;
}

function collectProductCatalogueMismatches(
  products: Product[],
  catalogue: OptionGroup[],
) {
  const byId = new Map(catalogue.map((group) => [group.id, group]));
  const mismatches: Array<Record<string, unknown>> = [];
  for (const product of [...products].sort((a, b) =>
    a.id.localeCompare(b.id),
  )) {
    const normalized = normalizeProduct(product);
    const source =
      normalized.optionGroupAssignments === undefined
        ? "legacy"
        : "optionGroupAssignments";
    let assignments;
    try {
      assignments = productOptionGroupAssignments(normalized);
    } catch (cause) {
      mismatches.push({
        productId: normalized.id,
        active: normalized.active,
        optionMode: normalized.optionMode,
        source,
        error: cause instanceof Error ? cause.message : String(cause),
      });
      continue;
    }
    let hadProductIssue = false;
    for (const assignment of assignments) {
      const group = byId.get(assignment.groupId);
      if (!group) {
        mismatches.push({
          productId: normalized.id,
          active: normalized.active,
          optionMode: normalized.optionMode,
          source,
          groupId: assignment.groupId,
          unknownGroup: true,
          availableGroupIds: [...byId.keys()],
        });
        hadProductIssue = true;
        continue;
      }
      if (assignment.choiceIds) {
        const knownChoiceIds = group.choices.map((choice) => choice.id);
        const knownSet = new Set(knownChoiceIds);
        const unknownChoiceIds = assignment.choiceIds.filter(
          (id) => !knownSet.has(id),
        );
        if (unknownChoiceIds.length > 0) {
          mismatches.push({
            productId: normalized.id,
            active: normalized.active,
            optionMode: normalized.optionMode,
            source,
            groupId: group.id,
            referencedChoiceIds: assignment.choiceIds,
            unknownChoiceIds,
            knownChoiceIds,
          });
          hadProductIssue = true;
        }
      }
    }
    if (!hadProductIssue) {
      try {
        effectiveProductOptionGroups(normalized, catalogue);
      } catch (cause) {
        mismatches.push({
          productId: normalized.id,
          active: normalized.active,
          optionMode: normalized.optionMode,
          source,
          error: cause instanceof Error ? cause.message : String(cause),
        });
      }
    }
  }
  return mismatches;
}

function buildResult(
  mode: "dry-run" | "apply",
  projectId: string,
  checkedOutSha: string,
  products: Product[],
  persistedGroups: OptionGroup[],
  availability: ToppingAvailability,
  existing: ExistingProjectionState,
  expectedFingerprint?: string,
  promotions?: PromotionsSettings,
  packagingPricing?: SeparatedPackagingPricing,
) {
  const catalogue = mergeOptionGroupsWithFallback(persistedGroups);
  if (mode === "dry-run") {
    const mismatches = collectProductCatalogueMismatches(products, catalogue);
    if (mismatches.length > 0) {
      console.error(
        JSON.stringify(
          {
            status: "dry-run-catalogue-mismatches",
            mode,
            projectId,
            checkedOutSha,
            productCount: products.length,
            persistedOptionGroupIds: persistedGroups.map((group) => group.id),
            mismatchCount: mismatches.length,
            mismatches,
          },
          null,
          2,
        ),
      );
      throw new Error(
        `Dry-run found ${mismatches.length} product catalogue mismatch(es) across ${products.length} products`,
      );
    }
  }
  const projection = buildPublicProjection(
    products,
    availability,
    catalogue,
    promotions,
    packagingPricing,
  );
  const diff = diffPublicProjection(
    projection,
    existing.publicMenu,
    existing.publicGroups,
  );
  const privateGroupCreates = fallbackOptionGroups
    .map((group) => group.id)
    .filter((id) => !(id in existing.privateGroups))
    .sort();
  const privateChoiceCreates = fallbackOptionGroups
    .filter((group) => privateGroupCreates.includes(group.id))
    .reduce((count, group) => count + group.choices.length, 0);
  const availabilityCurrent = exactCurrentValue(existing.publicAvailability, {
    availability: projection.availability,
  });
  const promotionsCurrent = exactCurrentValue(
    existing.publicPromotions,
    projection.promotions,
  );
  const packagingPricingCurrent = exactCurrentValue(
    existing.publicPackagingPricing,
    projection.packagingPricing,
  );
  const requestPolicyCurrent = exactCurrentValue(
    existing.publicRequestPolicy,
    projection.requestPolicy,
  );
  const controlCurrent = exactCurrentValue(
    existing.control,
    projection.control,
  );
  const writeCount =
    privateGroupCreates.length +
    privateChoiceCreates +
    diff.create.length +
    diff.update.length +
    diff.stale.length +
    diff.groupsCreate.length +
    diff.groupsUpdate.length +
    diff.groupsStale.length +
    (availabilityCurrent ? 0 : 1) +
    (promotionsCurrent ? 0 : 1) +
    (packagingPricingCurrent ? 0 : 1) +
    (requestPolicyCurrent ? 0 : 1) +
    (controlCurrent ? 0 : 1);
  return {
    projection,
    diff,
    privateGroupCreates,
    availabilityCurrent,
    promotionsCurrent,
    packagingPricingCurrent,
    requestPolicyCurrent,
    controlCurrent,
    report: {
      mode,
      projectId,
      checkedOutSha,
      schemaVersion: projection.control.schemaVersion,
      fingerprint: projection.fingerprint,
      expectedFingerprint: expectedFingerprint ?? null,
      fingerprintMatchesExpected:
        expectedFingerprint === undefined ||
        expectedFingerprint === projection.fingerprint,
      source: {
        products: products.length,
        persistedOptionGroups: persistedGroups.length,
        effectiveOptionGroups: catalogue.length,
        availability: Object.keys(availability).length
          ? "present"
          : "missing-default",
        validation: {
          result: "passed",
          documentIdsMatchEmbeddedIds: true,
          uniqueProductIds: true,
          uniqueOptionGroupAndChoiceIds: true,
        },
      },
      publicTarget: {
        validation: "passed",
        existingMenuDocuments: Object.keys(existing.publicMenu).length,
        missingDocuments: diff.create,
        currentDocuments: diff.current,
        staleDocuments: diff.stale,
        documentsNeedingWhitelistReplacement: diff.update,
        missingOptionGroups: diff.groupsCreate,
        currentOptionGroups: diff.groupsCurrent,
        staleOptionGroups: diff.groupsStale,
        optionGroupsNeedingReplacement: diff.groupsUpdate,
        availability: availabilityCurrent ? "current" : "update",
        promotions: promotionsCurrent ? "current" : "update",
        packagingPricing: packagingPricingCurrent ? "current" : "update",
        requestPolicy: requestPolicyCurrent ? "current" : "update",
        control: controlCurrent ? "current" : "update",
      },
      plan: {
        privateOptionGroupCreates: privateGroupCreates,
        privateOptionChoiceCreates: privateChoiceCreates,
        menuCreates: diff.create,
        menuUpdates: diff.update,
        menuRemovals: diff.stale,
        publicOptionGroupCreates: diff.groupsCreate,
        publicOptionGroupUpdates: diff.groupsUpdate,
        publicOptionGroupRemovals: diff.groupsStale,
        availabilityUpdate: !availabilityCurrent,
        promotionsUpdate: !promotionsCurrent,
        packagingPricingUpdate: !packagingPricingCurrent,
        requestPolicyUpdate: !requestPolicyCurrent,
        controlUpdate: !controlCurrent,
        approvedWriteNamespaces,
        forbiddenNamespaces,
        forbiddenNamespaceIncluded: false,
      },
      writeCount,
      atomicity: "single-firestore-batch",
    },
  };
}

async function offlineDryRun(
  checkedOutSha: string,
  expectedFingerprint?: string,
) {
  const baseline = argument("baseline") ?? "empty";
  if (
    baseline !== "empty" &&
    baseline !== "current" &&
    baseline !== "overflow" &&
    baseline !== "mismatch"
  )
    throw new Error(
      "Offline baseline must be empty, current, overflow, or mismatch",
    );
  if (baseline === "overflow")
    assertOptionChoiceCount(fallbackOptionGroups[0].id, optionChoiceReadLimit);
  if (baseline === "mismatch") {
    const mismatchedProducts = defaultProducts.map((product) => {
      if (product.id === "plain-granola")
        return { ...product, granolaOptions: ["กล้วย", "อัลมอนด์"] };
      if (product.id === "size-s")
        return {
          ...product,
          availableToppingIds: ["banana", "unknown-topping"],
        };
      return product;
    });
    buildResult(
      "dry-run",
      offlineProject,
      checkedOutSha,
      mismatchedProducts,
      [],
      {},
      { privateGroups: {}, publicMenu: {}, publicGroups: {} },
      expectedFingerprint,
    );
    return;
  }
  const projection = buildPublicProjection(
    defaultProducts,
    {},
    fallbackOptionGroups,
  );
  const current = baseline === "current";
  const existing: ExistingProjectionState = current
    ? {
        privateGroups: Object.fromEntries(
          fallbackOptionGroups.map((group) => [
            group.id,
            serializePrivateOptionGroup(group),
          ]),
        ),
        publicMenu: projection.menu,
        publicGroups: projection.optionGroups,
        publicAvailability: { availability: projection.availability },
        publicPromotions: projection.promotions,
        publicPackagingPricing: projection.packagingPricing,
        publicRequestPolicy: projection.requestPolicy,
        control: projection.control,
      }
    : {
        privateGroups: {},
        publicMenu: {},
        publicGroups: {},
      };
  const result = buildResult(
    "dry-run",
    offlineProject,
    checkedOutSha,
    defaultProducts,
    current ? fallbackOptionGroups : [],
    {},
    existing,
    expectedFingerprint,
  );
  if (
    expectedFingerprint &&
    expectedFingerprint !== result.projection.fingerprint
  )
    throw new Error(
      "Expected fingerprint does not match the reviewed projection",
    );
  console.log(
    JSON.stringify({
      ...result.report,
      offline: true,
      baseline,
      status: "dry-run-complete",
      writesPerformed: 0,
    }),
  );
}

async function remoteRun(
  projectId: string,
  mode: "dry-run" | "apply",
  checkedOutSha: string,
  expectedFingerprint?: string,
) {
  if (projectId !== productionProject && projectId !== uatProject)
    throw new Error(
      "Projection target must be the exact UAT or Production project",
    );
  if (mode === "apply") {
    if (!expectedFingerprint)
      throw new Error("Apply requires --expected-fingerprint");
    if (argument("confirm") !== applyConfirmation)
      throw new Error("Apply requires --confirm APPLY_PUBLIC_PROJECTION");
  }
  if (!getApps().length)
    initializeApp({ credential: applicationDefault(), projectId });
  const firestore = getFirestore();
  const [
    productsSnapshot,
    optionGroupsSnapshot,
    availabilitySnapshot,
    promotionsSnapshot,
    packagingPricingSnapshot,
    publicMenuSnapshot,
    publicOptionGroupsSnapshot,
    publicAvailabilitySnapshot,
    publicPromotionsSnapshot,
    publicPackagingPricingSnapshot,
    publicRequestPolicySnapshot,
    controlSnapshot,
  ] = await Promise.all([
    firestore.collection("products").get(),
    firestore
      .collection("optionGroups")
      .limit(maxOptionGroupsPerCatalogue + 1)
      .get(),
    firestore.doc("settings/toppingAvailability").get(),
    firestore.doc("settings/promotions").get(),
    firestore.doc("settings/packagingPricing").get(),
    firestore.collection("publicMenu").get(),
    firestore
      .collection("publicOptionGroups")
      .limit(maxOptionGroupsPerCatalogue + 1)
      .get(),
    firestore.doc("publicSettings/toppingAvailability").get(),
    firestore.doc("publicSettings/promotions").get(),
    firestore.doc("publicSettings/packagingPricing").get(),
    firestore.doc("publicSettings/customerRequestPolicy").get(),
    firestore.doc("publicProjectionControl/current").get(),
  ]);
  const productDocuments = productsSnapshot.docs.map((snapshot) => ({
    documentId: snapshot.id,
    product: snapshot.data() as Product,
  }));
  const groupDocuments = await Promise.all(
    optionGroupsSnapshot.docs.map(async (snapshot) => {
      const rawGroup = snapshot.data();
      const legacy = normalizeLegacyPrivateOptionGroupDocument(
        snapshot.id,
        rawGroup,
      );
      if (legacy) return { documentId: snapshot.id, rawGroup, group: legacy };
      const choices = await snapshot.ref
        .collection("choices")
        .limit(optionChoiceReadLimit)
        .get();
      assertOptionChoiceCount(snapshot.id, choices.size);
      return {
        documentId: snapshot.id,
        rawGroup,
        group: normalizePrivateOptionGroupDocument(
          snapshot.id,
          rawGroup,
          choices.docs.map((choice) =>
            normalizePrivateOptionChoiceDocument(choice.id, choice.data()),
          ),
        ),
      };
    }),
  );
  assertProductDocuments(productDocuments);
  assertGroupDocuments(groupDocuments);
  const persistedGroups = groupDocuments.map(({ group }) =>
    normalizeOptionGroup(group),
  );
  const existing: ExistingProjectionState = {
    privateGroups: Object.fromEntries(
      groupDocuments.map(({ documentId, rawGroup }) => [documentId, rawGroup]),
    ),
    publicMenu: Object.fromEntries(
      publicMenuSnapshot.docs.map((snapshot) => [snapshot.id, snapshot.data()]),
    ),
    publicGroups: Object.fromEntries(
      publicOptionGroupsSnapshot.docs.map((snapshot) => [
        snapshot.id,
        snapshot.data(),
      ]),
    ),
    publicAvailability: publicAvailabilitySnapshot.exists
      ? publicAvailabilitySnapshot.data()
      : undefined,
    publicPromotions: publicPromotionsSnapshot.exists
      ? publicPromotionsSnapshot.data()
      : undefined,
    publicPackagingPricing: publicPackagingPricingSnapshot.exists
      ? publicPackagingPricingSnapshot.data()
      : undefined,
    publicRequestPolicy: publicRequestPolicySnapshot.exists
      ? publicRequestPolicySnapshot.data()
      : undefined,
    control: controlSnapshot.exists ? controlSnapshot.data() : undefined,
  };
  const promotions = promotionsSnapshot.exists
    ? normalizePromotionsSettings(promotionsSnapshot.data())
    : undefined;
  const packagingPricing = packagingPricingSnapshot.exists
    ? normalizePackagingPricing(packagingPricingSnapshot.data())
    : undefined;
  const result = buildResult(
    mode,
    projectId,
    checkedOutSha,
    productDocuments.map(({ product }) => product),
    persistedGroups,
    (availabilitySnapshot.data()?.availability as
      | ToppingAvailability
      | undefined) ?? {},
    existing,
    expectedFingerprint,
    promotions,
    packagingPricing,
  );
  if (
    expectedFingerprint &&
    expectedFingerprint !== result.projection.fingerprint
  )
    throw new Error(
      "Expected fingerprint does not match the reviewed projection",
    );
  if (mode === "dry-run") {
    console.log(
      JSON.stringify({
        ...result.report,
        status: "dry-run-complete",
        writesPerformed: 0,
      }),
    );
    return;
  }
  const allowStaleDelete = argument("allow-stale-delete") === "true";
  if (
    (result.diff.stale.length || result.diff.groupsStale.length) &&
    !allowStaleDelete
  )
    throw new Error(
      "Apply requires --allow-stale-delete true for reviewed stale IDs",
    );
  if (result.report.writeCount > 500)
    throw new Error("Projection exceeds the Firestore atomic batch limit");
  const batch = firestore.batch();
  result.privateGroupCreates.forEach((id) => {
    const group = fallbackOptionGroups.find((entry) => entry.id === id);
    if (!group) throw new Error(`Missing committed fallback group ${id}`);
    batch.create(
      firestore.doc(`optionGroups/${id}`),
      serializePrivateOptionGroup(group),
    );
    group.choices.forEach((choice) =>
      batch.create(
        firestore.doc(`optionGroups/${id}/choices/${choice.id}`),
        serializePrivateOptionChoice(choice),
      ),
    );
  });
  [...result.diff.create, ...result.diff.update].forEach((id) =>
    batch.set(firestore.doc(`publicMenu/${id}`), result.projection.menu[id]),
  );
  [...result.diff.groupsCreate, ...result.diff.groupsUpdate].forEach((id) =>
    batch.set(
      firestore.doc(`publicOptionGroups/${id}`),
      result.projection.optionGroups[id],
    ),
  );
  if (!result.availabilityCurrent)
    batch.set(firestore.doc("publicSettings/toppingAvailability"), {
      availability: result.projection.availability,
    });
  if (!result.promotionsCurrent)
    batch.set(
      firestore.doc("publicSettings/promotions"),
      result.projection.promotions,
    );
  if (!result.packagingPricingCurrent)
    batch.set(
      firestore.doc("publicSettings/packagingPricing"),
      result.projection.packagingPricing,
    );
  if (!result.requestPolicyCurrent)
    batch.set(
      firestore.doc("publicSettings/customerRequestPolicy"),
      result.projection.requestPolicy,
    );
  if (!result.controlCurrent)
    batch.set(
      firestore.doc("publicProjectionControl/current"),
      result.projection.control,
    );
  result.diff.stale.forEach((id) =>
    batch.delete(firestore.doc(`publicMenu/${id}`)),
  );
  result.diff.groupsStale.forEach((id) =>
    batch.delete(firestore.doc(`publicOptionGroups/${id}`)),
  );
  if (result.report.writeCount) await batch.commit();
  console.log(
    JSON.stringify({
      ...result.report,
      status: "applied",
      applied: true,
      appliedFingerprint: result.projection.fingerprint,
      createdCount:
        result.privateGroupCreates.length +
        result.diff.create.length +
        result.diff.groupsCreate.length,
      updatedCount: result.diff.update.length + result.diff.groupsUpdate.length,
      removedCount: result.diff.stale.length + result.diff.groupsStale.length,
      projectionControlUpdated: !result.controlCurrent,
      writesPerformed: result.report.writeCount,
      atomicCommit: result.report.writeCount ? "committed" : "not-required",
    }),
  );
}

async function main() {
  const offline = hasFlag("offline");
  const mode = (argument("mode") ?? "dry-run") as "dry-run" | "apply";
  if (mode !== "dry-run" && mode !== "apply")
    throw new Error("Projection mode must be dry-run or apply");
  if (offline && mode !== "dry-run")
    throw new Error("Offline projection supports dry-run only");
  const rawExpectedFingerprint = argument("expected-fingerprint")?.trim();
  const expectedFingerprint =
    rawExpectedFingerprint && !rawExpectedFingerprint.startsWith("--")
      ? rawExpectedFingerprint
      : undefined;
  const checkedOutSha = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  if (offline) {
    await offlineDryRun(checkedOutSha, expectedFingerprint);
    return;
  }
  await remoteRun(
    required("project"),
    mode,
    checkedOutSha,
    expectedFingerprint,
  );
}

await main();
