import { afterEach, describe, expect, it, vi } from 'vitest';
import { createIdempotencyKey } from './idempotency-key';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createIdempotencyKey', () => {
  it('uses the native randomUUID implementation when available', () => {
    const randomUUID = vi.fn(() => 'a1b2c3d4-e5f6-4789-8123-456789abcdef');
    vi.stubGlobal('crypto', { randomUUID });

    expect(createIdempotencyKey()).toBe('a1b2c3d4-e5f6-4789-8123-456789abcdef');
    expect(randomUUID).toHaveBeenCalledOnce();
  });

  it('creates a valid RFC 4122 v4 UUID when randomUUID is missing', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: (bytes: Uint8Array) => {
        bytes.fill(0);
        return bytes;
      },
    });

    expect(createIdempotencyKey()).toBe('00000000-0000-4000-8000-000000000000');
  });

  it('still creates a valid UUID when Web Crypto is unavailable', () => {
    vi.stubGlobal('crypto', undefined);

    expect(createIdempotencyKey()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });
});
