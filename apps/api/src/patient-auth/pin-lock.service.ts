import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';

function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

@Injectable()
export class PinLockService {
  constructor(private readonly redis: RedisService) {}

  private get maxAttempts() { return positiveInt(process.env.PIN_MAX_ATTEMPTS, 5); }
  private get lockSeconds() { return positiveInt(process.env.PIN_LOCK_MINUTES, 15) * 60; }

  async lockedUntil(hnHash: string): Promise<Date | null> {
    const ms = await this.redis.client.pttl(`pinlock:${hnHash}`);
    return ms < 0 ? null : new Date(Date.now() + ms);
  }

  async recordFailure(hnHash: string): Promise<{ locked: boolean; remaining: number }> {
    const failKey = `pinfail:${hnHash}`;
    const max = this.maxAttempts;
    const count = await this.redis.client.incr(failKey);
    if (count === 1) await this.redis.client.expire(failKey, this.lockSeconds);
    if (count >= max) {
      await this.redis.client.set(`pinlock:${hnHash}`, '1', 'EX', this.lockSeconds);
      await this.redis.client.del(failKey);
      return { locked: true, remaining: 0 };
    }
    return { locked: false, remaining: max - count };
  }

  async clear(hnHash: string): Promise<void> {
    await this.redis.client.del(`pinfail:${hnHash}`, `pinlock:${hnHash}`);
  }
}
