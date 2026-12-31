import {
  Archive,
  ArrowUpDown,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Unlink,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  catalogueAdminErrorMessage,
  resolveCatalogueDraftIds,
  sameOptionGroup,
} from "../catalogueAdmin";
import { useShowLegacyFields } from "../devMode";
import {
  DEFAULT_PACKAGING_PRICING,
  getChoiceSurcharge,
  getChoiceSurchargeHint,
  money,
  normalizePackagingPricing,
  validatePackagingPricing,
} from "../lib";
import {
  fallbackOptionGroups,
  normalizeOptionGroup,
} from "../optionCatalogue";
import { useData } from "../store";
import {
  applyIdOrder,
  loadChoicePoolOrder,
  loadFloatingChoices,
  loadOptionGroupOrder,
  saveChoicePoolOrder,
  saveFloatingChoices,
  saveOptionGroupOrder,
  swapSubsetOrder,
} from "../utils/posPreferences";
import { showStaffToast } from "../utils/staffToastBus";
import { useReorderDraft } from "../utils/useReorderDraft";
import type {
  ChoiceSurchargeChannel,
  OptionChoice,
  OptionGroup,
  SeparatedPackagingPricing,
} from "../types";
import GroupMemberPickerModal, {
  type PoolChoiceEntry,
} from "./GroupMemberPickerModal";
import { ReorderBanner, ReorderCardControls } from "./PosReorderKit";

interface Props {
  showLegacyFields?: boolean;
}

interface GroupEditor {
  original?: OptionGroup;
  draft: OptionGroup;
  touchedArchivedIds: string[];
  sessionId: number;
}

interface ChoiceEditorState {
  source: "pool" | "card" | "group-draft" | "new-floating";
  group?: OptionGroup;
  choiceKey?: string;
  choice: OptionChoice;
  sessionId: number;
}

const allowedChoiceSurchargeChannels: ChoiceSurchargeChannel[] = [
  "หน้าร้าน",
  "Openchat",
  "Lineman",
  "Grab",
  "customerQr",
];

function isValidChoiceSurcharge(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 5000
  );
}

function validateChoiceSurchargeFields(choice: OptionChoice): string {
  if (!isValidChoiceSurcharge(choice.surcharge))
    return "ราคาเพิ่มต้องเป็นจำนวนเต็มตั้งแต่ 0 ถึง 5,000 บาท";
  for (const [channel, value] of Object.entries(
    choice.channelSurcharges ?? {},
  )) {
    if (value === undefined) continue;
    if (
      !allowedChoiceSurchargeChannels.includes(
        channel as ChoiceSurchargeChannel,
      ) ||
      !isValidChoiceSurcharge(value)
    )
      return "ราคาเพิ่มตามช่องทางต้องเป็นจำนวนเต็มตั้งแต่ 0 ถึง 5,000 บาท และใช้เฉพาะช่องทางที่ระบบรองรับ";
  }
  return "";
}

const surchargeChannelFields = [
  ["หน้าร้าน", "ราคาเพิ่มหน้าร้าน"],
  ["Openchat", "ราคาเพิ่ม OpenChat"],
  ["Lineman", "ราคาเพิ่ม LINE MAN"],
  ["Grab", "ราคาเพิ่ม Grab"],
  ["customerQr", "ราคาเพิ่ม Customer QR"],
] as const;

const newGroup = (): OptionGroup => ({
  id: "__draft-group",
  displayName: "กลุ่มตัวเลือกใหม่",
  active: true,
  displayOrder: 100,
  required: false,
  minSelections: 0,
  maxSelections: 1,
  allowDuplicates: false,
  pricingMode: "choice-surcharge",
  choices: [],
});

const newChoice = (index: number): OptionChoice => ({
  id: `__draft-choice-${index}`,
  name: "ตัวเลือกใหม่",
  active: true,
  displayOrder: index,
  classification: "normal",
  surcharge: 0,
  everUsed: false,
});

export function createStableFloatingId(name: string): string {
  const stamp = Date.now().toString(36);
  const maxSlugLength = Math.max(1, 120 - "choice-".length - 1 - stamp.length);
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, maxSlugLength)
    .replace(/-+$/g, "");
  return slug ? `choice-${slug}-${stamp}` : `choice-${stamp}`;
}

function matchesIgnoringEverUsedPromotion(
  expected: OptionGroup,
  actual: OptionGroup,
): boolean {
  const exp = normalizeOptionGroup(expected);
  const act = normalizeOptionGroup(actual);
  if (
    exp.id !== act.id ||
    exp.displayName !== act.displayName ||
    exp.active !== act.active ||
    exp.displayOrder !== act.displayOrder ||
    exp.required !== act.required ||
    exp.minSelections !== act.minSelections ||
    exp.maxSelections !== act.maxSelections ||
    exp.allowDuplicates !== act.allowDuplicates ||
    exp.pricingMode !== act.pricingMode ||
    exp.choices.length !== act.choices.length
  )
    return false;
  const actById = new Map(act.choices.map((c) => [c.id, c]));
  return exp.choices.every((expChoice) => {
    const actChoice = actById.get(expChoice.id);
    if (!actChoice) return false;
    if (expChoice.everUsed && !actChoice.everUsed) return false;
    const { everUsed: _e1, ...expRest } = expChoice;
    const { everUsed: _e2, ...actRest } = actChoice;
    void _e1;
    void _e2;
    return JSON.stringify(expRest) === JSON.stringify(actRest);
  });
}

export function buildUndoOptionGroupSave(
  before: OptionGroup,
  after: OptionGroup,
  committed?: OptionGroup,
  live?: OptionGroup,
): { next: OptionGroup; previous: OptionGroup } {
  const candidate = live ?? committed;
  const previous =
    candidate && matchesIgnoringEverUsedPromotion(after, candidate)
      ? candidate
      : committed && matchesIgnoringEverUsedPromotion(after, committed)
        ? committed
        : after;
  const committedEverUsedById = new Map(
    previous.choices.map((c) => [c.id, c.everUsed]),
  );
  const beforeIds = new Set(before.choices.map((c) => c.id));
  const nextChoices: OptionChoice[] = [
    ...before.choices.map((c) => ({
      ...c,
      everUsed: c.everUsed || committedEverUsedById.get(c.id) === true,
    })),
    ...previous.choices
      .filter((c) => !beforeIds.has(c.id))
      .map((c) => ({ ...c, active: false })),
  ];
  return {
    next: { ...before, choices: nextChoices },
    previous,
  };
}

function ReadOnlyChannelStrip({ choice }: { choice: OptionChoice }) {
  const summary = [
    `หน้าร้าน +${money(getChoiceSurcharge(choice, "หน้าร้าน"))}`,
    `OpenChat +${money(getChoiceSurcharge(choice, "Openchat"))}`,
    `LINE MAN +${money(getChoiceSurcharge(choice, "Lineman"))}`,
    `Grab +${money(getChoiceSurcharge(choice, "Grab"))}`,
    `QR +${money(getChoiceSurcharge(choice, "customerQr"))}`,
  ].join(" · ");
  return (
    <div
      className="v4-readonly-price-strip"
      aria-label={`ราคา 5 ช่องทางของ ${choice.name}`}
    >
      {summary}
    </div>
  );
}

