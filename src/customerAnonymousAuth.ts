import {
  onAuthStateChanged,
  signInAnonymously,
  type Auth,
  type User,
} from "firebase/auth";
import { withCrossTabLock } from "./utils/crossTabLock";

const authBootstrapLockName = "greek-more-customer-auth-bootstrap-v1";
const authBootstrapLeaseKey = "greek-more-customer-auth-bootstrap-lease-v1";
const authBootstrapMarkerKey = "greek-more-customer-auth-bootstrap-marker-v1";
const authBootstrapReloadKey = "greek-more-customer-auth-bootstrap-reloaded-v1";
const markerFreshnessMs = 30_000;
let initialization: Promise<User> | null = null;

function waitForCurrentUser(auth: Auth, timeoutMs: number) {
  return new Promise<User | null>((resolve) => {
    let settled = false;
    let unsubscribe: () => void = () => {};
    const finish = (user: User | null) => {
      if (settled || !user) return;
      settled = true;
      window.clearTimeout(timeout);
      unsubscribe();
      resolve(user);
    };
    const timeout = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      unsubscribe();
      resolve(auth.currentUser);
    }, timeoutMs);
    unsubscribe = onAuthStateChanged(auth, finish);
    finish(auth.currentUser);
  });
}

function hasFreshBootstrapMarker(now = Date.now()) {
  try {
    const value = JSON.parse(
      localStorage.getItem(authBootstrapMarkerKey) ?? "null",
    ) as { version?: number; completedAt?: number } | null;
    return (
      value?.version === 1 &&
      typeof value.completedAt === "number" &&
      now - value.completedAt < markerFreshnessMs
    );
  } catch {
    return true;
  }
}

function withAuthBootstrapLock<T>(task: () => Promise<T>): Promise<T> {
  return withCrossTabLock(
    {
      lockName: authBootstrapLockName,
      leaseKey: authBootstrapLeaseKey,
      timeoutMessage: "ไม่สามารถยืนยันตัวตนสำหรับส่งคำขอได้ กรุณาลองใหม่",
    },
    task,
  );
}

export function ensureCustomerAnonymousSession(auth: Auth): Promise<User> {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  if (initialization) return initialization;

  initialization = withAuthBootstrapLock(async () => {
    if (auth.currentUser) return auth.currentUser;
    if (hasFreshBootstrapMarker()) {
      if (sessionStorage.getItem(authBootstrapReloadKey) !== "true") {
        sessionStorage.setItem(authBootstrapReloadKey, "true");
        window.location.reload();
        return new Promise<User>(() => {});
      }
      const synchronizedUser = await waitForCurrentUser(auth, 4_000);
      if (synchronizedUser) return synchronizedUser;
      throw new Error(
        "ไม่สามารถยืนยันตัวตนเดิมในเบราว์เซอร์นี้ได้ ระบบจะไม่สร้างตัวตนหรือคำขอใหม่",
      );
    }

    const credential = await signInAnonymously(auth);
    localStorage.setItem(
      authBootstrapMarkerKey,
      JSON.stringify({ version: 1, completedAt: Date.now() }),
    );
    return credential.user;
  }).finally(() => {
    initialization = null;
  });
  return initialization;
}
