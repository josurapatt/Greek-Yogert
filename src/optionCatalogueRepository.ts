import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  type DocumentData,
  type DocumentReference,
  type Firestore,
  type Transaction,
  type Unsubscribe,
} from "firebase/firestore";
import { toFirestoreData } from "./firestoreData";
import {
  maxOptionGroupsPerCatalogue,
  mergeOptionGroupsWithFallback,
  publicOptionGroupsToCatalogue,
  productOptionGroupAssignments,
} from "./optionCatalogue";
import {
  assertOptionChoiceCount,
  normalizeLegacyPrivateOptionGroupDocument,
  normalizePrivateOptionChoiceDocument,
  normalizePrivateOptionGroupDocument,
  optionChoiceReadLimit,
  serializePrivateOptionChoice,
  serializePrivateOptionGroup,
} from "./optionCataloguePersistence";
import type {
  OptionChoice,
  OptionGroup,
  Product,
  PublicOptionGroup,
} from "./types";

export const optionGroupReadLimit = maxOptionGroupsPerCatalogue + 1;
export const publicOptionGroupReadLimit = maxOptionGroupsPerCatalogue;

const canonicalPrivateGroupIds = new WeakMap<Firestore, Set<string>>();

function isLegacyPrivateOptionGroupData(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    "choices" in value
  );
}

export interface PrivateCatalogueWriter {
  set(reference: DocumentReference, data: DocumentData): unknown;
}

export interface WritePrivateOptionGroupOptions {
  forceWriteAllChoices?: boolean;
  parentSnapshot?: { exists(): boolean; data(): unknown };
}

export function writePrivateOptionGroup(
  writer: PrivateCatalogueWriter,
  firestore: Firestore,
  group: OptionGroup,
  previous?: OptionGroup,
  options?: WritePrivateOptionGroupOptions,
) {
  writer.set(
    doc(firestore, "optionGroups", group.id),
    toFirestoreData(serializePrivateOptionGroup(group)),
  );
  const parentIsKnownCanonical = options?.parentSnapshot
    ? options.parentSnapshot.exists() &&
      !isLegacyPrivateOptionGroupData(options.parentSnapshot.data())
    : canonicalPrivateGroupIds.get(firestore)?.has(group.id) === true;
  const forceAllChoices =
    options?.forceWriteAllChoices === true ||
    !previous ||
    !parentIsKnownCanonical;
  const previousChoices = new Map(
    previous?.choices.map((choice) => [choice.id, choice]) ?? [],
  );
  group.choices.forEach((choice) => {
    const prior = previousChoices.get(choice.id);
    if (
      !forceAllChoices &&
      prior &&
      JSON.stringify(serializePrivateOptionChoice(prior)) ===
        JSON.stringify(serializePrivateOptionChoice(choice))
    )
      return;
    writer.set(
      doc(firestore, "optionGroups", group.id, "choices", choice.id),
      toFirestoreData(serializePrivateOptionChoice(choice)),
    );
  });
}

function assertDocumentIdentity(
  documentId: string,
  embeddedId: unknown,
  namespace: string,
) {
  if (embeddedId !== documentId)
    throw new Error(
      `${namespace} document ${documentId} does not match its embedded ID`,
    );
}

function publicGroupsFromDocuments(
  documents: Array<{ id: string; data(): unknown }>,
): OptionGroup[] {
  return publicOptionGroupsToCatalogue(
    documents.map((snapshot) => {
      const data = snapshot.data() as PublicOptionGroup;
      assertDocumentIdentity(snapshot.id, data?.id, "Public option group");
      return data;
    }),
  );
}

async function privateGroupFromDocument(
  firestore: Firestore,
  snapshot: { id: string; data(): unknown },
): Promise<OptionGroup> {
  const legacy = normalizeLegacyPrivateOptionGroupDocument(
    snapshot.id,
    snapshot.data(),
  );
  if (legacy) return legacy;
  const choices = await getDocs(
    query(
      collection(firestore, "optionGroups", snapshot.id, "choices"),
      orderBy("displayOrder"),
      limit(optionChoiceReadLimit),
    ),
  );
  assertOptionChoiceCount(snapshot.id, choices.docs.length);
  return normalizePrivateOptionGroupDocument(
    snapshot.id,
    snapshot.data(),
    choices.docs.map((choice) =>
      normalizePrivateOptionChoiceDocument(choice.id, choice.data()),
    ),
  );
}

export async function readPrivateOptionGroups(
  firestore: Firestore,
): Promise<OptionGroup[]> {
  const snapshot = await getDocs(
    query(
      collection(firestore, "optionGroups"),
      orderBy("displayOrder"),
      limit(optionGroupReadLimit),
    ),
  );
  const canonicalIds = new Set<string>();
  const groups = await Promise.all(
    snapshot.docs.map((group) => {
      if (
        normalizeLegacyPrivateOptionGroupDocument(group.id, group.data()) ===
        undefined
      ) {
        canonicalIds.add(group.id);
      }
      return privateGroupFromDocument(firestore, group);
    }),
  );
  canonicalPrivateGroupIds.set(firestore, canonicalIds);
  return mergeOptionGroupsWithFallback(groups);
}

