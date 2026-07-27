// یک پیاده‌سازی ساده‌ی in-memory از دستورات Redis که matchmaking.service بهشون
// نیاز داره (list ها برای صف CASUAL، sorted set برای صف RANKED، hash برای متادیتا).
// برخلاف یک mock ساده‌ی jest.fn، این کلاس رفتار واقعی این دستورات رو شبیه‌سازی
// می‌کنه تا تست‌ها بتونن سناریوهای واقعی (مثلاً "بعد از ۴ join، صف باید خالی بشه")
// رو بدون نیاز به یک Redis واقعی بررسی کنن.

class FakeRedis {
  constructor() {
    this.lists = new Map(); // key -> string[]
    this.sortedSets = new Map(); // key -> Map(member -> score)
    this.hashes = new Map(); // key -> Map(field -> value)
    this.strings = new Map(); // key -> string (room JSON blobs, lock tokens)
  }

  // ---- Lists ----
  async rpush(key, value) {
    const list = this.lists.get(key) || [];
    list.push(value);
    this.lists.set(key, list);
    return list.length;
  }

  async lpush(key, ...values) {
    const list = this.lists.get(key) || [];
    list.unshift(...values.reverse());
    this.lists.set(key, list);
    return list.length;
  }

  async lpop(key) {
    const list = this.lists.get(key) || [];
    if (list.length === 0) return null;
    const value = list.shift();
    this.lists.set(key, list);
    return value;
  }

  async llen(key) {
    return (this.lists.get(key) || []).length;
  }

  async lrange(key, start, stop) {
    const list = this.lists.get(key) || [];
    const end = stop === -1 ? list.length : stop + 1;
    return list.slice(start, end);
  }

  async lrem(key, count, value) {
    const list = this.lists.get(key) || [];
    const idx = list.indexOf(value);
    if (idx === -1) return 0;
    list.splice(idx, 1);
    this.lists.set(key, list);
    return 1;
  }

  async ltrim(key, start, stop) {
    const list = this.lists.get(key) || [];
    const end = stop === -1 ? list.length : stop + 1;
    this.lists.set(key, list.slice(start, end));
    return 'OK';
  }

  // TTL واقعاً شبیه‌سازی نمی‌شه (تست‌ها منقضی‌شدن رو بررسی نمی‌کنن) - فقط برای
  // این‌که فراخوانی expire در یک multi().exec() خطا نده وجود داره.
  async expire(_key, _seconds) {
    return 1;
  }

  // ---- Sorted Sets ----
  async zadd(key, score, member) {
    const set = this.sortedSets.get(key) || new Map();
    const isNew = !set.has(member);
    set.set(member, score);
    this.sortedSets.set(key, set);
    return isNew ? 1 : 0;
  }

  async zrem(key, member) {
    const set = this.sortedSets.get(key);
    if (!set || !set.has(member)) return 0;
    set.delete(member);
    return 1;
  }

  async zcard(key) {
    const set = this.sortedSets.get(key);
    return set ? set.size : 0;
  }

  async zrange(key, start, stop, withScoresFlag) {
    const set = this.sortedSets.get(key) || new Map();
    const sorted = [...set.entries()].sort((a, b) => a[1] - b[1]);
    const end = stop === -1 ? sorted.length : stop + 1;
    const slice = sorted.slice(start, end);
    if (withScoresFlag === 'WITHSCORES') {
      return slice.flatMap(([member, score]) => [member, String(score)]);
    }
    return slice.map(([member]) => member);
  }

  async zrank(key, member) {
    const set = this.sortedSets.get(key) || new Map();
    const sorted = [...set.entries()].sort((a, b) => a[1] - b[1]);
    const idx = sorted.findIndex(([m]) => m === member);
    return idx === -1 ? null : idx;
  }

  // ---- Strings (کلید-مقدار ساده - برای room JSON blob ها و قفل‌ها) ----
  async set(key, value, ...args) {
    // شبیه‌سازی امضای variadic ioredis: ('EX', seconds) | ('PX', ms) | 'NX' | 'XX'
    // TTL واقعاً اعمال نمی‌شه (تست‌ها منقضی‌شدن رو بررسی نمی‌کنن)، ولی NX/XX
    // چون برای قفل room حیاتیه، واقعاً شبیه‌سازی می‌شه.
    const hasNX = args.includes('NX');
    const hasXX = args.includes('XX');
    const exists = this.strings.has(key);
    if (hasNX && exists) return null;
    if (hasXX && !exists) return null;
    this.strings.set(key, value);
    return 'OK';
  }

  async get(key) {
    return this.strings.has(key) ? this.strings.get(key) : null;
  }

  async del(key) {
    const existed = this.strings.has(key);
    this.strings.delete(key);
    return existed ? 1 : 0;
  }

  // ---- Hashes ----
  async hset(key, field, value) {
    const hash = this.hashes.get(key) || new Map();
    hash.set(field, value);
    this.hashes.set(key, hash);
    return 1;
  }

  async hget(key, field) {
    const hash = this.hashes.get(key);
    return hash && hash.has(field) ? hash.get(field) : null;
  }

  async hmget(key, ...fields) {
    const hash = this.hashes.get(key) || new Map();
    return fields.map((f) => (hash.has(f) ? hash.get(f) : null));
  }

  async hdel(key, ...fields) {
    const hash = this.hashes.get(key);
    if (!hash) return 0;
    let count = 0;
    fields.forEach((f) => {
      if (hash.delete(f)) count += 1;
    });
    return count;
  }

  async hexists(key, field) {
    const hash = this.hashes.get(key);
    return hash && hash.has(field) ? 1 : 0;
  }

  // فقط اگه field از قبل وجود نداشته باشه ست می‌شه (مثل HSETNX واقعی ردیس) -
  // این تنها راهیه که check («تو صفی؟») و set («پس تو صف قرارش بده») تو یک
  // round-trip اتمیک انجام می‌شه؛ برخلاف hexists+hset که بینشون یک بازه‌ی
  // زمانی برای race وجود داره.
  async hsetnx(key, field, value) {
    const hash = this.hashes.get(key) || new Map();
    if (hash.has(field)) return 0;
    hash.set(field, value);
    this.hashes.set(key, hash);
    return 1;
  }

  // ---- Multi (pipeline) — اجرای متوالی و ساده (بدون واقعاً atomic بودن،
  // که برای منظور تست‌های ما کافیه چون تست‌ها تک‌رشته‌ای اجرا می‌شن) ----
  multi() {
    const queuedCalls = [];
    const self = this;
    const proxy = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'exec') {
            return async () => {
              const results = [];
              for (const [method, args] of queuedCalls) {
                results.push(await self[method](...args));
              }
              return results;
            };
          }
          return (...args) => {
            queuedCalls.push([prop, args]);
            return proxy;
          };
        },
      },
    );
    return proxy;
  }

  // ابزار کمکی فقط برای تست: پاک کردن کامل state بین تست‌ها
  __reset() {
    this.lists.clear();
    this.sortedSets.clear();
    this.hashes.clear();
    this.strings.clear();
  }
}

module.exports = FakeRedis;