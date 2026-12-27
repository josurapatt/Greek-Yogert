import { beforeEach, describe, expect, it, vi } from "vitest";

const initialization = vi.hoisted(() => ({
  sequence: [] as string[],
  initializeApp: vi.fn(() => {
    initialization.sequence.push("firebase-app");
    return { name: "firebase-app" };
  }),
  getApps: vi.fn(() => []),
  getApp: vi.fn(() => ({ name: "existing-app" })),
  appCheck: vi.fn(() => initialization.sequence.push("app-check")),
  getAuth: vi.fn(() => {
    initialization.sequence.push("auth");
    return { name: "auth" };
  }),
  initializeFirestore: vi.fn(() => {
    initialization.sequence.push("firestore");
    return { name: "firestore" };
  }),
  getFirestore: vi.fn(() => {
    initialization.sequence.push("firestore-fallback");
    return { name: "firestore-fallback" };
  }),
  setPersistence: vi.fn(() => Promise.resolve()),
}));

vi.mock("firebase/app", () => ({
  initializeApp: initialization.initializeApp,
  getApps: initialization.getApps,
  getApp: initialization.getApp,
}));
vi.mock("firebase/auth", () => ({
  getAuth: initialization.getAuth,
  setPersistence: initialization.setPersistence,
  browserLocalPersistence: { name: "browser-local" },
}));
vi.mock("firebase/firestore", () => ({
  initializeFirestore: initialization.initializeFirestore,
  getFirestore: initialization.getFirestore,
}));
vi.mock("@app-check-bootstrap", () => ({
  initializeAppCheckBeforeFirebaseServices: initialization.appCheck,
}));

const firebaseVariables = {
  VITE_FIREBASE_API_KEY: "api-key",
  VITE_FIREBASE_AUTH_DOMAIN: "uat.example",
  VITE_FIREBASE_PROJECT_ID: "greek-yogert-customer-uat-2026",
  VITE_FIREBASE_STORAGE_BUCKET: "uat-bucket",
  VITE_FIREBASE_MESSAGING_SENDER_ID: "123",
  VITE_FIREBASE_APP_ID: "app-id",
};

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  initialization.sequence.length = 0;
  initialization.getApps.mockReturnValue([]);
  initialization.initializeFirestore.mockImplementation(() => {
    initialization.sequence.push("firestore");
    return { name: "firestore" };
  });
  Object.entries(firebaseVariables).forEach(([key, value]) =>
    vi.stubEnv(key, value),
  );
});

describe("Firebase initialization ordering", () => {
  it("initializes App Check before Auth and Firestore and only once across concurrent imports", async () => {
    await Promise.all([import("./firebase"), import("./firebase")]);

    expect(initialization.initializeApp).toHaveBeenCalledTimes(1);
    expect(initialization.appCheck).toHaveBeenCalledTimes(1);
    expect(initialization.getAuth).toHaveBeenCalledTimes(1);
    expect(initialization.initializeFirestore).toHaveBeenCalledTimes(1);
    expect(initialization.initializeFirestore).toHaveBeenCalledWith(
      expect.anything(),
      { experimentalAutoDetectLongPolling: true },
    );
    expect(initialization.getFirestore).not.toHaveBeenCalled();
    expect(initialization.sequence).toEqual([
      "firebase-app",
      "app-check",
      "auth",
      "firestore",
    ]);
    expect(initialization.setPersistence).toHaveBeenCalledTimes(1);
  });

  it("reuses an existing Firebase app without creating a second instance", async () => {
    initialization.getApps.mockReturnValue([{ name: "existing-app" }] as never);
    await import("./firebase");

    expect(initialization.initializeApp).not.toHaveBeenCalled();
    expect(initialization.getApp).toHaveBeenCalledTimes(1);
    expect(initialization.sequence).toEqual(["app-check", "auth", "firestore"]);
  });

  it("falls back safely to getFirestore when initializeFirestore throws", async () => {
    initialization.initializeFirestore.mockImplementation(() => {
      throw new Error("Firestore has already been initialized");
    });
    const mod = await import("./firebase");

    expect(initialization.initializeFirestore).toHaveBeenCalledTimes(1);
    expect(initialization.getFirestore).toHaveBeenCalledTimes(1);
    expect(mod.db).toEqual({ name: "firestore-fallback" });
  });

  it("forces long polling on iPadOS Safari (both classic iPad UA and iPadOS 13+ desktop UA)", async () => {
    const originalUa = navigator.userAgent;
    const originalTouch = navigator.maxTouchPoints;
    try {
      Object.defineProperty(navigator, "userAgent", {
        value: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
        configurable: true,
      });
      await import("./firebase");
      expect(initialization.initializeFirestore).toHaveBeenLastCalledWith(
        expect.anything(),
        { experimentalForceLongPolling: true },
      );

      vi.resetModules();
      vi.clearAllMocks();
      Object.defineProperty(navigator, "userAgent", {
        value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
        configurable: true,
      });
      Object.defineProperty(navigator, "maxTouchPoints", {
        value: 5,
        configurable: true,
      });
      await import("./firebase");
      expect(initialization.initializeFirestore).toHaveBeenLastCalledWith(
        expect.anything(),
        { experimentalForceLongPolling: true },
      );
    } finally {
      Object.defineProperty(navigator, "userAgent", {
        value: originalUa,
        configurable: true,
      });
      Object.defineProperty(navigator, "maxTouchPoints", {
        value: originalTouch,
        configurable: true,
      });
    }
  });
});
