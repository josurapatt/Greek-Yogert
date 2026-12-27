import { useCallback, useEffect, useRef, useState } from "react";

export interface ReorderDraftHandleProps {
  onPointerDown: (e: React.PointerEvent) => void;
  "aria-label": string;
}

export interface UseV4ReorderDraftResult {
  active: boolean;
  draftIds: string[];
  draggingId: string | null;
  overId: string | null;
  start: (ids: string[]) => void;
  cancel: () => void;
  moveBy: (index: number, delta: -1 | 1) => void;
  moveIdToId: (fromId: string, toId: string) => void;
  handleProps: (id: string, label: string) => ReorderDraftHandleProps;
}

export function reorderIdArray(
  ids: string[],
  fromIndex: number,
  toIndex: number,
): string[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= ids.length ||
    toIndex >= ids.length
  ) {
    return ids;
  }
  const next = [...ids];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * iPadOS Safari-reliable pointer-events drag-and-drop + 1-tap arrow reorder state.
 * Uses `elementFromPoint` on pointermove/pointerup so touch drags work smoothly
 * without relying on HTML5 Drag and Drop.
 */
export function useV4ReorderDraft(): UseV4ReorderDraftResult {
  const [active, setActive] = useState(false);
  const [draftIds, setDraftIds] = useState<string[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const draggingIdRef = useRef<string | null>(null);
  const overIdRef = useRef<string | null>(null);

  const start = useCallback((ids: string[]) => {
    setDraftIds([...ids]);
    setDraggingId(null);
    setOverId(null);
    draggingIdRef.current = null;
    overIdRef.current = null;
    setActive(true);
  }, []);

  const cancel = useCallback(() => {
    setActive(false);
    setDraftIds([]);
    setDraggingId(null);
    setOverId(null);
    draggingIdRef.current = null;
    overIdRef.current = null;
  }, []);

  const moveBy = useCallback((index: number, delta: -1 | 1) => {
    setDraftIds((prev) => reorderIdArray(prev, index, index + delta));
  }, []);

  const moveIdToId = useCallback((fromId: string, toId: string) => {
    if (fromId === toId) return;
    setDraftIds((prev) => {
      const fromIdx = prev.indexOf(fromId);
      const toIdx = prev.indexOf(toId);
      return reorderIdArray(prev, fromIdx, toIdx);
    });
  }, []);

  useEffect(() => {
    if (!draggingId) return;

    const findReorderIdAt = (x: number, y: number): string | null => {
      const el = document.elementFromPoint(x, y);
      const card = el?.closest("[data-reorder-id]") as HTMLElement | null;
      return card?.dataset.reorderId ?? null;
    };

    const onMove = (e: PointerEvent) => {
      const hit = findReorderIdAt(e.clientX, e.clientY);
      if (hit && hit !== overIdRef.current) {
        overIdRef.current = hit;
        setOverId(hit);
      }
    };

    const finishDrag = (e: PointerEvent) => {
      const from = draggingIdRef.current;
      const hit = findReorderIdAt(e.clientX, e.clientY) ?? overIdRef.current;
      if (from && hit && from !== hit) {
        moveIdToId(from, hit);
      }
      draggingIdRef.current = null;
      overIdRef.current = null;
      setDraggingId(null);
      setOverId(null);
    };

    const cancelDrag = () => {
      draggingIdRef.current = null;
      overIdRef.current = null;
      setDraggingId(null);
      setOverId(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", cancelDrag);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", cancelDrag);
    };
  }, [draggingId, moveIdToId]);

  const handleProps = useCallback(
    (id: string, label: string): ReorderDraftHandleProps => ({
      "aria-label": `ลากเพื่อย้าย ${label}`,
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        e.preventDefault();
        e.stopPropagation();
        draggingIdRef.current = id;
        overIdRef.current = id;
        setDraggingId(id);
        setOverId(id);
      },
    }),
    [],
  );

  return {
    active,
    draftIds,
    draggingId,
    overId,
    start,
    cancel,
    moveBy,
    moveIdToId,
    handleProps,
  };
}
