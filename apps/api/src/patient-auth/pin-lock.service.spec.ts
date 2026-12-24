import { PinLockService } from './pin-lock.service';
import { RedisService } from '../redis/redis.service';

function makeFake() {
  const store = new Map<string, { value: number; expiresAt: number | null }>();
  const live = (key: string) => {
    const e = store.get(key);
    if (e && e.expiresAt !== null && e.expiresAt <= Date.now()) {
      store.delete(key);
      return undefined;
    }
    return e;
  };
  return {
    incr: jest.fn(async (key: string) => {
      const e = live(key);
      const value = (e?.value ?? 0) + 1;
      store.set(key, { value, expiresAt: e?.expiresAt ?? null });
      return value;
    }),
    expire: jest.fn(async (key: string, seconds: number) => {
      const e = live(key);
      if (!e) return 0;
      e.expiresAt = Date.now() + seconds * 1000;
      return 1;
    }),
    set: jest.fn(async (key: string, _v: string, _ex: string, seconds: number) => {
      store.set(key, { value: 1, expiresAt: Date.now() + seconds * 1000 });
      return 'OK';
    }),
    del: jest.fn(async (...keys: string[]) => {
      let n = 0;
      for (const k of keys) if (store.delete(k)) n++;
      return n;
    }),
    pttl: jest.fn(async (key: string) => {
      const e = live(key);
      if (!e) return -2;
      if (e.expiresAt === null) return -1;
      return e.expiresAt - Date.now();
    }),
  };
}

describe('PinLockService', () => {
  let fake: ReturnType<typeof makeFake>;
  let svc: PinLockService;
  const saved = { max: process.env.PIN_MAX_ATTEMPTS, min: process.env.PIN_LOCK_MINUTES };

  beforeEach(() => {
    delete process.env.PIN_MAX_ATTEMPTS;
    delete process.env.PIN_LOCK_MINUTES;
    fake = makeFake();
    svc = new PinLockService({ client: fake } as unknown as RedisService);
  });

  afterEach(() => {
    for (const [k, v] of [['PIN_MAX_ATTEMPTS', saved.max], ['PIN_LOCK_MINUTES', saved.min]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('locks on the 5th failure and reports remaining', async () => {
    for (let i = 1; i <= 4; i++) expect(await svc.recordFailure('h')).toEqual({ locked: false, remaining: 5 - i });
    expect(await svc.recordFailure('h')).toEqual({ locked: true, remaining: 0 });
    expect(await svc.lockedUntil('h')).toBeInstanceOf(Date);
    expect(fake.set).toHaveBeenCalledWith('pinlock:h', '1', 'EX', 900);
  });

  it('lockedUntil is null when not locked', async () => {
    expect(await svc.lockedUntil('none')).toBeNull();
  });

  it('first failure sets a 15 minute window, only once', async () => {
    await svc.recordFailure('h2');
    expect(fake.expire).toHaveBeenCalledWith('pinfail:h2', 900);
    await svc.recordFailure('h2');
    expect(fake.expire).toHaveBeenCalledTimes(1);
  });

  it('clear removes counter and lock', async () => {
    for (let i = 0; i < 5; i++) await svc.recordFailure('h');
    await svc.clear('h');
    expect(await svc.lockedUntil('h')).toBeNull();
    expect(await svc.recordFailure('h')).toEqual({ locked: false, remaining: 4 });
  });

  it('respects PIN_MAX_ATTEMPTS and PIN_LOCK_MINUTES env', async () => {
    process.env.PIN_MAX_ATTEMPTS = '3';
    process.env.PIN_LOCK_MINUTES = '1';
    await svc.recordFailure('h');
    expect(fake.expire).toHaveBeenCalledWith('pinfail:h', 60);
    await svc.recordFailure('h');
    expect(await svc.recordFailure('h')).toEqual({ locked: true, remaining: 0 });
  });

  it('falls back to defaults for invalid env values', async () => {
    process.env.PIN_MAX_ATTEMPTS = 'abc';
    process.env.PIN_LOCK_MINUTES = '0';
    expect(await svc.recordFailure('h')).toEqual({ locked: false, remaining: 4 });
    expect(fake.expire).toHaveBeenCalledWith('pinfail:h', 900);
  });

  it('propagates redis errors', async () => {
    fake.incr.mockRejectedValueOnce(new Error('redis down'));
    await expect(svc.recordFailure('h')).rejects.toThrow('redis down');
  });
});
