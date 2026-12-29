import type { CartItem } from "./types";
import { withCrossTabLock } from "./utils/crossTabLock";

export const customerSubmissionEnvelopeVersion = 1;
export const customerSubmissionCooldownMs = 5_000;

export interface CustomerSubmissionEnvelope {
  envelopeVersion: number;
  retryId: string;
  ownerUid: string;
  items: CartItem[];
  input: { customerName?: string; customerNote?: string };
  fingerprint: string;
  preparedAt: string;
  state: "prepared" | "uncertain" | "submitted";
}

export interface CustomerActiveRequestPointer {
  pointerVersion: 1;
  ownerUid: string;
  requestId: string;
}

export type CustomerProfileActiveRequestState =
  | { status: "none" }
  | { status: "active"; pointer: CustomerActiveRequestPointer }
  | { status: "blocked"; requestId: string | null };

const envelopeKey = (uid: string) => `greek-more-customer-submit-v2:${uid}`;
const cooldownKey = (uid: string) =>
  `greek-more-customer-submit-cooldown-v2:${uid}`;
const lockKey = "greek-more-customer-submit-lock-profile-v1";
const activeRequestKey = (uid: string) =>
  `greek-more-customer-active-request-v2:${uid}`;
const profileActiveRequestKey = "greek-more-customer-active-request-profile-v1";
export const customerSubmissionStorageEvent =
  "greek-more-customer-submission-storage";

function notifyCustomerSubmissionStorage() {
  window.dispatchEvent(new Event(customerSubmissionStorageEvent));
}

function submissionFingerprint(
  items: CartItem[],
  input: { customerName?: string; customerNote?: string },
) {
  return JSON.stringify({ items, input });
}

export function loadCustomerSubmissionEnvelope(
  uid: string,
): CustomerSubmissionEnvelope | null {
  try {
    const value = JSON.parse(
      localStorage.getItem(envelopeKey(uid)) ?? "null",
    ) as CustomerSubmissionEnvelope | null;
    return value?.envelopeVersion === customerSubmissionEnvelopeVersion &&
      value.ownerUid === uid &&
      typeof value.retryId === "string" &&
      Array.isArray(value.items)
      ? value
      : null;
  } catch {
    return null;
  }
}

export function prepareCustomerSubmissionEnvelope(
  uid: string,
  items: CartItem[],
  input: { customerName?: string; customerNote?: string },
): CustomerSubmissionEnvelope {
  const fingerprint = submissionFingerprint(items, input);
  const existing = loadCustomerSubmissionEnvelope(uid);
  if (existing) return existing;
  const envelope: CustomerSubmissionEnvelope = {
    envelopeVersion: customerSubmissionEnvelopeVersion,
    retryId: crypto.randomUUID(),
    ownerUid: uid,
    items,
    input,
    fingerprint,
    preparedAt: new Date().toISOString(),
    state: "prepared",
  };
  localStorage.setItem(envelopeKey(uid), JSON.stringify(envelope));
  notifyCustomerSubmissionStorage();
  return envelope;
}

export function clearPreparedCustomerSubmissionEnvelope(
  uid: string,
  retryId?: string,
): boolean {
  const current = loadCustomerSubmissionEnvelope(uid);
  if (!current || current.state !== "prepared") return false;
  if (retryId && current.retryId !== retryId) return false;
  localStorage.removeItem(envelopeKey(uid));
  notifyCustomerSubmissionStorage();
  return true;
}

export function markCustomerSubmissionUncertain(
  envelope: CustomerSubmissionEnvelope,
) {
  const next = { ...envelope, state: "uncertain" as const };
  localStorage.setItem(envelopeKey(envelope.ownerUid), JSON.stringify(next));
  notifyCustomerSubmissionStorage();
  return next;
}

export function markCustomerSubmissionSubmitted(
  envelope: CustomerSubmissionEnvelope,
) {
  const next = { ...envelope, state: "submitted" as const };
  localStorage.setItem(envelopeKey(envelope.ownerUid), JSON.stringify(next));
  rememberCustomerActiveRequest(envelope.ownerUid, envelope.retryId);
  return next;
}

