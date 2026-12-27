export const AVAILABILITY_WRITE_TIMEOUT_MS = 15_000;
export const CATALOGUE_WRITE_TIMEOUT_MS = 30_000;
export const AVAILABILITY_TIMEOUT_MESSAGE =
  "การบันทึกใช้เวลานานกว่าปกติ ระบบอาจบันทึกข้อมูลแล้ว กรุณารอสักครู่หรือรีเฟรชเพื่อตรวจสอบ";

export interface SerialQueue {
  enqueue<T>(task: () => Promise<T>): Promise<T>;
}

/**
 * Runs async tasks strictly sequentially so overlapping catalogue writes
 * always read the latest control version instead of colliding.
 */
export function createSerialQueue(): SerialQueue {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    enqueue<T>(task: () => Promise<T>): Promise<T> {
      const next = tail.then(task);
      tail = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    },
  };
}

/**
 * Rejects with a deadline-exceeded error if a promise hangs past `timeoutMs`.
 */
export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message = AVAILABILITY_TIMEOUT_MESSAGE,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error(message) as Error & { code?: string };
      error.code = "deadline-exceeded";
      reject(error);
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}
