import { Archive, Pencil, Plus, RotateCcw, Save, Tag } from "lucide-react";
import { useEffect, useState } from "react";
import {
  catalogueAdminErrorMessage,
  resolveCatalogueDraftIds,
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
import { fallbackOptionGroups } from "../optionCatalogue";
import { useData } from "../store";
import PromotionOverrideModal from "./PromotionOverrideModal";
import {
  createDefaultCustomOverride,
  DEFAULT_PROMOTIONS_SETTINGS,
  formatChannelRuleSummary,
  formatScheduleSummary,
  validateChoicePromotion,
} from "../utils/discountPricing";
import type {
  ChoicePromotionConfig,
  ChoiceSurchargeChannel,
  OptionChoice,
  OptionGroup,
  SeparatedPackagingPricing,
} from "../types";

interface Props {
  showLegacyFields?: boolean;
  onOpenStorePromo?(): void;
}

interface GroupEditor {
  original?: OptionGroup;
  draft: OptionGroup;
  touchedArchivedIds: string[];
}

interface ChoiceEditorState {
  source: "card" | "group-draft";
  group: OptionGroup;
  choice: OptionChoice;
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

function formatChoiceBadge(choice: OptionChoice): string {
  const parts = [choice.classification === "premium" ? "พรีเมียม" : "ปกติ"];
  if (choice.surcharge > 0) parts.push(`+${money(choice.surcharge)}`);
  return parts.join(" · ");
}

export default function OptionGroupManager({
  showLegacyFields: showLegacyFieldsProp,
  onOpenStorePromo,
}: Props) {
  const sessionLegacyFields = useShowLegacyFields();
  const showLegacyFields = showLegacyFieldsProp ?? sessionLegacyFields;
  const {
    optionGroups: storedOptionGroups,
    promotions: storedPromotions,
    packagingPricing: storedPackagingPricing,
    catalogueError,
    saveOptionGroup,
    savePromotions,
    savePackagingPricing,
  } = useData();
  const promotions = storedPromotions ?? DEFAULT_PROMOTIONS_SETTINGS;
  const currentPackagingPricing = normalizePackagingPricing(
    storedPackagingPricing ?? DEFAULT_PACKAGING_PRICING,
  );
  const optionGroups = storedOptionGroups ?? fallbackOptionGroups;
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
  const customChoicePromoCount = Object.values(
    promotions.choicePromotions,
  ).filter((entry) => entry.inheritStoreDiscount === false).length;
  const [editor, setEditor] = useState<GroupEditor | null>(null);
  const [choiceEditor, setChoiceEditor] = useState<ChoiceEditorState | null>(
    null,
  );
  const [choicePromoDraft, setChoicePromoDraft] =
    useState<ChoicePromotionConfig | null>(null);
  const [choicePromoModalOpen, setChoicePromoModalOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [saving, setSaving] = useState(false);
  const [choiceSaving, setChoiceSaving] = useState(false);
  const [restoringGroupId, setRestoringGroupId] = useState("");
  const [error, setError] = useState("");
  const [choiceError, setChoiceError] = useState("");

  const sortedGroups = [...optionGroups].sort(
    (left, right) =>
      left.displayOrder - right.displayOrder || left.id.localeCompare(right.id),
  );
  const archivedGroupCount = optionGroups.filter((group) => !group.active).length;
  const archivedChoiceCount = optionGroups.reduce(
    (sum, group) => sum + group.choices.filter((choice) => !choice.active).length,
    0,
  );
  const totalArchivedCount = archivedGroupCount + archivedChoiceCount;
  const visibleGroups = showArchived
    ? sortedGroups
    : sortedGroups.filter((group) => group.active);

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
    if (
      !window.confirm(`ยืนยันการเก็บ “${choice.name}” เป็นรายการถาวรหรือไม่?`)
    )
      return;
    changeChoice(choice.id, "active", false);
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

  const save = async () => {
    if (!editor) return;
    const archivesGroup = editor.original?.active && !editor.draft.active;
    const archivesChoices = editor.original?.choices.some(
      (choice) =>
        choice.active &&
        editor.draft.choices.some(
          (draftChoice) => draftChoice.id === choice.id && !draftChoice.active,
        ),
    );
    if (
      (archivesGroup || archivesChoices) &&
      !window.confirm(
        "เก็บรายการที่ปิดใช้งานเป็นรายการถาวรหรือไม่? ข้อมูลประวัติเดิมจะยังคงอยู่",
      )
    )
      return;
    try {
      setSaving(true);
      setError("");
      const resolved = resolveCatalogueDraftIds(editor.draft, optionGroups);
      await saveOptionGroup(resolved, editor.original);
      setEditor(null);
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
                    ? choiceEditor.choice
                    : choice,
                ),
              },
            }
          : current,
      );
      setChoiceEditor(null);
      return;
    }

    if (choiceEditor.source === "card" && choicePromoDraft) {
      const promoErrors = validateChoicePromotion(
        choicePromoDraft,
        choiceEditor.choice,
        getChoiceSurcharge,
      );
      if (promoErrors.length > 0) {
        setChoiceError(promoErrors.join(" • "));
        return;
      }
    }

    try {
      setChoiceSaving(true);
      setChoiceError("");
      await saveOptionGroup(
        {
          ...choiceEditor.group,
          choices: choiceEditor.group.choices.map((choice) =>
            choice.id === choiceEditor.choice.id ? choiceEditor.choice : choice,
          ),
        },
        choiceEditor.group,
      );
      if (choicePromoDraft && savePromotions) {
        await savePromotions({
          ...promotions,
          choicePromotions: {
            ...promotions.choicePromotions,
            [choiceEditor.choice.id]: choicePromoDraft,
          },
        });
      }
      setChoicePromoDraft(null);
      setChoicePromoModalOpen(false);
      setChoiceEditor(null);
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

  return (
    <section className="catalogue-panel" aria-labelledby="catalogue-heading">
      <article className="packaging-pricing-card">
        <div>
          <h3>ตั้งค่าราคา “แยกท็อปปิ้ง”</h3>
          <p>
            กำหนดค่าบรรจุภัณฑ์เพิ่มต่อถ้วยเมื่อลูกค้าเลือกแยกท็อปปิ้ง
            (มีผลกับออเดอร์ใหม่ทั้งหน้าร้าน/POS และ Customer QR
            โดยไม่กระทบประวัติออเดอร์เก่า)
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
              className="primary"
              type="button"
              disabled={packagingSaving}
              onClick={() => void handleSavePackagingPricing()}
            >
              <Save />{" "}
              {packagingSaving ? "กำลังบันทึก…" : "บันทึกราคาแยกท็อปปิ้ง"}
            </button>
          </div>
        </div>
      </article>

      <article className="topping-promo-summary-card">
        <div className="topping-promo-summary-head">
          <div>
            <div className="promo-topping-card-title">
              <Tag />
              <h3>ส่วนลดท็อปปิ้ง / ตัวเลือก</h3>
              <span
                className={`status ${promotions.storePromotion.enabled && promotions.storePromotion.applyToToppings ? "completed" : "cancelled"}`}
              >
                {promotions.storePromotion.enabled &&
                promotions.storePromotion.applyToToppings
                  ? "ลดตามโปรทั้งร้าน"
                  : "ไม่ลดตามโปรทั้งร้าน"}
              </span>
            </div>
            <p>
              แตะที่ป้ายท็อปปิ้งหรือตัวเลือกด้านล่างเพื่อตั้งค่าส่วนลดเฉพาะตัวเลือก
              {customChoicePromoCount > 0
                ? ` • ตั้งค่าเฉพาะไว้ ${customChoicePromoCount} รายการ`
                : ""}
            </p>
          </div>
          {onOpenStorePromo && (
            <button
              type="button"
              className="secondary"
              onClick={onOpenStorePromo}
            >
              ตั้งค่าโปรโมชั่นทั้งร้าน
            </button>
          )}
        </div>
      </article>

      <div className="section-heading catalogue-heading">
        <div>
          <h2 id="catalogue-heading">กลุ่มตัวเลือกและท็อปปิ้ง</h2>
          <p>
            สร้างกลุ่มตัวเลือก ปรับประเภทและราคาเพิ่มรายช่องทาง
            รายการที่เก็บถาวรจะยังคงข้อมูลประวัติเดิมไว้
          </p>
        </div>
        <button
          className="primary"
          type="button"
          onClick={() => {
            setError("");
            setEditor({ draft: newGroup(), touchedArchivedIds: [] });
          }}
        >
          <Plus /> เพิ่มกลุ่มตัวเลือก
        </button>
      </div>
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
      <div className="catalogue-group-list">
        {visibleGroups.length === 0 && (
          <p className="hint">
            {optionGroups.length === 0
              ? "ยังไม่มีกลุ่มตัวเลือก"
              : "ไม่มีกลุ่มตัวเลือกที่เปิดใช้งาน"}
          </p>
        )}
        {visibleGroups.map((group) => {
          const visibleChoices = showArchived
            ? group.choices
            : group.choices.filter((choice) => choice.active);
          return (
            <article
              className={`catalogue-group-card catalogue-group-card-expanded ${group.active ? "" : "disabled"}`}
              key={group.id}
            >
              <div className="catalogue-group-card-top">
                <div className="catalogue-group-card-heading">
                  <h3>{group.displayName}</h3>
                  <p>
                    {group.required ? "จำเป็นต้องเลือก" : "ไม่จำเป็นต้องเลือก"}{" "}
                    · เลือก {group.minSelections}–{group.maxSelections} รายการ ·{" "}
                    {group.choices.length} ตัวเลือก
                  </p>
                </div>
                <div className="catalogue-group-card-actions">
                  <span
                    className={`status ${group.active ? "completed" : "cancelled"}`}
                  >
                    {group.active ? "เปิดใช้งาน" : "เก็บถาวร"}
                  </span>
                  {!group.active && (
                    <button
                      className="secondary"
                      type="button"
                      disabled={restoringGroupId === group.id}
                      onClick={() => void restoreGroup(group)}
                    >
                      <RotateCcw />{" "}
                      {restoringGroupId === group.id ? "กำลังกู้คืน…" : "กู้คืน"}
                    </button>
                  )}
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => {
                      setError("");
                      setEditor({
                        original: structuredClone(group),
                        draft: structuredClone(group),
                        touchedArchivedIds: [],
                      });
                    }}
                  >
                    แก้ไข
                  </button>
                </div>
              </div>
              {visibleChoices.length > 0 && (
                <div className="catalogue-choice-chip-list">
                  {visibleChoices.map((choice) => {
                    const choicePromo = promotions.choicePromotions[choice.id];
                    const choicePromoLabel =
                      choicePromo?.inheritStoreDiscount === false
                        ? choicePromo.overrideMode === "custom"
                          ? `เฉพาะ ${formatChannelRuleSummary(choicePromo.channels?.walkInQr)}`
                          : "ไม่ร่วมโปรฯ"
                        : "";
                    return (
                      <button
                        type="button"
                        className={`catalogue-choice-chip ${choice.active ? "" : "archived"}`}
                        key={choice.id}
                        onClick={() => {
                          setChoiceError("");
                          setChoicePromoDraft(
                            promotions.choicePromotions[choice.id] ?? {
                              inheritStoreDiscount: true,
                            },
                          );
                          setChoiceEditor({
                            source: "card",
                            group: structuredClone(group),
                            choice: structuredClone(choice),
                          });
                        }}
                      >
                        <strong>{choice.name}</strong>
                        <small>{formatChoiceBadge(choice)}</small>
                        {choicePromoLabel && (
                          <span
                            className={`choice-promo-pill ${choicePromo?.overrideMode === "custom" ? "" : "muted-pill"}`}
                          >
                            {choicePromoLabel}
                          </span>
                        )}
                        {!choice.active && (
                          <span className="status cancelled">เก็บถาวร</span>
                        )}
                      </button>
                    );
                  })}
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
            onChange={(event) => setShowArchived(event.target.checked)}
          />
          <span>
            แสดงรายการที่เก็บถาวร
            {totalArchivedCount > 0 ? ` (${totalArchivedCount})` : ""}
          </span>
        </label>
      </div>

      {editor && (
        <div className="modal-backdrop">
          <section className="modal-card catalogue-editor">
            <h2>
              {editor.original
                ? `แก้ไข ${editor.original.displayName}`
                : "เพิ่มกลุ่มตัวเลือก"}
            </h2>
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
                        <small className="choice-meta-pill">
                          {formatChoiceBadge(choice)}
                        </small>
                        <button
                          className="secondary"
                          type="button"
                          onClick={() => {
                            setChoiceError("");
                            setChoiceEditor({
                              source: "group-draft",
                              group: editor.draft,
                              choice: structuredClone(choice),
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
            <div className="modal-footer">
              <button
                className="secondary"
                type="button"
                disabled={saving}
                onClick={() => setEditor(null)}
              >
                ยกเลิก
              </button>
              <button
                className="primary"
                type="button"
                disabled={saving}
                onClick={() => void save()}
              >
                <Save /> {saving ? "กำลังบันทึก…" : "บันทึกกลุ่มตัวเลือก"}
              </button>
            </div>
          </section>
        </div>
      )}

      {choiceEditor && (
        <div className="modal-backdrop">
          <section className="modal-card choice-quick-editor">
            <h2>แก้ไข {choiceEditor.choice.name}</h2>
            <p className="hint">กลุ่ม {choiceEditor.group.displayName}</p>
            <div className="form-grid">
              <label className="wide">
                ชื่อตัวเลือก
                <input
                  value={choiceEditor.choice.name}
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
              {showLegacyFields && (
                <>
                  <label>
                    ID ถาวร
                    <input
                      disabled
                      value={
                        choiceEditor.choice.id.startsWith("__draft-")
                          ? "ระบบจะสร้างเมื่อบันทึก"
                          : choiceEditor.choice.id
                      }
                    />
                  </label>
                  <label>
                    ลำดับการแสดงผล
                    <input
                      min="0"
                      max="10000"
                      type="number"
                      value={choiceEditor.choice.displayOrder}
                      onChange={(event) =>
                        updateChoiceEditor(
                          "displayOrder",
                          Number(event.target.value),
                        )
                      }
                    />
                  </label>
                </>
              )}
            </div>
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
                  className="secondary"
                  onClick={() => {
                    if (
                      window.confirm(
                        `ยืนยันการเก็บ “${choiceEditor.choice.name}” เป็นรายการถาวรหรือไม่?`,
                      )
                    )
                      updateChoiceEditor("active", false);
                  }}
                >
                  <Archive /> เก็บถาวร
                </button>
              ) : (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => updateChoiceEditor("active", true)}
                >
                  <RotateCcw /> กู้คืนตัวเลือก
                </button>
              )}
            </div>
            {choiceEditor.source === "card" && choicePromoDraft && (
              <fieldset className="promo-fieldset">
                <legend>ส่วนลด / โปรโมชั่นของตัวเลือกนี้</legend>
                <label className="inline-check">
                  <input
                    type="checkbox"
                    aria-label="ใช้โปรโมชั่นเริ่มต้นของร้านสำหรับตัวเลือกนี้"
                    checked={choicePromoDraft.inheritStoreDiscount !== false}
                    onChange={(event) =>
                      setChoicePromoDraft(
                        event.target.checked
                          ? { inheritStoreDiscount: true }
                          : {
                              inheritStoreDiscount: false,
                              overrideMode: "none",
                            },
                      )
                    }
                  />
                  <span>ใช้ค่าเริ่มต้นของร้าน</span>
                </label>
                {choicePromoDraft.inheritStoreDiscount === false ? (
                  <div className="promo-override-options">
                    <div className="segmented promo-schedule-toggle">
                      <label>
                        <input
                          type="radio"
                          name="choice-promo-override"
                          checked={choicePromoDraft.overrideMode !== "custom"}
                          onChange={() =>
                            setChoicePromoDraft({
                              inheritStoreDiscount: false,
                              overrideMode: "none",
                            })
                          }
                        />
                        <span>ไม่ลดราคา</span>
                      </label>
                      <label>
                        <input
                          type="radio"
                          name="choice-promo-override"
                          checked={choicePromoDraft.overrideMode === "custom"}
                          onChange={() =>
                            setChoicePromoDraft(
                              choicePromoDraft.overrideMode === "custom"
                                ? choicePromoDraft
                                : createDefaultCustomOverride(),
                            )
                          }
                        />
                        <span>กำหนดส่วนลดเฉพาะตัวเลือก</span>
                      </label>
                    </div>
                    {choicePromoDraft.overrideMode === "custom" && (
                      <div className="promo-override-summary">
                        <small>
                          หน้าร้าน/QR:{" "}
                          {formatChannelRuleSummary(
                            choicePromoDraft.channels?.walkInQr,
                          )}{" "}
                          • LINE MAN:{" "}
                          {formatChannelRuleSummary(
                            choicePromoDraft.channels?.lineman,
                          )}{" "}
                          • Grab:{" "}
                          {formatChannelRuleSummary(
                            choicePromoDraft.channels?.grab,
                          )}{" "}
                          • {formatScheduleSummary(choicePromoDraft.schedule)}
                        </small>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => setChoicePromoModalOpen(true)}
                        >
                          ตั้งค่าส่วนลดเฉพาะตัวเลือก
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="hint">
                    ท็อปปิ้ง/ตัวเลือกจะไม่ถูกหักส่วนลด
                    เว้นแต่เปิด “ใช้ส่วนลดทั้งร้านกับท็อปปิ้ง/ตัวเลือกด้วย”
                  </p>
                )}
              </fieldset>
            )}
            <p className="hint">
              เว้นว่างเพื่อใช้ค่าเริ่มต้น โดย OpenChat และ Customer QR
              จะใช้ราคาหน้าร้าน และ Grab จะใช้ราคา LINE MAN
              เมื่อไม่ได้กำหนดราคาเฉพาะ
            </p>
            {choiceError && <p className="validation">{choiceError}</p>}
            <div className="modal-footer">
              <button
                className="secondary"
                type="button"
                disabled={choiceSaving}
                onClick={() => {
                  setChoicePromoDraft(null);
                  setChoicePromoModalOpen(false);
                  setChoiceEditor(null);
                }}
              >
                ยกเลิก
              </button>
              <button
                className="primary"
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
      {choicePromoModalOpen && choiceEditor && choicePromoDraft && (
        <PromotionOverrideModal
          title={`ส่วนลดเฉพาะตัวเลือก ${choiceEditor.choice.name}`}
          subtitle="ใช้กับราคาเพิ่มของตัวเลือกนี้เท่านั้น (สามารถลดเหลือ 0 บาทได้)"
          initial={choicePromoDraft}
          allowZero
          basePrices={{
            walkInQr: getChoiceSurcharge(choiceEditor.choice, "หน้าร้าน"),
            lineman: getChoiceSurcharge(choiceEditor.choice, "Lineman"),
            grab: getChoiceSurcharge(choiceEditor.choice, "Grab"),
          }}
          onClose={() => setChoicePromoModalOpen(false)}
          onSave={(nextConfig) => {
            setChoicePromoDraft(nextConfig);
            setChoiceError("");
            setChoicePromoModalOpen(false);
          }}
        />
      )}
    </section>
  );
}
