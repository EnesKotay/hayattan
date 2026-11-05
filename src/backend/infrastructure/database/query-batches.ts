export function getQueryConcurrency(databaseUrl: string | undefined, requested: string | undefined): number {
  try {
    const poolLimit = Number(new URL(databaseUrl ?? "").searchParams.get("connection_limit"));
    const preferred = requested === undefined ? 2 : Number(requested);
    if (!Number.isInteger(poolLimit) || poolLimit < 1 || !Number.isInteger(preferred) || preferred < 1) return 1;
    return Math.min(2, poolLimit, preferred);
  } catch {
    return 1;
  }
}

/** At most two independent reads, and never above an explicitly configured pool limit. */
export async function runInBatches<T extends readonly unknown[]>(
  tasks: { [K in keyof T]: () => Promise<T[K]> },
  batchSize = getQueryConcurrency(process.env.DATABASE_URL, process.env.DB_QUERY_CONCURRENCY),
): Promise<T> {
  if (!Number.isInteger(batchSize) || batchSize < 1) throw new Error("Invalid batch size");
  const results: unknown[] = [];
  const list = tasks as unknown as Array<() => Promise<unknown>>;
  for (let i = 0; i < list.length; i += batchSize) {
    results.push(...await Promise.all(list.slice(i, i + batchSize).map(task => task())));
  }
  return results as unknown as T;
}
