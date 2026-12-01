/** Default time a screen waits for its data before showing an error with retry. */
export const LOAD_TIMEOUT_MS = 20000;

export class TimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`${label} did not respond within ${Math.round(ms / 1000)} seconds.`);
    this.name = 'TimeoutError';
  }
}

/**
 * Resolves or rejects with `promise`, or rejects with a TimeoutError after `ms`.
 * The original request is not cancelled; its late result is simply ignored by the caller.
 */
export function withTimeout<T>(
  promise: PromiseLike<T>,
  ms: number = LOAD_TIMEOUT_MS,
  label = 'Request',
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(label, ms)), ms);

    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
