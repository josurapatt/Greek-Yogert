import { useCallback, useEffect, useRef, useState } from "react";
import { useShowLegacyFields } from "../devMode";
import {
  legacyProductOptionGroupAssignments,
  maxOptionGroupsPerProduct,
  normalizeProductOptionGroupAssignments,
} from "../optionCatalogue";
import type {
  OptionGroup,
  Product,
  ProductOptionGroupAssignment,
} from "../types";

interface Props {
  product: Product;
  optionGroups: OptionGroup[];
  showLegacyFields?: boolean;
  onChange(assignments: ProductOptionGroupAssignment[] | undefined): void;
  onValidationChange?(error: string): void;
}

function parseLimitText(raw: string): {
  value: number | null;
  clamped: number | null;
  error: string;
} {
  const trimmed = raw.trim();
  if (trimmed === "" || !Number.isFinite(Number(trimmed)))
    return { value: null, clamped: null, error: "ต้องเป็นจำนวนเต็ม 0–10" };
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed))
    return { value: null, clamped: null, error: "ต้องเป็นจำนวนเต็ม 0–10" };
  const clamped = Math.min(10, Math.max(0, parsed));
  if (parsed < 0 || parsed > 10)
    return { value: parsed, clamped, error: "ต้องเป็นจำนวนเต็ม 0–10" };
  return { value: parsed, clamped, error: "" };
}

function AssignmentLimitInputs({
  productId,
  group,
  assignment,
  onUpdate,
  onErrorChange,
}: {
  productId: string;
  group: OptionGroup;
  assignment: ProductOptionGroupAssignment;
  onUpdate(patch: Partial<ProductOptionGroupAssignment>): void;
  onErrorChange(groupId: string, error: string): void;
}) {
  const resolvedRequired = assignment.required ?? group.required;
  const resolvedMin =
    assignment.minSelections ?? (resolvedRequired ? group.minSelections : 0);
  const resolvedMax = assignment.maxSelections ?? group.maxSelections;
  const [minRaw, setMinRaw] = useState(String(resolvedMin));
  const [maxRaw, setMaxRaw] = useState(String(resolvedMax));
  const identityRef = useRef(`${productId}:${group.id}`);

  const minParse = parseLimitText(minRaw);
  const maxParse = parseLimitText(maxRaw);

  useEffect(() => {
    const nextIdentity = `${productId}:${group.id}`;
    if (identityRef.current !== nextIdentity) {
      identityRef.current = nextIdentity;
      setMinRaw(String(resolvedMin));
      setMaxRaw(String(resolvedMax));
      return;
    }
    if (!parseLimitText(minRaw).error) setMinRaw(String(resolvedMin));
    if (!parseLimitText(maxRaw).error) setMaxRaw(String(resolvedMax));
  }, [minRaw, maxRaw, resolvedMin, resolvedMax, productId, group.id]);

  const rangeError =
    !minParse.error &&
    !maxParse.error &&
    minParse.value !== null &&
    maxParse.value !== null &&
    minParse.value > maxParse.value
      ? "จำนวนเลือกขั้นต่ำต้องไม่มากกว่าจำนวนเลือกสูงสุด"
      : "";

  const inputError = minParse.error
    ? `จำนวนเลือกขั้นต่ำ${minParse.error}`
    : maxParse.error
      ? `จำนวนเลือกสูงสุด${maxParse.error}`
      : rangeError;

  useEffect(() => {
    onErrorChange(group.id, inputError);
  }, [group.id, inputError, onErrorChange]);

  useEffect(() => {
    return () => {
      onErrorChange(group.id, "");
    };
  }, [group.id, onErrorChange]);

  return (
    <div className="assignment-limits">
      <label>
        จำเป็นต้องเลือก
        <input
          checked={resolvedRequired}
          type="checkbox"
          onChange={(event) =>
            onUpdate({
              required: event.target.checked,
              ...(!event.target.checked &&
              assignment.minSelections !== undefined &&
              assignment.minSelections > 0
                ? { minSelections: undefined }
                : {}),
            })
          }
        />
      </label>
      <label>
        จำนวนเลือกขั้นต่ำ
        <input
          min="0"
          max="10"
          type="number"
          value={minRaw}
          onChange={(event) => {
            const next = event.target.value;
            setMinRaw(next);
            const parsed = parseLimitText(next);
            if (parsed.clamped !== null)
              onUpdate({ minSelections: parsed.clamped });
          }}
        />
        {minParse.error && (
          <small className="validation" role="alert">
            จำนวนเลือกขั้นต่ำ{minParse.error}
          </small>
        )}
      </label>
      <label>
        จำนวนเลือกสูงสุด
        <input
          min="0"
          max="10"
          type="number"
          value={maxRaw}
          onChange={(event) => {
            const next = event.target.value;
            setMaxRaw(next);
            const parsed = parseLimitText(next);
            if (parsed.clamped !== null)
              onUpdate({ maxSelections: parsed.clamped });
          }}
        />
        {maxParse.error && (
          <small className="validation" role="alert">
            จำนวนเลือกสูงสุด{maxParse.error}
          </small>
        )}
      </label>
      {rangeError && (
        <small className="validation wide" role="alert">
          {rangeError}
        </small>
      )}
    </div>
  );
}

