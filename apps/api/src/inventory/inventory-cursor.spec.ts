import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  decodeMovementCursor,
  decodeStockCursor,
  encodeMovementCursor,
  encodeStockCursor,
} from './inventory-cursor';

const TENANT = '11111111-1111-4111-8111-111111111111';
const OTHER_TENANT = '22222222-2222-4222-8222-222222222222';
const BRANCH = '33333333-3333-4333-8333-333333333333';
const OTHER_BRANCH = '44444444-4444-4444-8444-444444444444';
const PRODUCT = '55555555-5555-4555-8555-555555555555';
const MOVEMENT = '66666666-6666-4666-8666-666666666666';

const movementScope = {
  tenantId: TENANT,
  branchId: BRANCH,
  vertical: 'restaurant' as const,
  productId: null,
};

const stockScope = {
  tenantId: TENANT,
  branchId: BRANCH,
  vertical: 'restaurant' as const,
  productId: null,
  search: '',
  lowStockOnly: false,
};

describe('movement cursor scope binding', () => {
  it('round-trips a cursor produced for the same scope', () => {
    const encoded = encodeMovementCursor({
      createdAt: '2026-12-06T10:00:00.000Z',
      id: MOVEMENT,
      ...movementScope,
    });

    const decoded = decodeMovementCursor(encoded, movementScope);

    expect(decoded.createdAt).toBe('2026-12-06T10:00:00.000Z');
    expect(decoded.id).toBe(MOVEMENT);
  });

  it('rejects a cursor replayed against a different tenant', () => {
    const encoded = encodeMovementCursor({
      createdAt: '2026-12-06T10:00:00.000Z',
      id: MOVEMENT,
      ...movementScope,
    });

    expect(() =>
      decodeMovementCursor(encoded, { ...movementScope, tenantId: OTHER_TENANT }),
    ).toThrow(BadRequestException);
  });

  it('rejects a cursor replayed against a different branch', () => {
    const encoded = encodeMovementCursor({
      createdAt: '2026-12-06T10:00:00.000Z',
      id: MOVEMENT,
      ...movementScope,
    });

    expect(() =>
      decodeMovementCursor(encoded, { ...movementScope, branchId: OTHER_BRANCH }),
    ).toThrow(BadRequestException);
  });

  it('rejects a cursor replayed against a different vertical', () => {
    const encoded = encodeMovementCursor({
      createdAt: '2026-12-06T10:00:00.000Z',
      id: MOVEMENT,
      ...movementScope,
    });

    expect(() => decodeMovementCursor(encoded, { ...movementScope, vertical: 'retail' })).toThrow(
      BadRequestException,
    );
  });

  it('rejects a cursor replayed against a different product filter', () => {
    const encoded = encodeMovementCursor({
      createdAt: '2026-12-06T10:00:00.000Z',
      id: MOVEMENT,
      ...movementScope,
    });

    expect(() => decodeMovementCursor(encoded, { ...movementScope, productId: PRODUCT })).toThrow(
      BadRequestException,
    );
  });

  it('rejects a malformed cursor', () => {
    expect(() => decodeMovementCursor('not-a-cursor', movementScope)).toThrow(BadRequestException);
  });

  it('rejects a cursor carrying a non-UUID id', () => {
    const encoded = encodeMovementCursor({
      createdAt: '2026-12-06T10:00:00.000Z',
      id: 'not-a-uuid',
      ...movementScope,
    });

    expect(() => decodeMovementCursor(encoded, movementScope)).toThrow(BadRequestException);
  });
});

describe('stock cursor scope binding', () => {
  it('round-trips a cursor produced for the same scope', () => {
    const encoded = encodeStockCursor({
      scopeKey: `${PRODUCT}|`,
      ...stockScope,
    });

    expect(decodeStockCursor(encoded, stockScope).scopeKey).toBe(`${PRODUCT}|`);
  });

  it('rejects a cursor replayed against a different tenant', () => {
    const encoded = encodeStockCursor({ scopeKey: `${PRODUCT}|`, ...stockScope });

    expect(() => decodeStockCursor(encoded, { ...stockScope, tenantId: OTHER_TENANT })).toThrow(
      BadRequestException,
    );
  });

  it('rejects a cursor replayed against a different branch', () => {
    const encoded = encodeStockCursor({ scopeKey: `${PRODUCT}|`, ...stockScope });

    expect(() => decodeStockCursor(encoded, { ...stockScope, branchId: OTHER_BRANCH })).toThrow(
      BadRequestException,
    );
  });

  it('rejects a cursor replayed against a different search term', () => {
    const encoded = encodeStockCursor({ scopeKey: `${PRODUCT}|`, ...stockScope });

    expect(() => decodeStockCursor(encoded, { ...stockScope, search: 'espresso' })).toThrow(
      BadRequestException,
    );
  });

  it('rejects a cursor replayed against a different low-stock filter', () => {
    const encoded = encodeStockCursor({ scopeKey: `${PRODUCT}|`, ...stockScope });

    expect(() => decodeStockCursor(encoded, { ...stockScope, lowStockOnly: true })).toThrow(
      BadRequestException,
    );
  });

  it('rejects a cursor whose scope key is malformed', () => {
    const encoded = encodeStockCursor({ scopeKey: 'not-a-scope-key', ...stockScope });

    expect(() => decodeStockCursor(encoded, stockScope)).toThrow(BadRequestException);
  });
});
