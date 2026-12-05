export async function mapWithConcurrency<T>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  let firstError: unknown = null;

  async function worker() {
    while (next < items.length && firstError === null) {
      const index = next++;
      try {
        await fn(items[index] as T, index);
      } catch (err) {
        firstError ??= err;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (firstError !== null) throw firstError;
}

export async function mapAfterFirst<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
  isFirst: (item: T) => boolean = () => true,
): Promise<void> {
  const first = items.findIndex(isFirst);
  if (first < 0) return mapWithConcurrency(items, limit, fn);
  await fn(items[first] as T);
  await mapWithConcurrency(
    items.filter((_, index) => index !== first),
    limit,
    fn,
  );
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