export default function ProductOptionAssignmentsField({
  product,
  optionGroups,
  showLegacyFields: showLegacyFieldsProp,
  onChange,
  onValidationChange,
}: Props) {
  const sessionLegacyFields = useShowLegacyFields();
  const showLegacyFields = showLegacyFieldsProp ?? sessionLegacyFields;
  const [groupErrors, setGroupErrors] = useState<Record<string, string>>({});
  const onValidationChangeRef = useRef(onValidationChange);
  onValidationChangeRef.current = onValidationChange;

  const handleGroupError = useCallback((groupId: string, message: string) => {
    setGroupErrors((prev) => {
      if (!message && !(groupId in prev)) return prev;
      if (prev[groupId] === message) return prev;
      const next = { ...prev };
      if (message) next[groupId] = message;
      else delete next[groupId];
      return next;
    });
  }, []);

  const hasAssignments = product.optionGroupAssignments !== undefined;
  let assignments: ProductOptionGroupAssignment[] = [];
  let assignmentError = "";
  if (hasAssignments) {
    try {
      assignments = normalizeProductOptionGroupAssignments(
        product.optionGroupAssignments!,
      );
    } catch {
      assignments = [];
      assignmentError =
        "ข้อมูลการผูกกลุ่มตัวเลือกไม่ถูกต้อง กรุณาตรวจสอบเงื่อนไขแล้วบันทึกใหม่";
    }
  }

  const activeError = !hasAssignments
    ? ""
    : assignmentError ||
      assignments
        .map((entry) => groupErrors[entry.groupId] ?? "")
        .find(Boolean) ||
      "";

  useEffect(() => {
    setGroupErrors({});
  }, [product.id, hasAssignments]);

  useEffect(() => {
    onValidationChangeRef.current?.(activeError);
  }, [activeError]);

  useEffect(() => {
    return () => {
      onValidationChangeRef.current?.("");
    };
  }, []);

  const legacyModeLabel =
    product.optionMode === "toppings"
      ? "ท็อปปิ้ง"
      : product.optionMode === "granola"
        ? "รสกราโนล่า"
        : "ไม่มีตัวเลือก";

  if (!hasAssignments)
    return (
      <fieldset className="wide assignment-fieldset">
        <legend>กลุ่มตัวเลือกที่ผูกกับสินค้า</legend>
        <p className="hint">
          สินค้าเดิมนี้ยังใช้รูปแบบ {legacyModeLabel} แบบเก่า
          หากต้องการใช้กลุ่มตัวเลือกที่สร้างในแค็ตตาล็อก
          ให้เปลี่ยนมาใช้การผูกกลุ่มด้านล่าง
        </p>
        <button
          className="secondary"
          type="button"
          onClick={() => onChange(legacyProductOptionGroupAssignments(product))}
        >
          เปลี่ยนมาใช้กลุ่มตัวเลือก
        </button>
      </fieldset>
    );

  const update = (
    groupId: string,
    patch: Partial<ProductOptionGroupAssignment>,
  ) =>
    onChange(
      assignments.map((assignment) => {
        if (assignment.groupId !== groupId) return assignment;
        const next: ProductOptionGroupAssignment = { ...assignment, ...patch };
        if ("choiceIds" in patch && patch.choiceIds === undefined)
          delete next.choiceIds;
        if ("required" in patch && patch.required === undefined)
          delete next.required;
        if ("minSelections" in patch && patch.minSelections === undefined)
          delete next.minSelections;
        if ("maxSelections" in patch && patch.maxSelections === undefined)
          delete next.maxSelections;
        return next;
      }),
    );

  const atGroupLimit = assignments.length >= maxOptionGroupsPerProduct;

  const visibleGroups = [...optionGroups]
    .filter((group) => {
      if (showLegacyFields || group.active) return true;
      return assignments.some((entry) => entry.groupId === group.id);
    })
    .sort(
      (left, right) =>
        left.displayOrder - right.displayOrder ||
        left.id.localeCompare(right.id),
    );

  return (
    <fieldset className="wide assignment-fieldset">
      <legend>กลุ่มตัวเลือกที่ผูกกับสินค้า</legend>
      <p className="hint">
        ติ๊กเลือกกลุ่มที่ต้องการให้ลูกค้าเลือกได้ในสินค้านี้
        การยกเลิกการผูกจะไม่เปลี่ยนกลุ่มหรือข้อมูลประวัติเดิม
      </p>
      {assignmentError && (
        <p className="validation" role="alert">
          {assignmentError}
        </p>
      )}
      <div className="assignment-list">
        {visibleGroups.map((group) => {
          const assignment = assignments.find(
            (entry) => entry.groupId === group.id,
          );
          const assigned = Boolean(assignment);
          const allChoices = assignment?.choiceIds === undefined;
          return (
            <article
              className={`assignment-card ${group.active ? "" : "disabled"}`}
              key={group.id}
            >
              <label className="inline-check">
                <input
                  checked={assigned}
                  disabled={
                    (!group.active && !assigned) || (!assigned && atGroupLimit)
                  }
                  type="checkbox"
                  onChange={(event) => {
                    if (
                      event.target.checked &&
                      assignments.length >= maxOptionGroupsPerProduct
                    )
                      return;
                    if (
                      !event.target.checked &&
                      !window.confirm(
                        `ยกเลิกการผูก ${group.displayName} ออกจากสินค้านี้หรือไม่? ข้อมูลประวัติเดิมจะไม่เปลี่ยนแปลง`,
                      )
                    )
                      return;
                    onChange(
                      event.target.checked
                        ? [...assignments, { groupId: group.id }]
                        : assignments.filter(
                            (entry) => entry.groupId !== group.id,
                          ),
                    );
                  }}
                />
                <strong>{group.displayName}</strong>
                {!group.active && <small>กลุ่มที่เก็บถาวร</small>}
              </label>
              {assignment && (
                <details className="assignment-advanced">
                  <summary>ปรับเงื่อนไขเฉพาะสินค้านี้</summary>
                  <AssignmentLimitInputs
                    productId={product.id}
                    group={group}
                    assignment={assignment}
                    onUpdate={(patch) => update(group.id, patch)}
                    onErrorChange={handleGroupError}
                  />
                  <label className="inline-check">
                    <input
                      checked={allChoices}
                      type="checkbox"
                      onChange={(event) =>
                        update(group.id, {
                          choiceIds: event.target.checked
                            ? undefined
                            : group.choices
                                .filter((choice) => choice.active)
                                .map((choice) => choice.id),
                        })
                      }
                    />
                    อนุญาตตัวเลือกที่เปิดใช้งานทั้งหมด
                  </label>
                  {!allChoices && (
                    <div className="check-grid">
                      {group.choices.map((choice) => {
                        const selected =
                          assignment.choiceIds?.includes(choice.id) ?? false;
                        return (
                          <label
                            className={choice.active ? "" : "disabled"}
                            key={choice.id}
                          >
                            <input
                              checked={selected}
                              disabled={!choice.active && !selected}
                              type="checkbox"
                              onChange={(event) =>
                                update(group.id, {
                                  choiceIds: event.target.checked
                                    ? [
                                        ...(assignment.choiceIds ?? []),
                                        choice.id,
                                      ]
                                    : (assignment.choiceIds ?? []).filter(
                                        (id) => id !== choice.id,
                                      ),
                                })
                              }
                            />
                            {choice.name}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </details>
              )}
            </article>
          );
        })}
      </div>
      {showLegacyFields && (
        <details className="legacy-product-settings">
          <summary>ตัวเลือกสำหรับสินค้าเดิม</summary>
          <p className="hint">
            ใช้เฉพาะเมื่อจำเป็นต้องกลับไปใช้รูปแบบตัวเลือกแบบเก่า
          </p>
          <button
            className="secondary"
            type="button"
            onClick={() => {
              if (
                window.confirm(
                  "กลับไปใช้ช่องตัวเลือกสินค้าแบบเดิมหรือไม่? การผูกกลุ่มตัวเลือกปัจจุบันจะถูกลบ",
                )
              )
                onChange(undefined);
            }}
          >
            กลับไปใช้รูปแบบเดิม
          </button>
        </details>
      )}
    </fieldset>
  );
}