export function rememberCustomerActiveRequest(uid: string, requestId: string) {
  const pointer: CustomerActiveRequestPointer = {
    pointerVersion: 1,
    ownerUid: uid,
    requestId,
  };
  const serialized = JSON.stringify(pointer);
  const currentProfileValue = localStorage.getItem(profileActiveRequestKey);
  if (
    currentProfileValue === serialized &&
    localStorage.getItem(activeRequestKey(uid)) === serialized
  )
    return true;
  if (currentProfileValue !== null) {
    try {
      const current = JSON.parse(
        currentProfileValue,
      ) as CustomerActiveRequestPointer;
      if (
        current.pointerVersion !== 1 ||
        current.ownerUid !== uid ||
        current.requestId !== requestId
      )
        return false;
    } catch {
      return false;
    }
  }
  localStorage.setItem(profileActiveRequestKey, serialized);
  localStorage.setItem(activeRequestKey(uid), serialized);
  notifyCustomerSubmissionStorage();
  return true;
}

function parseActiveRequestPointer(value: string | null) {
  if (value === null) return null;
  try {
    const pointer = JSON.parse(value) as CustomerActiveRequestPointer;
    return pointer?.pointerVersion === 1 &&
      typeof pointer.ownerUid === "string" &&
      pointer.ownerUid.length > 0 &&
      typeof pointer.requestId === "string" &&
      pointer.requestId.length > 0
      ? pointer
      : false;
  } catch {
    return false;
  }
}

export function loadCustomerProfileActiveRequest(
  uid: string,
): CustomerProfileActiveRequestState {
  const envelope = loadCustomerSubmissionEnvelope(uid);
  if (envelope?.state === "submitted") {
    rememberCustomerActiveRequest(uid, envelope.retryId);
  }

  let pointer = parseActiveRequestPointer(
    localStorage.getItem(profileActiveRequestKey),
  );
  if (pointer === false) return { status: "blocked", requestId: null };
  if (pointer === null) {
    pointer = parseActiveRequestPointer(
      localStorage.getItem(activeRequestKey(uid)),
    );
    if (pointer === false) return { status: "blocked", requestId: null };
    if (pointer) {
      if (!rememberCustomerActiveRequest(pointer.ownerUid, pointer.requestId))
        return { status: "blocked", requestId: pointer.requestId };
    }
  }
  if (!pointer) return { status: "none" };
  if (pointer.ownerUid !== uid)
    return { status: "blocked", requestId: pointer.requestId };
  return { status: "active", pointer };
}

export function loadCustomerActiveRequestId(uid: string): string | null {
  const state = loadCustomerProfileActiveRequest(uid);
  return state.status === "active" ? state.pointer.requestId : null;
}

export function assertCustomerProfileSubmissionAvailable(uid: string) {
  const state = loadCustomerProfileActiveRequest(uid);
  if (state.status === "blocked")
    throw new Error(
      "พบคำขอที่กำลังรออยู่ในเบราว์เซอร์นี้ ระบบจะไม่สร้างคำขอใหม่ กรุณาติดต่อพนักงาน",
    );
  if (state.status === "active")
    throw new Error("มีคำขอที่รอร้านยืนยันอยู่ กรุณากลับไปดูสถานะคำขอเดิม");
  return state;
}

export function clearCustomerSubmissionEnvelope(
  uid: string,
  requestId?: string,
) {
  localStorage.removeItem(envelopeKey(uid));
  localStorage.removeItem(activeRequestKey(uid));
  const profilePointer = parseActiveRequestPointer(
    localStorage.getItem(profileActiveRequestKey),
  );
  if (
    profilePointer &&
    profilePointer.ownerUid === uid &&
    (!requestId || profilePointer.requestId === requestId)
  )
    localStorage.removeItem(profileActiveRequestKey);
  notifyCustomerSubmissionStorage();
}

export function assertCustomerSubmissionCooldown(
  uid: string,
  now = Date.now(),
) {
  const last = Number(localStorage.getItem(cooldownKey(uid)) ?? 0);
  if (Number.isFinite(last) && now - last < customerSubmissionCooldownMs)
    throw new Error("กรุณารอ 5 วินาทีก่อนส่งคำขอใหม่");
}

export function recordCustomerSubmissionAccepted(
  uid: string,
  now = Date.now(),
) {
  localStorage.setItem(cooldownKey(uid), String(now));
}

export async function withCustomerSubmissionLock<T>(
  uid: string,
  task: () => Promise<T>,
): Promise<T> {
  void uid;
  return withCrossTabLock(
    {
      lockName: "greek-more-customer-submit:profile-v1",
      leaseKey: lockKey,
      timeoutMessage: "กำลังส่งคำขอนี้จากแท็บอื่น กรุณารอสักครู่",
    },
    task,
  );
}