export default function OptionGroupManager({
  showLegacyFields: showLegacyFieldsProp,
}: Props) {
  const sessionLegacyFields = useShowLegacyFields();
  const showLegacyFields = showLegacyFieldsProp ?? sessionLegacyFields;
  const {
    optionGroups: storedOptionGroups,
    packagingPricing: storedPackagingPricing,
    catalogueError,
    saveOptionGroup,
    savePackagingPricing,
  } = useData();
  const optionGroups = storedOptionGroups ?? fallbackOptionGroups;
  const currentPackagingPricing = normalizePackagingPricing(
    storedPackagingPricing ?? DEFAULT_PACKAGING_PRICING,
  );

  // Packaging pricing state
  const [packagingDraft, setPackagingDraft] =
    useState<SeparatedPackagingPricing>(() => ({ ...currentPackagingPricing }));
  const [packagingSaving, setPackagingSaving] = useState(false);
  const [packagingSaved, setPackagingSaved] = useState(false);
  const [packagingError, setPackagingError] = useState("");

  useEffect(() => {
    setPackagingDraft({
      walkInQr: currentPackagingPricing.walkInQr,
      lineman: currentPackagingPricing.lineman,
      grab: currentPackagingPricing.grab,
    });
  }, [
    currentPackagingPricing.walkInQr,
    currentPackagingPricing.lineman,
    currentPackagingPricing.grab,
  ]);

  // Standalone Choice Pool & ordering (localStorage-backed to keep firestore.production.rules untouched)
  const [floatingChoices, setFloatingChoices] = useState<OptionChoice[]>(() =>
    loadFloatingChoices(),
  );
  const [poolOrderIds, setPoolOrderIds] = useState<string[]>(() =>
    loadChoicePoolOrder(),
  );
  const [groupOrderIds, setGroupOrderIds] = useState<string[]>(() =>
    loadOptionGroupOrder(),
  );
  const [poolFilter, setPoolFilter] = useState<"all" | "floating" | "archived">(
    "all",
  );

  const [editor, setEditor] = useState<GroupEditor | null>(null);
  const [choiceEditor, setChoiceEditor] = useState<ChoiceEditorState | null>(
    null,
  );
  const [pickerGroup, setPickerGroup] = useState<OptionGroup | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [saving, setSaving] = useState(false);
  const [choiceSaving, setChoiceSaving] = useState(false);
  const [pickerSaving, setPickerSaving] = useState(false);
  const [restoringGroupId, setRestoringGroupId] = useState("");
  const [archiveBusyKey, setArchiveBusyKey] = useState("");
  const [unlinkBusyKey, setUnlinkBusyKey] = useState("");
  const [memberReorderSaving, setMemberReorderSaving] = useState(false);
  const memberReorderSavingRef = useRef(false);
  const sessionCounterRef = useRef(0);
  const nextSessionId = () => {
    sessionCounterRef.current += 1;
    return sessionCounterRef.current;
  };
  const [error, setError] = useState("");
  const [choiceError, setChoiceError] = useState("");
  const [pickerError, setPickerError] = useState("");
  const optionGroupsRef = useRef(optionGroups);
  optionGroupsRef.current = optionGroups;

  const poolReorder = useReorderDraft();
  const groupReorder = useReorderDraft();
  const [memberReorderGroupId, setMemberReorderGroupId] = useState<
    string | null
  >(null);
  const memberReorder = useReorderDraft();

  const updateFloatingChoices = (next: OptionChoice[]) => {
    setFloatingChoices(next);
    saveFloatingChoices(next);
  };

  // Unified Choice Pool: deduplicate across all groups by availabilityId ?? id + floating pool
  const choicePool = useMemo<PoolChoiceEntry[]>(() => {
    const map = new Map<string, PoolChoiceEntry>();

    for (const group of optionGroups) {
      for (const choice of group.choices) {
        const key = choice.availabilityId ?? choice.id;
        const existing = map.get(key);
        if (!existing) {
          map.set(key, {
            key,
            choice,
            groupNames: group.active && choice.active ? [group.displayName] : [],
            activeGroupIds: group.active && choice.active ? [group.id] : [],
          });
        } else {
          if (group.active && choice.active) {
            if (!existing.groupNames.includes(group.displayName)) {
              existing.groupNames.push(group.displayName);
            }
            if (!existing.activeGroupIds.includes(group.id)) {
              existing.activeGroupIds.push(group.id);
            }
            if (!existing.choice.active) {
              existing.choice = choice;
            }
          }
        }
      }
    }

    for (const floating of floatingChoices) {
      const key = floating.availabilityId ?? floating.id;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          choice: floating,
          groupNames: [],
          activeGroupIds: [],
        });
      } else if (existing.activeGroupIds.length === 0) {
        // Keep floating metadata authoritative when unassigned
        existing.choice = floating;
      }
    }

    return applyIdOrder([...map.values()], poolOrderIds, (e) => e.key);
  }, [optionGroups, floatingChoices, poolOrderIds]);

  const filteredPool = useMemo(() => {
    const base = choicePool.filter((entry) => {
      if (poolFilter === "archived") return !entry.choice.active;
      if (poolFilter === "floating")
        return entry.choice.active && entry.activeGroupIds.length === 0;
      return entry.choice.active;
    });
    if (!poolReorder.active) return base;
    const byKey = new Map(base.map((e) => [e.key, e]));
    return poolReorder.draftIds
      .map((k) => byKey.get(k))
      .filter((e): e is PoolChoiceEntry => Boolean(e));
  }, [choicePool, poolFilter, poolReorder.active, poolReorder.draftIds]);

  const sortedGroups = useMemo(() => {
    const defaultSorted = [...optionGroups].sort(
      (left, right) =>
        left.displayOrder - right.displayOrder ||
        left.id.localeCompare(right.id),
    );
    return applyIdOrder(defaultSorted, groupOrderIds, (g) => g.id);
  }, [optionGroups, groupOrderIds]);

  const visibleGroups = useMemo(() => {
    const base = showArchived
      ? sortedGroups
      : sortedGroups.filter((group) => group.active);
    if (!groupReorder.active) return base;
    const byId = new Map(base.map((g) => [g.id, g]));
    return groupReorder.draftIds
      .map((id) => byId.get(id))
      .filter((g): g is OptionGroup => Boolean(g));
  }, [
    sortedGroups,
    showArchived,
    groupReorder.active,
    groupReorder.draftIds,
  ]);

  const archivedGroupCount = optionGroups.filter(
    (group) => !group.active,
  ).length;
  const archivedChoiceCount = choicePool.filter(
    (entry) => !entry.choice.active,
  ).length;
  const totalArchivedCount = archivedGroupCount + archivedChoiceCount;

  const handleSavePackagingPricing = async () => {
    const errors = validatePackagingPricing(packagingDraft);
    if (errors.length > 0) {
      setPackagingError(errors.join(" • "));
      return;
    }
    try {
      setPackagingSaving(true);
      setPackagingError("");
      await savePackagingPricing?.(packagingDraft);
      setPackagingSaved(true);
      setTimeout(() => setPackagingSaved(false), 2000);
    } catch (cause) {
      setPackagingError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถบันทึกราคาแยกท็อปปิ้งได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      setPackagingSaving(false);
    }
  };

  const changeGroup = <Key extends keyof OptionGroup>(
    key: Key,
    value: OptionGroup[Key],
  ) =>
    setEditor((current) =>
      current
        ? { ...current, draft: { ...current.draft, [key]: value } }
        : current,
    );

  const changeChoice = <Key extends keyof OptionChoice>(
    choiceId: string,
    key: Key,
    value: OptionChoice[Key],
  ) =>
    setEditor((current) =>
      current
        ? {
            ...current,
            touchedArchivedIds:
              key === "active" && value === false
                ? [...new Set([...current.touchedArchivedIds, choiceId])]
                : current.touchedArchivedIds,
            draft: {
              ...current.draft,
              choices: current.draft.choices.map((choice) =>
                choice.id === choiceId ? { ...choice, [key]: value } : choice,
              ),
            },
          }
        : current,
    );

  const archiveChoiceInDraft = (choice: OptionChoice) => {
    if (!editor) return;
    const sessionId = editor.sessionId;
    const choiceId = choice.id;
    changeChoice(choiceId, "active", false);
    showStaffToast({
      message: `เก็บ "${choice.name}" เป็นรายการถาวรแล้ว (กดบันทึกกลุ่มเพื่อยืนยัน)`,
      onUndo: () =>
        setEditor((current) =>
          current && current.sessionId === sessionId
            ? {
                ...current,
                touchedArchivedIds: current.touchedArchivedIds.filter(
                  (id) => id !== choiceId,
                ),
                draft: {
                  ...current.draft,
                  choices: current.draft.choices.map((entry) =>
                    entry.id === choiceId ? { ...entry, active: true } : entry,
                  ),
                },
              }
            : current,
        ),
    });
  };

  const restoreGroup = async (group: OptionGroup) => {
    try {
      setRestoringGroupId(group.id);
      setError("");
      await saveOptionGroup({ ...group, active: true }, group);
    } catch (cause) {
      setError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถกู้คืนกลุ่มตัวเลือกได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      setRestoringGroupId("");
    }
  };

  const saveGroupEditor = async () => {
    if (!editor) return;
    const prevOriginal = editor.original
      ? structuredClone(editor.original)
      : undefined;
    const archivesGroup = Boolean(editor.original?.active && !editor.draft.active);
    const archivesChoices = Boolean(
      editor.original?.choices.some(
        (choice) =>
          choice.active &&
          editor.draft.choices.some(
            (draftChoice) =>
              draftChoice.id === choice.id && !draftChoice.active,
          ),
      ),
    );
    try {
      setSaving(true);
      setError("");
      const resolved = resolveCatalogueDraftIds(editor.draft, optionGroups);
      const committed =
        (await saveOptionGroup(resolved, editor.original)) ?? undefined;
      setEditor(null);
      if (archivesGroup || archivesChoices) {
        showStaffToast({
          message: `บันทึกและเก็บถาวรรายการใน "${resolved.displayName}" แล้ว`,
          onUndo: prevOriginal
            ? async () => {
                const { next, previous } = buildUndoOptionGroupSave(
                  prevOriginal,
                  resolved,
                  committed,
                  optionGroupsRef.current.find((g) => g.id === resolved.id),
                );
                await saveOptionGroup(next, previous);
              }
            : undefined,
        });
      }
    } catch (cause) {
      setError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถบันทึกกลุ่มตัวเลือกได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  const updateChoiceEditor = <Key extends keyof OptionChoice>(
    key: Key,
    value: OptionChoice[Key],
  ) =>
    setChoiceEditor((current) =>
      current
        ? { ...current, choice: { ...current.choice, [key]: value } }
        : current,
    );

  const setChoiceChannelSurcharge = (
    channel: ChoiceSurchargeChannel,
    value: string,
  ) =>
    setChoiceEditor((current) => {
      if (!current) return current;
      const channelSurcharges = { ...current.choice.channelSurcharges };
      if (value === "") delete channelSurcharges[channel];
      else channelSurcharges[channel] = Number(value);
      return {
        ...current,
        choice: {
          ...current.choice,
          channelSurcharges:
            Object.keys(channelSurcharges).length > 0
              ? channelSurcharges
              : undefined,
        },
      };
    });

  const saveChoiceEditor = async () => {
    if (!choiceEditor) return;
    const trimmedName = choiceEditor.choice.name.trim();
    if (!trimmedName) {
      setChoiceError("กรุณากรอกชื่อตัวเลือก");
      return;
    }
    const surchargeError = validateChoiceSurchargeFields(choiceEditor.choice);
    if (surchargeError) {
      setChoiceError(surchargeError);
      return;
    }

    if (choiceEditor.source === "group-draft") {
      setEditor((current) =>
        current
          ? {
              ...current,
              touchedArchivedIds: !choiceEditor.choice.active
                ? [
                    ...new Set([
                      ...current.touchedArchivedIds,
                      choiceEditor.choice.id,
                    ]),
                  ]
                : current.touchedArchivedIds,
              draft: {
                ...current.draft,
                choices: current.draft.choices.map((choice) =>
                  choice.id === choiceEditor.choice.id
                    ? { ...choiceEditor.choice, name: trimmedName }
                    : choice,
                ),
              },
            }
          : current,
      );
      setChoiceEditor(null);
      return;
    }

    if (choiceEditor.source === "new-floating") {
      const stableId = createStableFloatingId(trimmedName);
      const created: OptionChoice = {
        ...choiceEditor.choice,
        id: stableId,
        availabilityId: stableId,
        name: trimmedName,
        active: true,
        displayOrder: floatingChoices.length,
        everUsed: false,
      };
      updateFloatingChoices([...floatingChoices, created]);
      setChoiceEditor(null);
      showStaffToast({
        message: `เพิ่ม "${created.name}" ในคลังตัวเลือกแล้ว (ยังไม่ผูกกลุ่ม)`,
        durationMs: 3500,
      });
      return;
    }

    const key =
      choiceEditor.choiceKey ??
      choiceEditor.choice.availabilityId ??
      choiceEditor.choice.id;
    const patchedChoice: OptionChoice = {
      ...choiceEditor.choice,
      name: trimmedName,
    };

    try {
      setChoiceSaving(true);
      setChoiceError("");

      // Propagate metadata updates to every Firestore group containing this availabilityId,
      // saving the directly edited group first without waking unlinked (active: false) copies.
      const matchedGroups = optionGroups.filter((g) =>
        g.choices.some(
          (c) =>
            (choiceEditor.source === "card" &&
              g.id === choiceEditor.group?.id &&
              c.id === choiceEditor.choice.id) ||
            (c.availabilityId ?? c.id) === key,
        ),
      );
      const targetGroups =
        choiceEditor.source === "card" && choiceEditor.group
          ? [
              ...matchedGroups.filter((g) => g.id === choiceEditor.group?.id),
              ...matchedGroups.filter((g) => g.id !== choiceEditor.group?.id),
            ]
          : matchedGroups;

      const updatedByGroupId = new Map<string, OptionGroup>();
      for (const grp of targetGroups) {
        const nextChoices = grp.choices.map((c) => {
          const matches =
            c.id === choiceEditor.choice.id ||
            (c.availabilityId ?? c.id) === key;
          if (!matches) return c;
          const isDirectCardChoice =
            choiceEditor.source === "card" &&
            grp.id === choiceEditor.group?.id &&
            c.id === choiceEditor.choice.id;
          return {
            ...c,
            name: patchedChoice.name,
            classification: patchedChoice.classification,
            surcharge: patchedChoice.surcharge,
            channelSurcharges: patchedChoice.channelSurcharges,
            active: isDirectCardChoice
              ? patchedChoice.active
              : choiceEditor.source === "card"
                ? c.active
                : c.active
                  ? patchedChoice.active
                  : false,
          };
        });
        const nextGroup: OptionGroup = { ...grp, choices: nextChoices };
        if (!sameOptionGroup(grp, nextGroup)) {
          const committed = (await saveOptionGroup(nextGroup, grp)) ?? nextGroup;
          updatedByGroupId.set(grp.id, committed);
        } else {
          updatedByGroupId.set(grp.id, grp);
        }
      }

      // Update floating pool copy only after all Firestore group commits succeed.
      const existsInFloating = floatingChoices.some(
        (c) => (c.availabilityId ?? c.id) === key,
      );
      if (existsInFloating) {
        updateFloatingChoices(
          floatingChoices.map((c) =>
            (c.availabilityId ?? c.id) === key
              ? {
                  ...c,
                  ...patchedChoice,
                  id: c.id,
                  availabilityId: key,
                  active:
                    choiceEditor.source === "card"
                      ? c.active
                      : patchedChoice.active,
                }
              : c,
          ),
        );
      } else if (choiceEditor.source === "pool" && patchedChoice.active) {
        const hasActiveInAnyGroup = optionGroups.some((grp) => {
          const effectiveGrp = updatedByGroupId.get(grp.id) ?? grp;
          return (
            effectiveGrp.active &&
            effectiveGrp.choices.some(
              (c) => c.active && (c.availabilityId ?? c.id) === key,
            )
          );
        });
        if (!hasActiveInAnyGroup) {
          updateFloatingChoices([
            ...floatingChoices,
            {
              ...patchedChoice,
              id: choiceEditor.choice.id,
              availabilityId: key,
              active: true,
              displayOrder: floatingChoices.length,
            },
          ]);
        }
      }

      setChoiceEditor(null);
      showStaffToast({
        message: `บันทึก "${patchedChoice.name}" แล้ว`,
        durationMs: 2500,
      });
    } catch (cause) {
      setChoiceError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถบันทึกรายละเอียดตัวเลือกได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      setChoiceSaving(false);
    }
  };

  const applyArchivePoolChoice = async (
    entry: PoolChoiceEntry,
    nextActive: boolean,
    withUndo = true,
  ) => {
    if (archiveBusyKey) return;
    const prevFloatingChoices = structuredClone(floatingChoices);
    const pairs: Array<{
      before: OptionGroup;
      after: OptionGroup;
      committed?: OptionGroup;
    }> = [];
    if (!nextActive) {
      for (const grp of optionGroups) {
        const hasActiveChoice = grp.choices.some(
          (c) => c.active && (c.availabilityId ?? c.id) === entry.key,
        );
        if (!hasActiveChoice) continue;
        const before = structuredClone(grp);
        const after: OptionGroup = {
          ...grp,
          choices: grp.choices.map((c) =>
            c.active && (c.availabilityId ?? c.id) === entry.key
              ? { ...c, active: false }
              : c,
          ),
        };
        pairs.push({ before, after });
      }
    }
    try {
      setArchiveBusyKey(entry.key);
      setError("");
      for (const pair of pairs) {
        pair.committed =
          (await saveOptionGroup(pair.after, pair.before)) ?? undefined;
      }
      const existsInFloating = prevFloatingChoices.some(
        (c) => (c.availabilityId ?? c.id) === entry.key,
      );
      if (existsInFloating) {
        updateFloatingChoices(
          prevFloatingChoices.map((c) =>
            (c.availabilityId ?? c.id) === entry.key
              ? { ...c, active: nextActive }
              : c,
          ),
        );
      } else if (nextActive) {
        updateFloatingChoices([
          ...prevFloatingChoices,
          {
            ...entry.choice,
            active: true,
            availabilityId: entry.key,
          },
        ]);
      }
      showStaffToast({
        message: nextActive
          ? `กู้คืน "${entry.choice.name}" แล้ว`
          : `เก็บถาวร "${entry.choice.name}" แล้ว`,
        durationMs: withUndo ? 5000 : 2500,
        onUndo: withUndo
          ? async () => {
              for (const pair of pairs) {
                const { next, previous } = buildUndoOptionGroupSave(
                  pair.before,
                  pair.after,
                  pair.committed,
                  optionGroupsRef.current.find((g) => g.id === pair.before.id),
                );
                await saveOptionGroup(next, previous);
              }
              updateFloatingChoices(prevFloatingChoices);
            }
          : undefined,
      });
    } catch (cause) {
      setError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถเปลี่ยนสถานะตัวเลือกได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      setArchiveBusyKey("");
    }
  };

  const handleToggleArchivePoolChoice = async (entry: PoolChoiceEntry) => {
    await applyArchivePoolChoice(entry, !entry.choice.active, true);
  };

  // Unlink choice from ONE group only (sets active: false in Firestore per allow delete: false, keeps active copy in floatingChoices if no other group holds it)
  const handleUnlinkFromGroup = async (
    group: OptionGroup,
    choice: OptionChoice,
  ) => {
    const busyKey = `${group.id}:${choice.id}`;
    if (unlinkBusyKey) return;
    const key = choice.availabilityId ?? choice.id;
    try {
      setUnlinkBusyKey(busyKey);
      setError("");
      const nextChoices = group.choices.map((c) =>
        c.id === choice.id ? { ...c, active: false } : c,
      );
      await saveOptionGroup({ ...group, choices: nextChoices }, group);

      const stillActiveElsewhere = optionGroups.some(
        (other) =>
          other.id !== group.id &&
          other.active &&
          other.choices.some(
            (c) => c.active && (c.availabilityId ?? c.id) === key,
          ),
      );
      if (!stillActiveElsewhere) {
        const exists = floatingChoices.some(
          (c) => (c.availabilityId ?? c.id) === key,
        );
        if (exists) {
          updateFloatingChoices(
            floatingChoices.map((c) =>
              (c.availabilityId ?? c.id) === key ? { ...c, active: true } : c,
            ),
          );
        } else {
          updateFloatingChoices([
            ...floatingChoices,
            { ...choice, active: true, availabilityId: key },
          ]);
        }
      }
      showStaffToast({
        message: `นำ "${choice.name}" ออกจากกลุ่ม ${group.displayName} แล้ว (ยังคงอยู่ในคลัง)`,
        durationMs: 3500,
      });
    } catch (cause) {
      setError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถนำตัวเลือกออกจากกลุ่มได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      setUnlinkBusyKey("");
    }
  };

  // Many-to-many member assignment
  const handleSaveGroupMembers = async (selectedKeys: string[]) => {
    if (!pickerGroup) return;
    const selectedSet = new Set(selectedKeys);
    try {
      setPickerSaving(true);
      setPickerError("");
      setError("");
      const existingByKey = new Map(
        pickerGroup.choices.map((c) => [c.availabilityId ?? c.id, c]),
      );
      const nextChoices: OptionChoice[] = pickerGroup.choices.map((c) => {
        const key = c.availabilityId ?? c.id;
        return { ...c, active: selectedSet.has(key) };
      });
      // Ensure every group gets globally unique choice IDs while sharing availabilityId across groups
      const usedGlobalIds = new Set<string>(
        optionGroups
          .filter((g) => g.id !== pickerGroup.id)
          .flatMap((g) => g.choices.map((c) => c.id)),
      );
      nextChoices.forEach((c) => usedGlobalIds.add(c.id));

      // Add newly selected choices from pool
      let nextOrder = nextChoices.length;
      const addedKeys: string[] = [];
      for (const key of selectedKeys) {
        if (existingByKey.has(key)) continue;
        const poolEntry = choicePool.find((e) => e.key === key);
        if (!poolEntry) continue;
        let assignedId = poolEntry.choice.id;
        if (usedGlobalIds.has(assignedId)) {
          const base = `${pickerGroup.id}-${key}`
            .toLowerCase()
            .replace(/[^a-z0-9-]+/g, "-")
            .replace(/^-|-$/g, "")
            .slice(0, 94) || `choice-${Date.now().toString(36)}`;
          let candidate = base;
          let suffix = 2;
          while (usedGlobalIds.has(candidate)) {
            candidate = `${base}-${suffix}`;
            suffix += 1;
          }
          assignedId = candidate;
        }
        usedGlobalIds.add(assignedId);
        nextChoices.push({
          ...poolEntry.choice,
          id: assignedId,
          availabilityId: key,
          active: true,
          displayOrder: nextOrder,
          everUsed: false,
        });
        nextOrder += 1;
        addedKeys.push(key);
      }

      await saveOptionGroup(
        { ...pickerGroup, choices: nextChoices },
        pickerGroup,
      );

      // Preserve any unlinked choices that are no longer active in any group
      const newlyUnlinked = pickerGroup.choices.filter(
        (c) => c.active && !selectedSet.has(c.availabilityId ?? c.id),
      );
      if (newlyUnlinked.length > 0) {
        const nextFloating = [...floatingChoices];
        let changed = false;
        for (const removed of newlyUnlinked) {
          const key = removed.availabilityId ?? removed.id;
          const activeElsewhere = optionGroups.some(
            (other) =>
              other.id !== pickerGroup.id &&
              other.active &&
              other.choices.some(
                (c) => c.active && (c.availabilityId ?? c.id) === key,
              ),
          );
          if (!activeElsewhere) {
            const idx = nextFloating.findIndex(
              (f) => (f.availabilityId ?? f.id) === key,
            );
            if (idx >= 0) nextFloating[idx] = { ...nextFloating[idx], active: true };
            else
              nextFloating.push({
                ...removed,
                active: true,
                availabilityId: key,
              });
            changed = true;
          }
        }
        if (changed) updateFloatingChoices(nextFloating);
      }

      setPickerError("");
      setPickerGroup(null);
      showStaffToast({
        message: `บันทึกสมาชิกกลุ่ม ${pickerGroup.displayName} แล้ว${addedKeys.length ? ` (+${addedKeys.length})` : ""}`,
        durationMs: 3000,
      });
    } catch (cause) {
      setPickerError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถบันทึกสมาชิกในกลุ่มได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      setPickerSaving(false);
    }
  };

  // Reorder saves
  const handleSavePoolReorder = () => {
    const prev = [...poolOrderIds];
    const nextOrder = swapSubsetOrder(
      choicePool.map((entry) => entry.key),
      filteredPool.map((entry) => entry.key),
      poolReorder.draftIds,
    );
    setPoolOrderIds(nextOrder);
    saveChoicePoolOrder(nextOrder);
    poolReorder.cancel();
    showStaffToast({
      message: "บันทึกลำดับคลังตัวเลือกแล้ว",
      onUndo: () => {
        setPoolOrderIds(prev);
        saveChoicePoolOrder(prev);
      },
    });
  };

  const handleSaveGroupReorder = () => {
    const prev = [...groupOrderIds];
    const nextOrder = swapSubsetOrder(
      sortedGroups.map((group) => group.id),
      visibleGroups.map((group) => group.id),
      groupReorder.draftIds,
    );
    setGroupOrderIds(nextOrder);
    saveOptionGroupOrder(nextOrder);
    groupReorder.cancel();
    showStaffToast({
      message: "บันทึกลำดับกลุ่มตัวเลือกแล้ว",
      onUndo: () => {
        setGroupOrderIds(prev);
        saveOptionGroupOrder(prev);
      },
    });
  };

  const handleSaveMemberReorder = async (group: OptionGroup) => {
    if (memberReorderSavingRef.current) return;
    memberReorderSavingRef.current = true;
    setMemberReorderSaving(true);
    try {
      const draft = memberReorder.draftIds;
      const sortedAllIds = [...group.choices]
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((choice) => choice.id);
      const visibleIds = (
        showArchived
          ? [...group.choices]
          : group.choices.filter((choice) => choice.active)
      )
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((choice) => choice.id);
      const nextIds = swapSubsetOrder(sortedAllIds, visibleIds, draft);
      const rank = new Map(nextIds.map((id, idx) => [id, idx]));
      const updatedChoices = [...group.choices]
        .sort((a, b) => {
          const ra = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
          const rb = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
          return ra - rb || a.displayOrder - b.displayOrder;
        })
        .map((c, idx) => ({ ...c, displayOrder: idx }));
      setError("");
      await saveOptionGroup({ ...group, choices: updatedChoices }, group);
      memberReorder.cancel();
      setMemberReorderGroupId(null);
      showStaffToast({
        message: `บันทึกลำดับสมาชิกกลุ่ม ${group.displayName} แล้ว`,
        durationMs: 2500,
      });
    } catch (cause) {
      setError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถบันทึกลำดับสมาชิกในกลุ่มได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      memberReorderSavingRef.current = false;
      setMemberReorderSaving(false);
    }
  };

  return (
    <section className="catalogue-panel v4-options-page" aria-labelledby="catalogue-heading">
      {/* Configurable Separated Topping Packaging Pricing */}
      <article className="packaging-pricing-card">
        <div>
          <h3>ตั้งค่าราคา “แยกท็อปปิ้ง”</h3>
          <p>
            กำหนดค่าบรรจุภัณฑ์เพิ่มต่อถ้วยเมื่อลูกค้าเลือกแยกท็อปปิ้ง
            (มีผลกับออเดอร์ใหม่ทั้งหน้าร้าน/POS และ Customer QR)
          </p>
        </div>
        <div className="packaging-pricing-grid">
          <label>
            หน้าร้าน / QR / OpenChat (บาท)
            <input
              type="number"
              min="0"
              max="5000"
              step="1"
              aria-label="ราคาแยกท็อปปิ้ง หน้าร้าน / QR / OpenChat"
              value={packagingDraft.walkInQr}
              onChange={(event) => {
                setPackagingError("");
                setPackagingDraft((current) => ({
                  ...current,
                  walkInQr: Number(event.target.value),
                }));
              }}
            />
          </label>
          <label>
            LINE MAN (บาท)
            <input
              type="number"
              min="0"
              max="5000"
              step="1"
              aria-label="ราคาแยกท็อปปิ้ง LINE MAN"
              value={packagingDraft.lineman}
              onChange={(event) => {
                setPackagingError("");
                setPackagingDraft((current) => ({
                  ...current,
                  lineman: Number(event.target.value),
                }));
              }}
            />
          </label>
          <label>
            Grab (บาท)
            <input
              type="number"
              min="0"
              max="5000"
              step="1"
              aria-label="ราคาแยกท็อปปิ้ง Grab"
              value={packagingDraft.grab}
              onChange={(event) => {
                setPackagingError("");
                setPackagingDraft((current) => ({
                  ...current,
                  grab: Number(event.target.value),
                }));
              }}
            />
          </label>
        </div>
        {packagingError && (
          <p className="validation" role="alert">
            {packagingError}
          </p>
        )}
        <div className="packaging-pricing-footer">
          <small className="hint">
            ค่าเริ่มต้นเดิม: หน้าร้าน/QR ฿0 • LINE MAN ฿5 • Grab ฿5
          </small>
          <div>
            {packagingSaved && <small className="saved">บันทึกแล้ว </small>}
            <button
              className="primary v4-btn v4-btn-primary"
              type="button"
              disabled={packagingSaving}
              onClick={() => void handleSavePackagingPricing()}
            >
              <Save size={16} />{" "}
              {packagingSaving ? "กำลังบันทึก…" : "บันทึกราคาแยกท็อปปิ้ง"}
            </button>
          </div>
        </div>
      </article>

      {catalogueError && (
        <p className="validation" role="alert">
          {catalogueAdminErrorMessage(
            catalogueError,
            "ไม่สามารถโหลดข้อมูลแคตตาล็อกได้ กรุณาลองใหม่",
          )}
        </p>
      )}
      {error && !editor && (
        <p className="validation" role="alert">
          {error}
        </p>
      )}

      {/* SECTION 1: Standalone Choice Pool */}
      <section className="v4-pool-section" aria-label="คลังตัวเลือก / ท็อปปิ้งทั้งหมด">
        <div className="v4-section-head">
          <div>
            <h2>คลังตัวเลือก / ท็อปปิ้งทั้งหมด ({choicePool.filter((e) => e.choice.active).length})</h2>
            <p className="muted">
              ตัวเลือกเดียวผูกได้หลายกลุ่ม · ราคา 5 ช่องทางด้านล่างเป็นแบบอ่านอย่างเดียว (กด “แก้ไข” เพื่อเปลี่ยนราคา)
            </p>
          </div>
          <div className="v4-section-actions">
            {!poolReorder.active && (
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                onClick={() => poolReorder.start(filteredPool.map((e) => e.key))}
              >
                <ArrowUpDown size={16} /> จัดลำดับ
              </button>
            )}
            <button
              type="button"
              className="v4-btn v4-btn-primary"
              disabled={poolReorder.active}
              onClick={() => {
                setChoiceError("");
                setChoiceEditor({
                  source: "new-floating",
                  choice: { ...newChoice(floatingChoices.length), name: "" },
                  sessionId: nextSessionId(),
                });
              }}
            >
              <Plus size={16} /> เพิ่มตัวเลือก / ท็อปปิ้งใหม่
            </button>
          </div>
        </div>

        <div className="v4-pool-filter-row" role="group" aria-label="กรองคลังตัวเลือก">
          {(
            [
              ["all", "ทั้งหมด"],
              ["floating", "ยังไม่ผูกกลุ่ม"],
              ["archived", "เก็บถาวร"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`v4-cat-pill ${poolFilter === key ? "is-active" : ""}`}
              aria-pressed={poolFilter === key}
              disabled={poolReorder.active}
              onClick={() => setPoolFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {poolReorder.active && (
          <ReorderBanner
            label="คลังตัวเลือก / ท็อปปิ้ง"
            onSave={handleSavePoolReorder}
            onCancel={poolReorder.cancel}
          />
        )}

        <div className={`v4-choice-compact-grid ${poolReorder.active ? "is-reordering" : ""}`}>
          {filteredPool.length === 0 ? (
            <p className="hint">ไม่มีรายการในมุมมองนี้</p>
          ) : (
            filteredPool.map((entry, idx) => (
              <article
                key={entry.key}
                data-reorder-id={poolReorder.active ? entry.key : undefined}
                className={`v4-choice-compact-card ${!entry.choice.active ? "is-archived" : ""} ${poolReorder.active ? "is-reordering" : ""} ${poolReorder.draggingId === entry.key ? "is-dragging" : ""} ${poolReorder.overId === entry.key && poolReorder.draggingId !== entry.key ? "is-over" : ""}`}
              >
                {poolReorder.active && (
                  <ReorderCardControls
                    index={idx}
                    total={filteredPool.length}
                    label={entry.choice.name}
                    axis="horizontal"
                    handleProps={poolReorder.handleProps(
                      entry.key,
                      entry.choice.name,
                    )}
                    onMovePrev={() => poolReorder.moveBy(idx, -1)}
                    onMoveNext={() => poolReorder.moveBy(idx, 1)}
                  />
                )}
                <div className="v4-choice-compact-top">
                  <div className="v4-choice-compact-title">
                    <strong>{entry.choice.name}</strong>
                    {entry.choice.classification === "premium" && (
                      <span className="v4-badge v4-badge-amber">พรีเมียม</span>
                    )}
                  </div>
                  <div className="v4-choice-compact-btns">
                    <button
                      type="button"
                      className="v4-btn v4-btn-secondary v4-compact-action"
                      disabled={poolReorder.active}
                      aria-label={`แก้ไข ${entry.choice.name} ในคลัง`}
                      onClick={() => {
                        setChoiceError("");
                        setChoiceEditor({
                          source: "pool",
                          choiceKey: entry.key,
                          choice: structuredClone(entry.choice),
                          sessionId: nextSessionId(),
                        });
                      }}
                    >
                      <Pencil size={14} /> แก้ไข
                    </button>
                    <button
                      type="button"
                      className="v4-btn v4-btn-secondary v4-compact-action"
                      disabled={
                        poolReorder.active || archiveBusyKey === entry.key
                      }
                      aria-label={
                        entry.choice.active
                          ? `เก็บถาวร ${entry.choice.name}`
                          : `กู้คืน ${entry.choice.name}`
                      }
                      onClick={() => void handleToggleArchivePoolChoice(entry)}
                    >
                      {entry.choice.active ? (
                        <>
                          <Archive size={14} /> เก็บถาวร
                        </>
                      ) : (
                        <>
                          <RotateCcw size={14} /> กู้คืน
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="v4-membership-tags">
                  {entry.groupNames.length === 0 ? (
                    <span className="v4-member-pill is-floating">
                      ยังไม่ผูกกลุ่ม
                    </span>
                  ) : (
                    entry.groupNames.map((gName) => (
                      <span className="v4-member-pill" key={gName}>
                        {gName}
                      </span>
                    ))
                  )}
                </div>

                <ReadOnlyChannelStrip choice={entry.choice} />
              </article>
            ))
          )}
        </div>
      </section>

      {/* SECTION 2: Option Groups */}
      <div className="section-heading catalogue-heading v4-section-head">
        <div>
          <h2 id="catalogue-heading">กลุ่มตัวเลือกและท็อปปิ้ง</h2>
          <p>
            สร้างกลุ่มตัวเลือก และผูกสมาชิกจากคลังตัวเลือกได้หลายกลุ่มพร้อมกัน
          </p>
        </div>
        <div className="v4-section-actions">
          {!groupReorder.active && (
            <button
              type="button"
              className="v4-btn v4-btn-secondary"
              onClick={() => groupReorder.start(visibleGroups.map((g) => g.id))}
            >
              <ArrowUpDown size={16} /> จัดลำดับกลุ่ม
            </button>
          )}
          <button
            className="primary v4-btn v4-btn-primary"
            type="button"
            disabled={groupReorder.active}
            onClick={() => {
              setError("");
              setEditor({
                draft: newGroup(),
                touchedArchivedIds: [],
                sessionId: nextSessionId(),
              });
            }}
          >
            <Plus size={16} /> เพิ่มกลุ่มตัวเลือก
          </button>
        </div>
      </div>

      {groupReorder.active && (
        <ReorderBanner
          label="กลุ่มตัวเลือก"
          onSave={handleSaveGroupReorder}
          onCancel={groupReorder.cancel}
        />
      )}

      <div className="catalogue-group-list">
        {visibleGroups.length === 0 && (
          <p className="hint">
            {optionGroups.length === 0
              ? "ยังไม่มีกลุ่มตัวเลือก"
              : "ไม่มีกลุ่มตัวเลือกที่เปิดใช้งาน"}
          </p>
        )}
        {visibleGroups.map((group, gIdx) => {
          const isMemberReordering =
            memberReorderGroupId === group.id && memberReorder.active;
          const baseChoices = showArchived
            ? group.choices
            : group.choices.filter((choice) => choice.active);
          const orderedChoices = isMemberReordering
            ? memberReorder.draftIds
                .map((id) => baseChoices.find((c) => c.id === id))
                .filter((c): c is OptionChoice => Boolean(c))
            : [...baseChoices].sort(
                (a, b) => a.displayOrder - b.displayOrder,
              );

          return (
            <article
              data-reorder-id={groupReorder.active ? group.id : undefined}
              className={`catalogue-group-card catalogue-group-card-expanded v4-group-card-tight ${group.active ? "" : "disabled"} ${groupReorder.active ? "is-reordering" : ""}`}
              key={group.id}
            >
              {groupReorder.active && (
                <ReorderCardControls
                  index={gIdx}
                  total={visibleGroups.length}
                  label={group.displayName}
                  axis="vertical"
                  handleProps={groupReorder.handleProps(
                    group.id,
                    group.displayName,
                  )}
                  onMovePrev={() => groupReorder.moveBy(gIdx, -1)}
                  onMoveNext={() => groupReorder.moveBy(gIdx, 1)}
                />
              )}
              <div className="catalogue-group-card-top">
                <div className="catalogue-group-card-heading">
                  <div className="v4-group-title-line">
                    <h3>{group.displayName}</h3>
                    <span
                      className={`status ${group.active ? "completed" : "cancelled"}`}
                    >
                      {group.active ? "เปิดใช้งาน" : "เก็บถาวร"}
                    </span>
                  </div>
                  <p>
                    {group.required ? "จำเป็นต้องเลือก" : "ไม่จำเป็นต้องเลือก"}{" "}
                    · เลือก {group.minSelections}–{group.maxSelections} รายการ ·{" "}
                    {group.choices.filter((c) => c.active).length} สมาชิก
                  </p>
                </div>
                <div className="catalogue-group-card-actions">
                  {group.active && (
                    <button
                      type="button"
                      className="v4-btn v4-btn-primary v4-compact-action"
                      disabled={groupReorder.active || isMemberReordering}
                      onClick={() => {
                        setPickerError("");
                        setPickerGroup(structuredClone(group));
                      }}
                    >
                      <Users size={15} /> เลือกสมาชิกในกลุ่ม
                    </button>
                  )}
                  {group.active && !isMemberReordering && (
                    <button
                      type="button"
                      className="v4-btn v4-btn-secondary v4-compact-action"
                      disabled={groupReorder.active}
                      onClick={() => {
                        setMemberReorderGroupId(group.id);
                        memberReorder.start(orderedChoices.map((c) => c.id));
                      }}
                    >
                      <ArrowUpDown size={14} /> จัดลำดับ
                    </button>
                  )}
                  {!group.active && (
                    <button
                      className="secondary v4-btn v4-btn-secondary"
                      type="button"
                      disabled={restoringGroupId === group.id}
                      onClick={() => void restoreGroup(group)}
                    >
                      <RotateCcw size={15} />{" "}
                      {restoringGroupId === group.id ? "กำลังกู้คืน…" : "กู้คืน"}
                    </button>
                  )}
                  <button
                    className="secondary v4-btn v4-btn-secondary"
                    type="button"
                    disabled={groupReorder.active || isMemberReordering}
                    onClick={() => {
                      setError("");
                      setEditor({
                        original: structuredClone(group),
                        draft: structuredClone(group),
                        touchedArchivedIds: [],
                        sessionId: nextSessionId(),
                      });
                    }}
                  >
                    แก้ไข
                  </button>
                </div>
              </div>

              {isMemberReordering && (
                <ReorderBanner
                  label={`สมาชิกใน ${group.displayName}`}
                  saving={memberReorderSaving}
                  onSave={() => void handleSaveMemberReorder(group)}
                  onCancel={() => {
                    memberReorder.cancel();
                    setMemberReorderGroupId(null);
                  }}
                />
              )}

              {orderedChoices.length > 0 && (
                <div
                  className={`v4-choice-compact-grid ${isMemberReordering ? "is-reordering" : ""}`}
                >
                  {orderedChoices.map((choice, cIdx) => (
                    <div
                      key={choice.id}
                      data-reorder-id={isMemberReordering ? choice.id : undefined}
                      className={`v4-choice-compact-card is-member ${choice.active ? "" : "is-archived"} ${isMemberReordering ? "is-reordering" : ""}`}
                    >
                      {isMemberReordering && (
                        <ReorderCardControls
                          index={cIdx}
                          total={orderedChoices.length}
                          label={choice.name}
                          axis="horizontal"
                          handleProps={memberReorder.handleProps(
                            choice.id,
                            choice.name,
                          )}
                          onMovePrev={() => memberReorder.moveBy(cIdx, -1)}
                          onMoveNext={() => memberReorder.moveBy(cIdx, 1)}
                        />
                      )}
                      <div className="v4-choice-compact-top">
                        <div className="v4-choice-compact-title">
                          <strong>{choice.name}</strong>
                          {choice.classification === "premium" && (
                            <span className="v4-badge v4-badge-amber">
                              พรีเมียม
                            </span>
                          )}
                          {!choice.active && (
                            <span className="status cancelled">เก็บถาวร</span>
                          )}
                        </div>
                        <div className="v4-choice-compact-btns">
                          <button
                            type="button"
                            className="v4-btn v4-btn-secondary v4-compact-action"
                            disabled={isMemberReordering}
                            aria-label={`แก้ไข ${choice.name}`}
                            onClick={() => {
                              setChoiceError("");
                              setChoiceEditor({
                                source: "card",
                                group: structuredClone(group),
                                choiceKey: choice.availabilityId ?? choice.id,
                                choice: structuredClone(choice),
                                sessionId: nextSessionId(),
                              });
                            }}
                          >
                            <Pencil size={14} /> แก้ไข
                          </button>
                          {choice.active && (
                            <button
                              type="button"
                              className="v4-btn v4-btn-danger v4-compact-action"
                              disabled={
                                isMemberReordering ||
                                memberReorderSaving ||
                                unlinkBusyKey === `${group.id}:${choice.id}`
                              }
                              aria-label={`นำ ${choice.name} ออกจาก ${group.displayName}`}
                              onClick={() =>
                                void handleUnlinkFromGroup(group, choice)
                              }
                            >
                              <Unlink size={14} /> นำออก
                            </button>
                          )}
                        </div>
                      </div>
                      <ReadOnlyChannelStrip choice={choice} />
                    </div>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>

      <div className="archive-filter-bar">
        <label className="inline-check">
          <input
            type="checkbox"
            checked={showArchived}
            disabled={groupReorder.active || memberReorder.active || memberReorderSaving}
            onChange={(event) => setShowArchived(event.target.checked)}
          />
          <span>
            แสดงรายการที่เก็บถาวร
            {totalArchivedCount > 0 ? ` (${totalArchivedCount})` : ""}
          </span>
        </label>
      </div>

      {/* Group Editor Modal (V4 modal shell, preserves Dev legacy fields & choice editing) */}
      {editor && (
        <div
          className="v4-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (!saving && e.target === e.currentTarget) setEditor(null);
          }}
        >
          <section className="v4-modal v4-modal-lg catalogue-editor">
            <div className="v4-modal-head">
              <div>
                <p className="v4-eyebrow">กลุ่มตัวเลือก</p>
                <h2>
                  {editor.original
                    ? `แก้ไข ${editor.original.displayName}`
                    : "เพิ่มกลุ่มตัวเลือก"}
                </h2>
              </div>
              <button
                type="button"
                className="v4-btn v4-btn-ghost v4-btn-icon"
                aria-label="ปิดหน้าต่าง"
                disabled={saving}
                onClick={() => setEditor(null)}
              >
                ×
              </button>
            </div>
            <div className="v4-modal-body">
            <p className="hint">
              ตั้งชื่อ เพิ่มรายการตัวเลือก และกำหนดจำนวนที่ลูกค้าเลือกได้
            </p>
            <div className="form-grid">
              <label className="wide">
                ชื่อที่แสดง
                <input
                  value={editor.draft.displayName}
                  onChange={(event) =>
                    changeGroup("displayName", event.target.value)
                  }
                />
              </label>
              <label>
                จำนวนเลือกขั้นต่ำ (0 = ไม่จำเป็น)
                <input
                  min="0"
                  max="10"
                  type="number"
                  value={editor.draft.minSelections}
                  onChange={(event) => {
                    const minimum = Number(event.target.value);
                    changeGroup("minSelections", minimum);
                    changeGroup("required", minimum > 0);
                  }}
                />
              </label>
              <label>
                จำนวนเลือกสูงสุด
                <input
                  min="0"
                  max="10"
                  type="number"
                  value={editor.draft.maxSelections}
                  onChange={(event) =>
                    changeGroup("maxSelections", Number(event.target.value))
                  }
                />
              </label>
              <label className="inline-check">
                <input
                  checked={editor.draft.required}
                  type="checkbox"
                  onChange={(event) =>
                    changeGroup("required", event.target.checked)
                  }
                />
                จำเป็นต้องเลือกเป็นค่าเริ่มต้น
              </label>
              <label className="inline-check">
                <input
                  checked={editor.draft.allowDuplicates}
                  type="checkbox"
                  onChange={(event) =>
                    changeGroup("allowDuplicates", event.target.checked)
                  }
                />
                อนุญาตให้เลือกซ้ำ
              </label>
              {editor.original && (
                <label className="inline-check wide">
                  <input
                    checked={editor.draft.active}
                    type="checkbox"
                    onChange={(event) =>
                      changeGroup("active", event.target.checked)
                    }
                  />
                  {editor.draft.active
                    ? "เปิดใช้งานกลุ่มตัวเลือก"
                    : "กู้คืนกลุ่มตัวเลือก"}
                </label>
              )}
              {showLegacyFields && (
                <details className="wide catalogue-advanced">
                  <summary>การตั้งค่าขั้นสูง</summary>
                  <div className="form-grid">
                    <label>
                      ID ถาวร
                      <input
                        disabled
                        value={
                          editor.draft.id.startsWith("__draft-")
                            ? "ระบบจะสร้างเมื่อบันทึก"
                            : editor.draft.id
                        }
                      />
                    </label>
                    <label>
                      ลำดับการแสดงผล
                      <input
                        min="0"
                        max="10000"
                        type="number"
                        value={editor.draft.displayOrder}
                        onChange={(event) =>
                          changeGroup(
                            "displayOrder",
                            Number(event.target.value),
                          )
                        }
                      />
                    </label>
                    <label>
                      การกำหนดราคา
                      <select
                        value={editor.draft.pricingMode}
                        onChange={(event) =>
                          changeGroup(
                            "pricingMode",
                            event.target.value as OptionGroup["pricingMode"],
                          )
                        }
                      >
                        <option value="choice-surcharge">
                          ราคาเพิ่มตามตัวเลือก
                        </option>
                        <option value="legacy-topping">
                          ราคาท็อปปิ้งแบบเดิม
                        </option>
                      </select>
                    </label>
                  </div>
                </details>
              )}
            </div>

            <div className="catalogue-choice-heading">
              <h3>ตัวเลือก</h3>
              <button
                className="secondary"
                type="button"
                onClick={() =>
                  changeGroup("choices", [
                    ...editor.draft.choices,
                    newChoice(editor.draft.choices.length),
                  ])
                }
              >
                <Plus /> เพิ่มตัวเลือก
              </button>
            </div>
            <div className="catalogue-choice-list">
              {editor.draft.choices.length === 0 && (
                <p className="hint">
                  ยังไม่มีตัวเลือก กด “เพิ่มตัวเลือก” เพื่อเริ่มต้น
                </p>
              )}
              {editor.draft.choices
                .filter(
                  (choice) =>
                    showArchived ||
                    choice.active ||
                    editor.touchedArchivedIds.includes(choice.id),
                )
                .map((choice) => (
                  <fieldset
                    className={`catalogue-choice-card ${choice.active ? "" : "archived"}`}
                    key={choice.id}
                  >
                    <legend>{choice.name}</legend>
                    <div className="catalogue-choice-inline-row">
                      <label>
                        ชื่อตัวเลือก
                        <input
                          value={choice.name}
                          onChange={(event) =>
                            changeChoice(choice.id, "name", event.target.value)
                          }
                        />
                      </label>
                      <div className="catalogue-choice-inline-actions">
                        <button
                          className="secondary"
                          type="button"
                          onClick={() => {
                            setChoiceError("");
                            setChoiceEditor({
                              source: "group-draft",
                              group: editor.draft,
                              choice: structuredClone(choice),
                              sessionId: nextSessionId(),
                            });
                          }}
                        >
                          <Pencil /> ประเภทและราคา
                        </button>
                        {choice.active ? (
                          <button
                            className="secondary"
                            type="button"
                            onClick={() => archiveChoiceInDraft(choice)}
                          >
                            <Archive /> เก็บถาวร
                          </button>
                        ) : (
                          <button
                            className="secondary"
                            type="button"
                            onClick={() =>
                              changeChoice(choice.id, "active", true)
                            }
                          >
                            <RotateCcw /> กู้คืนตัวเลือก
                          </button>
                        )}
                      </div>
                    </div>
                    {showLegacyFields && (
                      <details className="catalogue-choice-advanced">
                        <summary>ข้อมูลเพิ่มเติมและการเก็บถาวร</summary>
                        <div className="form-grid">
                          <label>
                            ID ถาวร
                            <input
                              disabled
                              value={
                                choice.id.startsWith("__draft-")
                                  ? "ระบบจะสร้างเมื่อบันทึก"
                                  : choice.id
                              }
                            />
                          </label>
                          <label>
                            ลำดับการแสดงผล
                            <input
                              min="0"
                              max="10000"
                              type="number"
                              value={choice.displayOrder}
                              onChange={(event) =>
                                changeChoice(
                                  choice.id,
                                  "displayOrder",
                                  Number(event.target.value),
                                )
                              }
                            />
                          </label>
                          <label className="inline-check">
                            <input
                              checked={choice.active}
                              type="checkbox"
                              onChange={(event) =>
                                changeChoice(
                                  choice.id,
                                  "active",
                                  event.target.checked,
                                )
                              }
                            />
                            {choice.active
                              ? "เปิดใช้งานตัวเลือก"
                              : "กู้คืนตัวเลือก"}
                          </label>
                        </div>
                      </details>
                    )}
                  </fieldset>
                ))}
            </div>
            {error && <p className="validation">{error}</p>}
            </div>
            <div className="v4-modal-foot">
              <button
                className="secondary v4-btn v4-btn-secondary"
                type="button"
                disabled={saving}
                onClick={() => setEditor(null)}
              >
                ปิด
              </button>
              <button
                className="primary v4-btn v4-btn-primary"
                type="button"
                disabled={saving}
                onClick={() => void saveGroupEditor()}
              >
                <Save /> {saving ? "กำลังบันทึก…" : "บันทึกกลุ่มตัวเลือก"}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Choice Editor Modal (V4 modal shell, single source for editing 5-channel prices) */}
      {choiceEditor && (
        <div
          className="v4-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (!choiceSaving && e.target === e.currentTarget) {
              setChoiceError("");
              setChoiceEditor(null);
            }
          }}
        >
          <section className="v4-modal choice-quick-editor">
            <div className="v4-modal-head">
              <div>
                <p className="v4-eyebrow">คลังตัวเลือก / ท็อปปิ้ง</p>
                <h2>
                  {choiceEditor.source === "new-floating"
                    ? "เพิ่มตัวเลือก / ท็อปปิ้งใหม่"
                    : `แก้ไข ${choiceEditor.choice.name}`}
                </h2>
              </div>
              <button
                type="button"
                className="v4-btn v4-btn-ghost v4-btn-icon"
                aria-label="ปิดหน้าต่าง"
                disabled={choiceSaving}
                onClick={() => {
                  setChoiceError("");
                  setChoiceEditor(null);
                }}
              >
                ×
              </button>
            </div>
            <div className="v4-modal-body">
            <p className="hint">
              {choiceEditor.source === "new-floating"
                ? "สร้างลงคลังตัวเลือก (ยังไม่ผูกกลุ่ม) สามารถนำไปผูกได้หลายกลุ่มภายหลัง"
                : choiceEditor.group
                  ? `กลุ่ม ${choiceEditor.group.displayName}`
                  : "แก้ไขแล้วจะมีผลทุกกลุ่มที่ผูกตัวเลือกนี้"}
            </p>
            <div className="form-grid">
              <label className="wide">
                ชื่อตัวเลือก
                <input
                  value={choiceEditor.choice.name}
                  placeholder="เช่น มะม่วงสุก, โอริโอ้ครัมเบิ้ล"
                  onChange={(event) =>
                    updateChoiceEditor("name", event.target.value)
                  }
                />
              </label>
              <label>
                ประเภทตัวเลือก
                <select
                  value={choiceEditor.choice.classification}
                  onChange={(event) =>
                    updateChoiceEditor(
                      "classification",
                      event.target.value as OptionChoice["classification"],
                    )
                  }
                >
                  <option value="normal">ปกติ</option>
                  <option value="premium">พรีเมียม</option>
                </select>
              </label>
              <label>
                ราคาเพิ่มเริ่มต้น
                <input
                  type="number"
                  min="0"
                  max="5000"
                  value={choiceEditor.choice.surcharge}
                  onChange={(event) =>
                    updateChoiceEditor("surcharge", Number(event.target.value))
                  }
                />
              </label>
              {surchargeChannelFields.map(([channel, label]) => (
                <label key={channel}>
                  {label}
                  <input
                    type="number"
                    min="0"
                    max="5000"
                    value={
                      choiceEditor.choice.channelSurcharges?.[channel] ?? ""
                    }
                    placeholder={getChoiceSurchargeHint(
                      choiceEditor.choice,
                      channel,
                    )}
                    onChange={(event) =>
                      setChoiceChannelSurcharge(channel, event.target.value)
                    }
                  />
                </label>
              ))}
            </div>
            {choiceEditor.source !== "new-floating" && (
              <div className="choice-sale-state">
                <span>
                  สถานะการใช้งาน:{" "}
                  <strong>
                    {choiceEditor.choice.active ? "เปิดใช้งาน" : "เก็บถาวร"}
                  </strong>
                </span>
                {choiceEditor.choice.active ? (
                  <button
                    type="button"
                    className="secondary v4-btn v4-btn-secondary"
                    onClick={() => {
                      const sessionId = choiceEditor.sessionId;
                      const choiceId = choiceEditor.choice.id;
                      updateChoiceEditor("active", false);
                      showStaffToast({
                        message: `เปลี่ยนสถานะ "${choiceEditor.choice.name}" เป็นเก็บถาวรแล้ว (กดบันทึกเพื่อยืนยัน)`,
                        onUndo: () =>
                          setChoiceEditor((current) =>
                            current &&
                            current.sessionId === sessionId &&
                            current.choice.id === choiceId
                              ? {
                                  ...current,
                                  choice: { ...current.choice, active: true },
                                }
                              : current,
                          ),
                      });
                    }}
                  >
                    <Archive /> เก็บถาวร
                  </button>
                ) : (
                  <button
                    type="button"
                    className="secondary v4-btn v4-btn-secondary"
                    onClick={() => updateChoiceEditor("active", true)}
                  >
                    <RotateCcw /> กู้คืนตัวเลือก
                  </button>
                )}
              </div>
            )}
            <p className="hint">
              เว้นว่างเพื่อใช้ค่าเริ่มต้น โดย OpenChat และ Customer QR
              จะใช้ราคาหน้าร้าน และ Grab จะใช้ราคา LINE MAN
              เมื่อไม่ได้กำหนดราคาเฉพาะ
            </p>
            {choiceError && <p className="validation">{choiceError}</p>}
            </div>
            <div className="v4-modal-foot">
              <button
                className="secondary v4-btn v4-btn-secondary"
                type="button"
                disabled={choiceSaving}
                onClick={() => {
                  setChoiceError("");
                  setChoiceEditor(null);
                }}
              >
                ปิด
              </button>
              <button
                className="primary v4-btn v4-btn-primary"
                type="button"
                disabled={choiceSaving}
                onClick={() => void saveChoiceEditor()}
              >
                <Save />{" "}
                {choiceSaving
                  ? "กำลังบันทึก…"
                  : choiceEditor.source === "group-draft"
                    ? "ตกลง"
                    : "บันทึกรายละเอียด"}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Many-to-Many Member Picker Modal */}
      {pickerGroup && (
        <GroupMemberPickerModal
          group={pickerGroup}
          pool={choicePool}
          busy={pickerSaving}
          error={pickerError}
          onClose={() => {
            setPickerError("");
            setPickerGroup(null);
          }}
          onSave={handleSaveGroupMembers}
        />
      )}
    </section>
  );
}
