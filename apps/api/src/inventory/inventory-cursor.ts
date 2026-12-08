import { BadRequestException } from '@nestjs/common';
import type { CatalogVertical } from '../catalog/catalog.types';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TIMESTAMPTZ_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
/** `scope_key` is `<product uuid>|<variant uuid or empty>` as built by the database. */
const SCOPE_KEY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\|[0-9a-f-]{0,36}$/i;

/**
 * Scope that a pagination cursor is bound to.
 *
 * A cursor encodes the position in the result set. If it is not bound to the
 * query scope it can be replayed against a different tenant, branch, vertical
 * or filter, which silently skips rows and reports a wrong `hasMore`. Every
 * inventory cursor therefore carries the scope it was produced for and is
 * rejected when it does not match the scope it is replayed against.
 */
export interface MovementCursorScope {
  tenantId: string;
  branchId: string;
  vertical: CatalogVertical;
  productId: string | null;
}

export interface MovementCursor extends MovementCursorScope {
  createdAt: string;
  id: string;
}

export interface StockCursorScope {
  tenantId: string;
  branchId: string;
  vertical: CatalogVertical;
  productId: string | null;
  search: string;
  lowStockOnly: boolean;
}

export interface StockCursor extends StockCursorScope {
  scopeKey: string;
}

function decodeEnvelope<T>(value: string): T | null {
  try {
    return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function encodeEnvelope(payload: unknown): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeMovementCursor(value: string, scope: MovementCursorScope): MovementCursor {
  const parsed = decodeEnvelope<Partial<MovementCursor>>(value);

  if (
    !parsed ||
    typeof parsed.createdAt !== 'string' ||
    !TIMESTAMPTZ_PATTERN.test(parsed.createdAt) ||
    !Number.isFinite(Date.parse(parsed.createdAt)) ||
    typeof parsed.id !== 'string' ||
    !UUID_PATTERN.test(parsed.id) ||
    parsed.tenantId !== scope.tenantId ||
    parsed.branchId !== scope.branchId ||
    parsed.vertical !== scope.vertical ||
    parsed.productId !== scope.productId
  ) {
    throw new BadRequestException(
      'مؤشر صفحة الحركات غير صالح لهذه الفلاتر. أعد تحميل القائمة وحاول مرة أخرى.',
    );
  }

  return {
    createdAt: parsed.createdAt,
    id: parsed.id,
    tenantId: scope.tenantId,
    branchId: scope.branchId,
    vertical: scope.vertical,
    productId: scope.productId,
  };
}

export function encodeMovementCursor(cursor: MovementCursor): string {
  return encodeEnvelope(cursor);
}

export function decodeStockCursor(value: string, scope: StockCursorScope): StockCursor {
  const parsed = decodeEnvelope<Partial<StockCursor>>(value);

  if (
    !parsed ||
    typeof parsed.scopeKey !== 'string' ||
    !SCOPE_KEY_PATTERN.test(parsed.scopeKey) ||
    parsed.tenantId !== scope.tenantId ||
    parsed.branchId !== scope.branchId ||
    parsed.vertical !== scope.vertical ||
    parsed.productId !== scope.productId ||
    parsed.search !== scope.search ||
    parsed.lowStockOnly !== scope.lowStockOnly
  ) {
    throw new BadRequestException(
      'مؤشر صفحة الأرصدة غير صالح لهذه الفلاتر. أعد تحميل القائمة وحاول مرة أخرى.',
    );
  }

  return {
    scopeKey: parsed.scopeKey,
    tenantId: scope.tenantId,
    branchId: scope.branchId,
    vertical: scope.vertical,
    productId: scope.productId,
    search: scope.search,
    lowStockOnly: scope.lowStockOnly,
  };
}

export function encodeStockCursor(cursor: StockCursor): string {
  return encodeEnvelope(cursor);
}