export async function readPublicOptionGroups(
  firestore: Firestore,
): Promise<OptionGroup[]> {
  const snapshot = await getDocs(
    query(
      collection(firestore, "publicOptionGroups"),
      orderBy("displayOrder"),
      limit(publicOptionGroupReadLimit),
    ),
  );
  return publicGroupsFromDocuments(snapshot.docs);
}

export function subscribePrivateOptionGroups(
  firestore: Firestore,
  update: (groups: OptionGroup[]) => void,
  onError?: (cause: Error) => void,
): Unsubscribe {
  interface ChildEntry {
    unsubscribe: Unsubscribe;
    metadata: { id: string; data(): unknown };
    choices: OptionChoice[] | null;
  }
  let stopped = false;
  let subscribing = false;
  const groups = new Map<string, OptionGroup>();
  const children = new Map<string, ChildEntry>();
  const pending = new Set<string>();
  const activeErrors = new Map<string, Error>();
  const emit = () => {
    if (stopped || pending.size || activeErrors.size > 0) return;
    try {
      update(mergeOptionGroupsWithFallback([...groups.values()]));
    } catch (cause) {
      onError?.(
        cause instanceof Error
          ? cause
          : new Error("Invalid option catalogue"),
      );
    }
  };
  const subscribeChild = (id: string, entry: ChildEntry) => {
    entry.unsubscribe = onSnapshot(
      query(
        collection(firestore, "optionGroups", id, "choices"),
        orderBy("displayOrder"),
        limit(optionChoiceReadLimit),
      ),
      (choices) => {
        if (stopped || children.get(id) !== entry) return;
        try {
          assertOptionChoiceCount(id, choices.docs.length);
          const normalizedChoices = choices.docs.map((choice) =>
            normalizePrivateOptionChoiceDocument(choice.id, choice.data()),
          );
          entry.choices = normalizedChoices;
          groups.set(
            id,
            normalizePrivateOptionGroupDocument(
              id,
              entry.metadata.data(),
              normalizedChoices,
            ),
          );
          activeErrors.delete(`child:${id}`);
          pending.delete(id);
          if (!subscribing) emit();
        } catch (cause) {
          const error =
            cause instanceof Error ? cause : new Error("Invalid option group");
          activeErrors.set(`child:${id}`, error);
          onError?.(error);
        }
      },
      (cause) => {
        if (!stopped && children.get(id) === entry) {
          activeErrors.set(`child:${id}`, cause);
          onError?.(cause);
        }
      },
    );
  };
  const stopGroups = onSnapshot(
    query(
      collection(firestore, "optionGroups"),
      orderBy("displayOrder"),
      limit(optionGroupReadLimit),
    ),
    (snapshot) => {
      if (stopped) return;
      activeErrors.delete("root");
      const currentIds = new Set<string>();
      const canonicalDocs: Array<{ id: string; data(): unknown }> = [];
      snapshot.docs.forEach((group) => {
        try {
          const legacy = normalizeLegacyPrivateOptionGroupDocument(
            group.id,
            group.data(),
          );
          if (legacy) {
            groups.set(group.id, legacy);
            activeErrors.delete(`group:${group.id}`);
            currentIds.add(group.id);
            return;
          }
        } catch (cause) {
          const error =
            cause instanceof Error ? cause : new Error("Invalid option group");
          activeErrors.set(`group:${group.id}`, error);
          currentIds.add(group.id);
          onError?.(error);
          return;
        }
        canonicalDocs.push(group);
        currentIds.add(group.id);
      });
      for (const key of [...activeErrors.keys()]) {
        const id = key.startsWith("group:")
          ? key.slice("group:".length)
          : key.startsWith("child:")
            ? key.slice("child:".length)
            : null;
        if (id !== null && !currentIds.has(id)) activeErrors.delete(key);
      }
      const canonicalIds = new Set(
        canonicalDocs.map((group) => group.id),
      );
      canonicalPrivateGroupIds.set(firestore, canonicalIds);
      for (const [id, entry] of [...children.entries()]) {
        if (canonicalIds.has(id)) continue;
        entry.unsubscribe();
        children.delete(id);
        pending.delete(id);
        activeErrors.delete(`child:${id}`);
      }
      for (const id of [...groups.keys()]) {
        if (!currentIds.has(id)) groups.delete(id);
      }
      const newChildren: Array<{ id: string; entry: ChildEntry }> = [];
      canonicalDocs.forEach((group) => {
        const existing = children.get(group.id);
        if (existing) {
          existing.metadata = group;
          if (existing.choices !== null) {
            try {
              groups.set(
                group.id,
                normalizePrivateOptionGroupDocument(
                  group.id,
                  group.data(),
                  existing.choices,
                ),
              );
              activeErrors.delete(`group:${group.id}`);
            } catch (cause) {
              const error =
                cause instanceof Error
                  ? cause
                  : new Error("Invalid option group");
              activeErrors.set(`group:${group.id}`, error);
              onError?.(error);
            }
          }
          return;
        }
        const entry: ChildEntry = {
          unsubscribe: () => undefined,
          metadata: group,
          choices: null,
        };
        children.set(group.id, entry);
        pending.add(group.id);
        newChildren.push({ id: group.id, entry });
      });
      subscribing = true;
      try {
        newChildren.forEach(({ id, entry }) => subscribeChild(id, entry));
      } finally {
        subscribing = false;
      }
      emit();
    },
    (cause) => {
      activeErrors.set("root", cause);
      onError?.(cause);
    },
  );
  return () => {
    stopped = true;
    stopGroups();
    children.forEach((entry) => entry.unsubscribe());
    children.clear();
    pending.clear();
    groups.clear();
    activeErrors.clear();
  };
}

