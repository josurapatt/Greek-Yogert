export const AVAILABILITY_WRITE_TIMEOUT_MS = 15_000;
export const CATALOGUE_WRITE_TIMEOUT_MS = 30_000;
export const AVAILABILITY_TIMEOUT_MESSAGE =
  "การบันทึกใช้เวลานานกว่าปกติ ระบบอาจบันทึกข้อมูลแล้ว กรุณารอสักครู่หรือรีเฟรชเพื่อตรวจสอบ";

export interface SerialQueueTaskContext {
  readonly timedOut: boolean;
  throwIfTimedOut(): void;
}

export interface SerialQueueEnqueueOptions {
  executionTimeoutMs?: number;
  timeoutMessage?: string;
}

export function createTimeoutError(
  message = AVAILABILITY_TIMEOUT_MESSAGE,
): Error & { code?: string } {
  const error = new Error(message) as Error & { code?: string };
  error.code = "deadline-exceeded";
  return error;
}

export interface SerialQueue {
  enqueue<T>(
    task: (context: SerialQueueTaskContext) => Promise<T>,
    options?: SerialQueueEnqueueOptions,
  ): Promise<T>;
}

/**
 * Runs async tasks strictly sequentially so overlapping catalogue writes
 * always read the latest control version instead of colliding.
 *
 * Optional execution timeouts start only when the task begins executing, so
 * time spent waiting behind earlier tasks never consumes the task's budget.
 */
export function createSerialQueue(): SerialQueue {
  let tail: Promise<unknown> | null = null;
  return {
    enqueue<T>(
      task: (context: SerialQueueTaskContext) => Promise<T>,
      options?: SerialQueueEnqueueOptions,
    ): Promise<T> {
      const { executionTimeoutMs, timeoutMessage } = options ?? {};
      let isTimedOut = false;
      const context: SerialQueueTaskContext = {
        get timedOut() {
          return isTimedOut;
        },
        throwIfTimedOut() {
          if (isTimedOut) throw createTimeoutError(timeoutMessage);
        },
      };
      const start = () =>
        new Promise<T>((resolve, reject) => {
          let settled = false;
          let timer: ReturnType<typeof setTimeout> | undefined;
          const settle = (complete: () => void) => {
            if (settled) return;
            settled = true;
            if (timer !== undefined) clearTimeout(timer);
            complete();
          };
          if (executionTimeoutMs !== undefined) {
            timer = setTimeout(() => {
              isTimedOut = true;
              settle(() => reject(createTimeoutError(timeoutMessage)));
            }, executionTimeoutMs);
          }
          let run: Promise<T>;
          try {
            run = Promise.resolve(task(context));
          } catch (cause) {
            settle(() => reject(cause));
            return;
          }
          run.then(
            (value) => settle(() => resolve(value)),
            (cause) => settle(() => reject(cause)),
          );
          run.catch(() => undefined);
        });
      const next = tail === null ? start() : tail.then(start);
      const currentTail = next.then(
        () => undefined,
        () => undefined,
      );
      tail = currentTail;
      void currentTail.then(() => {
        if (tail === currentTail) tail = null;
      });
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
      reject(createTimeoutError(message));
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}
