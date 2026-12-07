import { afterEach, describe, expect, it, vi } from 'vitest';
import { consumeRuntimeLastError } from '@/lib/port';

/** A runtime whose `lastError` slot is consumed on read, like the real API. */
function fakeRuntime(initial?: string): { runtime: Record<string, unknown> } {
  let current = initial ? { message: initial } : undefined;
  const runtime: Record<string, unknown> = {};
  Object.defineProperty(runtime, 'lastError', {
    configurable: true,
    get() {
      const value = current;
      current = undefined;
      return value;
    },
  });
  return { runtime };
}

describe('consumeRuntimeLastError', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the message of the current event and clears the slot', () => {
    const { runtime } = fakeRuntime('The message channel is closed.');
    vi.stubGlobal('chrome', { runtime });

    expect(consumeRuntimeLastError()).toBe('The message channel is closed.');
    // Reading is what clears the slot; a second read must see an empty one,
    // otherwise Chrome would report the same event twice.
    expect(consumeRuntimeLastError()).toBeUndefined();
  });

  it('returns undefined for a successful event', () => {
    vi.stubGlobal('chrome', fakeRuntime().runtime);
    expect(consumeRuntimeLastError()).toBeUndefined();
  });

  it('is safe without an extension runtime', () => {
    expect(consumeRuntimeLastError()).toBeUndefined();
    vi.stubGlobal('chrome', undefined);
    expect(consumeRuntimeLastError()).toBeUndefined();
    vi.stubGlobal('chrome', {});
    expect(consumeRuntimeLastError()).toBeUndefined();
  });
});