export function subscribePublicOptionGroups(
  firestore: Firestore,
  update: (groups: OptionGroup[]) => void,
  onError?: (cause: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(
      collection(firestore, "publicOptionGroups"),
      orderBy("displayOrder"),
      limit(publicOptionGroupReadLimit),
    ),
    (snapshot) => {
      try {
        update(publicGroupsFromDocuments(snapshot.docs));
      } catch (cause) {
        onError?.(
          cause instanceof Error
            ? cause
            : new Error("Invalid option catalogue"),
        );
      }
    },
    (cause) => onError?.(cause),
  );
}

export function optionGroupIdsForProducts(products: Product[]): string[] {
  const ids = [
    ...new Set(
      products.flatMap((product) =>
        productOptionGroupAssignments(product).map(
          (assignment) => assignment.groupId,
        ),
      ),
    ),
  ].sort();
  if (ids.length > optionGroupReadLimit)
    throw new Error(
      `Trusted confirmation exceeds the ${optionGroupReadLimit}-group read limit`,
    );
  return ids;
}

export async function readPrivateOptionGroupsInTransaction(
  firestore: Firestore,
  transaction: Transaction,
  groupIds: string[],
  selectedChoiceIds: string[] = [],
): Promise<OptionGroup[]> {
  const ids = [...new Set(groupIds)].sort();
  if (ids.length > optionGroupReadLimit)
    throw new Error(
      `Trusted confirmation exceeds the ${optionGroupReadLimit}-group read limit`,
    );
  const groupSnapshots = await Promise.all(
    ids.map((id) => transaction.get(doc(firestore, "optionGroups", id))),
  );
  const fallbackById = new Map(
    mergeOptionGroupsWithFallback([]).map((group) => [group.id, group]),
  );
  const fullGroups = new Map<string, OptionGroup>();
  const canonicalMetadata = new Map<string, unknown>();
  groupSnapshots.forEach((snapshot, index) => {
    const id = ids[index];
    if (!snapshot.exists()) {
      const fallback = fallbackById.get(id);
      if (fallback) fullGroups.set(id, fallback);
      return;
    }
    const legacy = normalizeLegacyPrivateOptionGroupDocument(
      id,
      snapshot.data(),
    );
    if (legacy) fullGroups.set(id, legacy);
    else canonicalMetadata.set(id, snapshot.data());
  });

  const canonicalIds = [...canonicalMetadata.keys()];
  const canonicalChoiceSnapshots = await Promise.all(
    canonicalIds.map(async (id) => {
      const choices = await getDocs(
        query(
          collection(firestore, "optionGroups", id, "choices"),
          orderBy("displayOrder"),
          limit(optionChoiceReadLimit),
        ),
      );
      assertOptionChoiceCount(id, choices.docs.length);
      return { id, choices: choices.docs };
    }),
  );
  const choicesByGroup = new Map<
    string,
    ReturnType<typeof normalizePrivateOptionChoiceDocument>[]
  >();
  await Promise.all(
    canonicalChoiceSnapshots.flatMap(({ id, choices }) =>
      choices.map(async (choice) => {
        const current = await transaction.get(
          doc(firestore, "optionGroups", id, "choices", choice.id),
        );
        if (!current.exists())
          throw new Error(
            `Trusted confirmation cannot read option choice ${choice.id}`,
          );
        const normalized = normalizePrivateOptionChoiceDocument(
          choice.id,
          current.data(),
        );
        const groupChoices = choicesByGroup.get(id) ?? [];
        groupChoices.push(normalized);
        choicesByGroup.set(id, groupChoices);
      }),
    ),
  );
  canonicalMetadata.forEach((metadata, id) =>
    fullGroups.set(
      id,
      normalizePrivateOptionGroupDocument(
        id,
        metadata,
        choicesByGroup.get(id) ?? [],
      ),
    ),
  );
  const groups = mergeOptionGroupsWithFallback([...fullGroups.values()]);
  const selected = [...new Set(selectedChoiceIds)].sort();
  selected.forEach((choiceId) => {
    const matches = groups.filter((group) =>
      group.choices.some((choice) => choice.id === choiceId),
    );
    if (matches.length !== 1)
      throw new Error(
        `Trusted confirmation cannot resolve option choice ${choiceId}`,
      );
  });
  return groups;
}
