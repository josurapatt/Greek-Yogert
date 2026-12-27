export interface StaffToastPayload {
  id: string;
  message: string;
  undoLabel?: string;
  onUndo?: () => void | Promise<void>;
  durationMs: number;
}

type ToastListener = (toast: StaffToastPayload | null) => void;

const listeners = new Set<ToastListener>();
let currentToast: StaffToastPayload | null = null;
let timerId: number | null = null;

function emit(next: StaffToastPayload | null) {
  currentToast = next;
  listeners.forEach((listener) => listener(next));
}

export function dismissStaffToast() {
  if (timerId !== null && typeof window !== "undefined") {
    window.clearTimeout(timerId);
    timerId = null;
  }
  emit(null);
}

export function showStaffToast(input: {
  message: string;
  undoLabel?: string;
  onUndo?: () => void | Promise<void>;
  durationMs?: number;
}) {
  if (timerId !== null && typeof window !== "undefined") {
    window.clearTimeout(timerId);
    timerId = null;
  }
  const payload: StaffToastPayload = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    message: input.message,
    undoLabel: input.undoLabel ?? (input.onUndo ? "เลิกทำ" : undefined),
    onUndo: input.onUndo,
    durationMs: input.durationMs ?? 5000,
  };
  emit(payload);
  if (typeof window !== "undefined") {
    timerId = window.setTimeout(() => {
      if (currentToast?.id === payload.id) {
        timerId = null;
        emit(null);
      }
    }, payload.durationMs);
  }
}

export function subscribeStaffToast(listener: ToastListener): () => void {
  listeners.add(listener);
  listener(currentToast);
  return () => {
    listeners.delete(listener);
  };
}
