import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearHostPortsForTab,
  getHostPort,
  onHostPortClosed,
  registerHostPort,
} from '@/lib/background/host-ports';

const BFCACHE_CLOSE_MESSAGE =
  'The page keeping the extension port is moved into back/forward cache, so the message channel is closed.';

interface FakePort {
  posted: unknown[];
  onDisconnect: { addListener: (listener: () => void) => void };
  postMessage(message: unknown): void;
  /** Dispatch the disconnect listeners with Chrome's `lastError` slot filled. */
  emitDisconnect(reason?: string): void;
}

function createPort(): FakePort {
  const listeners: Array<() => void> = [];
  return {
    posted: [],
    onDisconnect: {
      addListener: (listener) => {
        listeners.push(listener);
      },
    },
    postMessage(message) {
      this.posted.push(message);
    },
    emitDisconnect(reason) {
      dispatchEventWithLastError(reason, () => {
        for (const listener of [...listeners]) listener();
      });
    },
  };
}

/** Chrome's per-event `lastError` slot, faked so tests can prove it is read. */
let lastError: { message: string } | undefined;
let uncheckedLastErrors: string[] = [];

function dispatchEventWithLastError(message: string | undefined, run: () => void): void {
  lastError = message ? { message } : undefined;
  try {
    run();
  } finally {
    if (lastError) {
      uncheckedLastErrors.push(lastError.message);
      lastError = undefined;
    }
  }
}

const closedFrames: Array<{ tabId: number; frameId: number }> = [];

beforeEach(() => {
  lastError = undefined;
  uncheckedLastErrors = [];
  closedFrames.length = 0;
  (globalThis as Record<string, unknown>).chrome = {
    runtime: {
      get lastError() {
        const current = lastError;
        lastError = undefined;
        return current;
      },
    },
  };
});

afterEach(() => {
  delete (globalThis as Record<string, unknown>).chrome;
});

// The listener set is module state; one listener for the whole file keeps the
// expectations about *when* a frame closes independent from test ordering.
onHostPortClosed((tabId, frameId) => {
  closedFrames.push({ tabId, frameId });
});

function register(tabId: number, frameId = 0): FakePort {
  const port = createPort();
  registerHostPort(port as unknown as chrome.runtime.Port, {
    tab: { id: tabId } as chrome.tabs.Tab,
    frameId,
  });
  return port;
}

describe('registerHostPort disconnect handling', () => {
  it('consumes the bfcache reason and forgets the frame', () => {
    const port = register(101);

    port.emitDisconnect(BFCACHE_CLOSE_MESSAGE);

    // The slot is read, so Chrome will not report an unchecked error for an
    // event that was handled on purpose.
    expect(uncheckedLastErrors).toEqual([]);
    expect(getHostPort(101, 0)).toBeUndefined();
    expect(closedFrames).toContainEqual({ tabId: 101, frameId: 0 });
    clearHostPortsForTab(101);
  });

  it('leaves a replacement port alone when the old one disconnects late', () => {
    const stale = register(102);
    const fresh = register(102);

    // A restore reconnected before the browser's teardown of the old port
    // arrived. The late event must not drop the live record.
    stale.emitDisconnect(BFCACHE_CLOSE_MESSAGE);

    expect(uncheckedLastErrors).toEqual([]);
    expect(getHostPort(102, 0)?.port).toBe(fresh as unknown as chrome.runtime.Port);
    expect(closedFrames).not.toContainEqual({ tabId: 102, frameId: 0 });

    fresh.emitDisconnect();
    expect(getHostPort(102, 0)).toBeUndefined();
    expect(closedFrames).toContainEqual({ tabId: 102, frameId: 0 });
    expect(uncheckedLastErrors).toEqual([]);
    clearHostPortsForTab(102);
  });
});
