/**
 * A fixed-window count per key (the client IP for POST /client-errors): at most `limit` in each `windowMs`. In
 * memory, per web process; reports are best effort, so a full table refuses new keys rather than grow.
 */
export class PerKeyLimit {
  private readonly hits = new Map<string, { count: number; since: number }>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;

  constructor(limit: number, windowMs: number, maxKeys = 10_000) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
  }

  allow(key: string, now: number = Date.now()): boolean {
    const hit = this.hits.get(key);
    if (hit && now - hit.since < this.windowMs) {
      if (hit.count >= this.limit) return false;
      hit.count += 1;
      return true;
    }
    if (!hit && this.hits.size >= this.maxKeys) {
      for (const [k, h] of this.hits) if (now - h.since >= this.windowMs) this.hits.delete(k);
      if (this.hits.size >= this.maxKeys) return false;
    }
    this.hits.set(key, { count: 1, since: now });
    return true;
  }
}
