import { createIdempotencyKey } from '../../lib/idempotency-key';
import { InventoryOperations } from './inventory-operations';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeftRight,
  PlusCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  ClipboardCheck,
  History,
  Package,
  RefreshCw,
  Search,
  Settings2,
  Warehouse,
} from 'lucide-react';
import { useAuth } from '../auth/auth-context';
import { useTenantWorkspace } from '../tenants/tenant-workspace-context';
import { useLocale } from '../../lib/locale';
import './inventory.css';

type Vertical = 'restaurant' | 'retail';
type MovementInputType = 'opening_balance' | 'receipt' | 'return' | 'waste';
interface MovementPage {
  items: InventoryMovement[];
  nextCursor: string | null;
  hasMore: boolean;
  pageSize: number;
}

interface InventoryBranch {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

interface StockItem {
  productId: string;
  variantId: string | null;
  name: string;
  sku: string | null;
  barcode: string | null;
  unitCode: string;
  balanceId: string | null;
  quantityOnHand: number;
  reorderLevel: number;
  lastMovementAt: string | null;
  lowStock: boolean;
}

interface StockResponse {
  branchId: string;
  vertical: Vertical;
  items: StockItem[];
  nextCursor: string | null;
  hasMore: boolean;
  pageSize: number;
}

interface InventoryMovement {
  id: string;
  product_id: string;
  variant_id: string | null;
  movement_type: string;
  quantity_delta: number | string;
  notes: string | null;
  created_at: string;
  product: { name: string; sku: string | null } | null;
  variant: { name: string } | null;
}

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:3000/api/v1'
).replace(/\/$/, '');

async function apiRequest<T>(path: string, accessToken: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    let message = 'تعذر تنفيذ العملية. راجع صلاحياتك واتصال الخادم.';
    if (typeof body === 'object' && body !== null && 'message' in body) {
      const value = (body as { message?: unknown }).message;
      if (typeof value === 'string') message = value;
      else if (Array.isArray(value) && value.every((item) => typeof item === 'string'))
        message = value.join('، ');
    }
    throw new Error(message);
  }
  return body as T;
}

function hasAtMostThreeDecimalPlaces(value: number): boolean {
  const scaled = value * 1000;
  const nearestInteger = Math.round(scaled);
  const tolerance = Math.max(1, Math.abs(scaled)) * Number.EPSILON * 4;
  return Math.abs(scaled - nearestInteger) <= tolerance;
}

function formatQuantity(value: number, locale: 'ar' | 'en' = 'ar'): string {
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
    maximumFractionDigits: 3,
  }).format(value);
}

function formatDate(value: string | null, locale: 'ar' | 'en' = 'ar'): string {
  if (!value) return locale === 'ar' ? 'لا توجد حركة بعد' : 'No movement yet';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function unitLabel(code: string): string {
  const units: Record<string, string> = {
    pcs: 'قطعة',
    piece: 'قطعة',
    kg: 'كجم',
    g: 'جم',
    l: 'لتر',
    ml: 'مل',
    box: 'صندوق',
    pack: 'عبوة',
  };
  return units[code.toLowerCase()] ?? code;
}

function movementLabel(type: string): string {
  const labels: Record<string, string> = {
    opening_balance: 'رصيد افتتاحي',
    receipt: 'استلام توريد',
    return: 'مرتجع إلى المخزون',
    adjustment_in: 'تسوية إضافة',
    adjustment_out: 'تسوية صرف',
    transfer_in: 'استلام تحويل من فرع آخر',
    transfer_out: 'إرسال تحويل إلى فرع آخر',
    waste: 'هالك أو تالف',
  };
  return labels[type] ?? 'حركة مخزون';
}

export function InventoryPage() {
  const { session } = useAuth();
  const { current } = useTenantWorkspace();
  const { t, direction, locale } = useLocale();
  const queryClient = useQueryClient();
  const tenantId = current.tenant.id;
  const enabledVerticals = current.tenant.enabled_verticals as Vertical[];
  const contextBranches = useMemo(() => {
    const unique = new Map<string, InventoryBranch>();
    for (const membership of current.branch_memberships) {
      const branch = membership.branch;
      if (branch?.is_active) unique.set(branch.id, branch);
    }
    return [...unique.values()];
  }, [current.branch_memberships]);
  const [branchId, setBranchId] = useState(contextBranches[0]?.id ?? '');
  const [vertical, setVertical] = useState<Vertical>(enabledVerticals[0] ?? 'restaurant');
  const [search, setSearch] = useState('');
  const [stockPageIndex, setStockPageIndex] = useState(0);
  const [movementPageIndex, setMovementPageIndex] = useState(0);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [selectedScope, setSelectedScope] = useState('');
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<
    'stock' | 'history' | 'movement' | 'adjustments' | 'operations'
  >('stock');
  const [movementType, setMovementType] = useState<MovementInputType>('receipt');
  const [quantity, setQuantity] = useState('1');
  const [notes, setNotes] = useState('');
  const [reorderValues, setReorderValues] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingIdempotency, setPendingIdempotency] = useState<{
    fingerprint: string;
    key: string;
  } | null>(null);
  const accessToken = session?.access_token;
  const authUserId = session?.user?.id ?? 'anonymous';
  const canManage =
    ['owner', 'admin', 'manager', 'inventory'].includes(current.role) &&
    ['trialing', 'active'].includes(current.tenant.status);
  const basePath = `/tenants/${encodeURIComponent(tenantId)}/inventory`;
  const branchesQuery = useQuery({
    queryKey: ['inventory', 'branches', tenantId, authUserId],
    enabled: Boolean(accessToken),
    staleTime: 60_000,
    queryFn: () => apiRequest<InventoryBranch[]>(`${basePath}/branches`, accessToken!),
  });
  // The branch list endpoint is RLS-filtered: owners/admins can see all active tenant branches,
  // while managers and inventory users see only branches assigned to their membership.
  const branches = branchesQuery.data ?? contextBranches;
  // Keep per-user cache entries separate so an account switch never reuses another user's branch data.
  const stockKey = [
    'inventory',
    'stock',
    tenantId,
    authUserId,
    branchId,
    vertical,
    debouncedSearch,
    lowStockOnly,
  ] as const;
  const movementsKey = [
    'inventory',
    'movements',
    tenantId,
    authUserId,
    branchId,
    vertical,
  ] as const;

  useEffect(() => {
    if (!notice) return;
    const timeoutId = window.setTimeout(() => setNotice(null), 4200);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);

  useEffect(() => {
    setStockPageIndex(0);
  }, [debouncedSearch, branchId, vertical, lowStockOnly]);

  useEffect(() => {
    setMovementPageIndex(0);
  }, [branchId, vertical]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timeoutId);
  }, [search]);

  useEffect(() => {
    if (!branches.some((branch) => branch.id === branchId)) setBranchId(branches[0]?.id ?? '');
  }, [branches, branchId]);

  useEffect(() => {
    if (!enabledVerticals.includes(vertical)) setVertical(enabledVerticals[0] ?? 'restaurant');
  }, [enabledVerticals, vertical]);

  useEffect(() => {
    const movementUnavailable =
      activeWorkspaceTab === 'movement' && (!canManage || !accessToken || !branchId);
    const adjustmentsUnavailable =
      activeWorkspaceTab === 'adjustments' && (!canManage || !accessToken || !branchId);
    const operationsUnavailable =
      activeWorkspaceTab === 'operations' && (!accessToken || !branchId);

    if (movementUnavailable || adjustmentsUnavailable || operationsUnavailable) {
      setActiveWorkspaceTab('stock');
    }
  }, [accessToken, activeWorkspaceTab, branchId, canManage]);

  const stockQuery = useInfiniteQuery({
    queryKey: stockKey,
    enabled: Boolean(accessToken && branchId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ branchId, vertical, limit: '50' });
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (lowStockOnly) params.set('lowStockOnly', 'true');
      if (pageParam) params.set('cursor', pageParam);
      return apiRequest<StockResponse>(`${basePath}/stock?${params.toString()}`, accessToken!);
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const movementsQuery = useInfiniteQuery({
    queryKey: movementsKey,
    enabled: Boolean(accessToken && branchId && activeWorkspaceTab === 'history'),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ branchId, vertical, limit: '30' });
      if (pageParam) params.set('cursor', pageParam);
      return apiRequest<MovementPage>(`${basePath}/movements?${params.toString()}`, accessToken!);
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
  const movementPages = movementsQuery.data?.pages ?? [];
  const movementRows = movementPages[movementPageIndex]?.items ?? [];

  const stockPages = stockQuery.data?.pages ?? [];
  const allStockItems = stockPages.flatMap((page) => page.items);
  const stockItems = stockPages[stockPageIndex]?.items ?? [];
  const lowStockCount = allStockItems.filter((item) => item.lowStock).length;
  const selectedItem = allStockItems.find(
    (item) => `${item.productId}:${item.variantId ?? ''}` === selectedScope,
  );

  useEffect(() => {
    if (
      !allStockItems.some((item) => `${item.productId}:${item.variantId ?? ''}` === selectedScope)
    ) {
      const firstItem = allStockItems[0];
      setSelectedScope(firstItem ? `${firstItem.productId}:${firstItem.variantId ?? ''}` : '');
    }
  }, [allStockItems, selectedScope]);

  const createMovement = useMutation({
    mutationFn: ({
      payload,
      idempotencyKey,
    }: {
      payload: Record<string, unknown>;
      idempotencyKey: string;
    }) =>
      apiRequest<{ replayed?: boolean }>(`${basePath}/movements`, accessToken!, {
        method: 'POST',
        body: JSON.stringify({ ...payload, idempotencyKey }),
      }),
    onSuccess: async (result) => {
      setNotice(
        result.replayed
          ? 'تم التعرف على العملية السابقة؛ لم يتم تكرار الحركة.'
          : 'تم تسجيل حركة المخزون وتحديث الرصيد.',
      );
      setQuantity('1');
      setNotes('');
      setPendingIdempotency(null);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['inventory', 'stock', tenantId],
        }),
        queryClient.invalidateQueries({
          queryKey: ['inventory', 'movements', tenantId],
        }),
      ]);
    },
    onError: () => setNotice(null),
  });

  const updateReorder = useMutation({
    mutationFn: ({ balanceId, value }: { balanceId: string; value: number }) =>
      apiRequest(
        `${basePath}/balances/${encodeURIComponent(balanceId)}/reorder-level`,
        accessToken!,
        {
          method: 'PATCH',
          body: JSON.stringify({ reorderLevel: value }),
        },
      ),
    onSuccess: async () => {
      setNotice('تم حفظ حد التنبيه للمخزون.');
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['inventory', 'stock', tenantId],
        }),
      ]);
    },
    onError: () => setNotice(null),
  });

  function submitMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    if (!canManage || !selectedItem || !accessToken) return;

    const parsedQuantity = Number(quantity);
    if (
      !Number.isFinite(parsedQuantity) ||
      parsedQuantity <= 0 ||
      !hasAtMostThreeDecimalPlaces(parsedQuantity)
    ) {
      setNotice('أدخل كمية أكبر من صفر وبحد أقصى 3 خانات عشرية.');
      return;
    }

    const payload: Record<string, unknown> = {
      branchId,
      vertical,
      productId: selectedItem.productId,
      variantId: selectedItem.variantId ?? undefined,
      movementType,
      quantity: parsedQuantity,
      notes: notes.trim() || undefined,
    };
    const fingerprint = JSON.stringify({ tenantId, ...payload });
    const idempotencyKey =
      pendingIdempotency?.fingerprint === fingerprint
        ? pendingIdempotency.key
        : createIdempotencyKey();
    setPendingIdempotency({ fingerprint, key: idempotencyKey });
    createMovement.mutate({ payload, idempotencyKey });
  }

  function saveReorderLevel(item: StockItem) {
    if (!item.balanceId || !canManage || !accessToken) return;
    const value = Number(reorderValues[item.balanceId] ?? item.reorderLevel);
    if (!Number.isFinite(value) || value < 0 || !hasAtMostThreeDecimalPlaces(value)) {
      setNotice('حد التنبيه يجب ألا يكون سالبًا وبحد أقصى 3 خانات عشرية.');
      return;
    }
    updateReorder.mutate({ balanceId: item.balanceId, value });
  }

  const totalItems = stockItems.length;
  const inStockCount = allStockItems.filter((item) => item.quantityOnHand > 0).length;
  const stockMetricsPending = Boolean(accessToken && branchId) && stockQuery.isPending;
  const stockMetricsUnavailable =
    !accessToken || !branchId || (stockQuery.isError && !stockQuery.data);

  return (
    <section className="inventory-page" dir={direction}>
      <header className="inventory-heading">
        <div>
          <span className="inventory-eyebrow">{t('مساحة العمل / المخازن')}</span>
          <h1>{t('إدارة المخازن')}</h1>
          <p>
            {t(
              'تابع أرصدة كل فرع، وسجّل التوريدات والمرتجعات والهالك، واطلب اعتماد تسويات المخزون.',
            )}
          </p>
        </div>
        <div className="inventory-filters">
          <label>
            <span>{t('الفرع')}</span>
            <select
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
              disabled={branches.length === 0}
            >
              {branches.length === 0 && <option value="">{t('لا يوجد فرع متاح')}</option>}
              {branches.map((branch) => (
                <option value={branch.id} key={branch.id}>
                  {branch.name} · {branch.code}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t('نوع النشاط')}</span>
            <select
              value={vertical}
              onChange={(event) => setVertical(event.target.value as Vertical)}
            >
              {enabledVerticals.map((item) => (
                <option value={item} key={item}>
                  {item === 'restaurant' ? t('مطاعم') : t('متاجر')}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      {!canManage && (
        <p className="inventory-readonly">
          {t(
            'يمكنك استعراض الأرصدة والحركات. تسجيل الحركات وتعديل حدود التنبيه متاحان للمالك والمدير ومسؤول المخزون.',
          )}
        </p>
      )}
      {branchesQuery.isError && (
        <p className="inventory-error" role="alert">
          تعذر تحميل الفروع المتاحة لحسابك. {t(branchesQuery.error.message)}
        </p>
      )}
      {!branchId && (
        <p className="inventory-empty">
          {t('لا يوجد فرع نشط متاح لحسابك. اطلب من مسؤول الشركة إضافتك إلى فرع.')}
        </p>
      )}

      <div className="inventory-metrics">
        <article className="inventory-metric-card">
          <div className="inventory-metric-icon">
            <Boxes size={19} />
          </div>
          <span>{t('بنود المخزون المعروضة')}</span>
          <strong>
            {stockMetricsPending || stockMetricsUnavailable
              ? '—'
              : formatQuantity(totalItems, locale)}
          </strong>
        </article>
        <article className="inventory-metric-card">
          <div className="inventory-metric-icon warning">
            <AlertTriangle size={19} />
          </div>
          <span>{t('أصناف منخفضة الرصيد ضمن المحمّل')}</span>
          <strong>
            {stockMetricsPending || stockMetricsUnavailable
              ? '—'
              : formatQuantity(lowStockCount, locale)}
          </strong>
        </article>
        <article className="inventory-metric-card">
          <div className="inventory-metric-icon">
            <Warehouse size={19} />
          </div>
          <span>{t('أصناف لها رصيد ضمن المحمّل')}</span>
          <strong>
            {stockMetricsPending || stockMetricsUnavailable
              ? '—'
              : formatQuantity(inStockCount, locale)}
          </strong>
        </article>
      </div>

      <nav
        className="inventory-workspace-tabs"
        role="tablist"
        aria-label={t('أقسام إدارة المخازن')}
        onKeyDown={(event) => {
          const tabs = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)'),
          );
          const currentIndex = tabs.indexOf(document.activeElement as HTMLButtonElement);
          if (currentIndex < 0) return;

          let nextIndex: number | null = null;
          if (event.key === 'Home') nextIndex = 0;
          else if (event.key === 'End') nextIndex = tabs.length - 1;
          else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            const directionStep = (event.key === 'ArrowRight') === (direction === 'rtl') ? -1 : 1;
            nextIndex = (currentIndex + directionStep + tabs.length) % tabs.length;
          }

          if (nextIndex !== null) {
            event.preventDefault();
            tabs[nextIndex]?.focus();
            tabs[nextIndex]?.click();
          }
        }}
      >
        <button
          type="button"
          role="tab"
          id="inventory-tab-stock"
          aria-controls="inventory-panel-stock"
          tabIndex={activeWorkspaceTab === 'stock' ? 0 : -1}
          aria-selected={activeWorkspaceTab === 'stock'}
          onClick={() => setActiveWorkspaceTab('stock')}
        >
          <Boxes size={16} /> {t('أرصدة المنتجات')}
        </button>
        <button
          type="button"
          role="tab"
          id="inventory-tab-history"
          aria-controls="inventory-panel-history"
          tabIndex={activeWorkspaceTab === 'history' ? 0 : -1}
          aria-selected={activeWorkspaceTab === 'history'}
          onClick={() => setActiveWorkspaceTab('history')}
        >
          <History size={16} /> {t('حركات المخزن')}
        </button>
        {accessToken && canManage && (
          <button
            type="button"
            role="tab"
            id="inventory-tab-movement"
            aria-controls="inventory-panel-movement"
            tabIndex={activeWorkspaceTab === 'movement' ? 0 : -1}
            aria-selected={activeWorkspaceTab === 'movement'}
            onClick={() => setActiveWorkspaceTab('movement')}
          >
            <PlusCircle size={16} /> {t('تسجيل حركة')}
          </button>
        )}
        {accessToken && canManage && (
          <button
            type="button"
            role="tab"
            id="inventory-tab-adjustments"
            aria-controls="inventory-panel-adjustments"
            tabIndex={activeWorkspaceTab === 'adjustments' ? 0 : -1}
            aria-selected={activeWorkspaceTab === 'adjustments'}
            onClick={() => setActiveWorkspaceTab('adjustments')}
          >
            <ClipboardCheck size={16} /> {t('التسوية')}
          </button>
        )}
        {accessToken && (
          <button
            type="button"
            role="tab"
            id="inventory-tab-operations"
            aria-controls="inventory-panel-operations"
            tabIndex={activeWorkspaceTab === 'operations' ? 0 : -1}
            aria-selected={activeWorkspaceTab === 'operations'}
            onClick={() => setActiveWorkspaceTab('operations')}
          >
            <ArrowLeftRight size={16} /> {t('التحويلات والجرد والمراجعة')}
          </button>
        )}
      </nav>

      {activeWorkspaceTab === 'stock' && (
        <div
          className="inventory-dashboard-layout"
          id="inventory-panel-stock"
          role="tabpanel"
          aria-labelledby="inventory-tab-stock"
          tabIndex={0}
        >
          <article className="inventory-panel">
            <div className="inventory-panel-header">
              <div className="inventory-panel-icon">
                <Package size={20} />
              </div>
              <div>
                <h2>{t('أرصدة المنتجات')}</h2>
                <p>{t('الرصيد الحالي في الفرع المحدد')}</p>
              </div>
              <button
                className="inventory-icon-button"
                type="button"
                aria-label={t('تحديث الأرصدة')}
                onClick={() => void stockQuery.refetch()}
                disabled={stockQuery.isFetching}
              >
                <RefreshCw
                  size={16}
                  className={stockQuery.isFetching ? 'inventory-spinning' : ''}
                />
              </button>
            </div>
            <div className="inventory-toolbar">
              <label className="inventory-search">
                <Search size={17} />
                <span className="inventory-sr-only">{t('البحث عن منتج')}</span>
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t('ابحث باسم المنتج...')}
                />
              </label>
              <label className="inventory-toggle">
                <input
                  type="checkbox"
                  checked={lowStockOnly}
                  onChange={(event) => setLowStockOnly(event.target.checked)}
                />
                {t('الأصناف عند حد التنبيه')}
              </label>
            </div>

            {accessToken && branchId && stockQuery.isPending && (
              <p className="inventory-empty">{t('جارٍ تحميل الأرصدة...')}</p>
            )}
            {stockQuery.isError && (
              <div className="inventory-error inventory-query-error" role="alert">
                <span>{t(stockQuery.error.message)}</span>
                <button
                  className="inventory-secondary-button"
                  type="button"
                  onClick={() =>
                    void (stockQuery.isFetchNextPageError
                      ? stockQuery.fetchNextPage()
                      : stockQuery.refetch())
                  }
                  disabled={stockQuery.isFetching}
                >
                  {stockQuery.isFetching ? t('جارٍ التحميل...') : t('إعادة المحاولة')}
                </button>
              </div>
            )}
            {accessToken &&
              branchId &&
              !stockQuery.isPending &&
              !stockQuery.isError &&
              stockItems.length === 0 && (
                <div className="inventory-empty-state">
                  <Boxes size={27} />
                  <strong>{t('لا توجد أصناف مخزنية للعرض')}</strong>
                  <span>
                    {lowStockOnly
                      ? t(
                          'لا توجد أصناف مطابقة في هذه الصفحة. يمكنك تحميل الصفحة التالية للمتابعة.',
                        )
                      : t(
                          'تأكد من تفعيل تتبع المخزون للمنتج في الكتالوج، أو سجّل رصيدًا افتتاحيًا أو أول استلام.',
                        )}
                  </span>
                  {stockQuery.hasNextPage && (
                    <button
                      className="inventory-secondary-button"
                      type="button"
                      onClick={async () => {
                        const result = await stockQuery.fetchNextPage();
                        if (!result.isError && result.data?.pages.length) {
                          setStockPageIndex((page) =>
                            Math.max(page, result.data!.pages.length - 1),
                          );
                        }
                      }}
                      disabled={stockQuery.isFetchingNextPage}
                    >
                      {stockQuery.isFetchingNextPage ? t('جارٍ التحميل...') : t('تحميل المزيد')}
                    </button>
                  )}
                </div>
              )}
            {stockItems.length > 0 && (
              <>
                <div className="inventory-stock-list inventory-stock-scroll">
                  {stockItems.map((item) => (
                    <div
                      className="inventory-stock-row"
                      key={`${item.productId}:${item.variantId ?? 'product'}`}
                    >
                      <div className="inventory-product-symbol">
                        <Package size={18} />
                      </div>
                      <div className="inventory-stock-copy">
                        <strong>{item.name}</strong>
                        <small>
                          {item.sku ? `${t('كود:')} ${item.sku}` : t('بدون كود')}
                          {item.barcode ? ` · ${item.barcode}` : ''}
                        </small>
                        <small>
                          {t('آخر حركة:')} {formatDate(item.lastMovementAt, locale)}
                        </small>
                      </div>
                      <div className="inventory-quantity">
                        <strong>{formatQuantity(item.quantityOnHand, locale)}</strong>
                        <span>{t(unitLabel(item.unitCode))}</span>
                      </div>
                      <span
                        className={
                          item.lowStock
                            ? 'inventory-stock-status low'
                            : 'inventory-stock-status normal'
                        }
                      >
                        {item.lowStock
                          ? t('أقل من حد التنبيه')
                          : item.reorderLevel > 0
                            ? t('الرصيد مناسب')
                            : t('لم يحدد حد تنبيه')}
                      </span>
                      {canManage && (
                        <div className="inventory-reorder-control">
                          <label htmlFor={`reorder-${item.balanceId ?? item.productId}`}>
                            {t('حد التنبيه')}
                          </label>
                          <input
                            id={`reorder-${item.balanceId ?? item.productId}`}
                            type="number"
                            min="0"
                            max="1000000000"
                            step="0.001"
                            value={
                              reorderValues[item.balanceId ?? item.productId] ??
                              String(item.reorderLevel)
                            }
                            onChange={(event) =>
                              setReorderValues((previous) => ({
                                ...previous,
                                [item.balanceId ?? item.productId]: event.target.value,
                              }))
                            }
                            disabled={!item.balanceId}
                          />
                          <button
                            type="button"
                            disabled={!item.balanceId || updateReorder.isPending}
                            onClick={() => saveReorderLevel(item)}
                          >
                            {t('حفظ')}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <div className="inventory-history-footer">
                  <span>
                    {t('صفحة')} {stockPageIndex + 1} · {t('عدد البنود في الصفحة')}:{' '}
                    {formatQuantity(stockItems.length, locale)}
                  </span>
                  <div className="inventory-pagination">
                    <button
                      className="inventory-secondary-button"
                      type="button"
                      onClick={() => setStockPageIndex((page) => Math.max(0, page - 1))}
                      disabled={stockPageIndex === 0}
                    >
                      {t('السابق')}
                    </button>
                    <button
                      className="inventory-secondary-button"
                      type="button"
                      onClick={async () => {
                        if (stockPageIndex + 1 < stockPages.length)
                          setStockPageIndex((page) => page + 1);
                        else if (stockQuery.hasNextPage) {
                          const result = await stockQuery.fetchNextPage();
                          if (
                            !result.isError &&
                            (result.data?.pages.length ?? 0) > stockPageIndex + 1
                          ) {
                            setStockPageIndex((page) => page + 1);
                          }
                        }
                      }}
                      disabled={
                        (!stockQuery.hasNextPage && stockPageIndex >= stockPages.length - 1) ||
                        stockQuery.isFetchingNextPage
                      }
                    >
                      {stockQuery.isFetchingNextPage
                        ? t('جارٍ التحميل...')
                        : stockQuery.isFetchNextPageError
                          ? t('إعادة المحاولة')
                          : t('التالي')}
                    </button>
                  </div>
                </div>
              </>
            )}
          </article>
        </div>
      )}

      {activeWorkspaceTab === 'history' && (
        <article
          className="inventory-panel inventory-history-panel"
          id="inventory-panel-history"
          role="tabpanel"
          aria-labelledby="inventory-tab-history"
          tabIndex={0}
        >
          <div className="inventory-panel-header">
            <div className="inventory-panel-icon">
              <History size={20} />
            </div>
            <div>
              <h2>{t('حركات المخزن')}</h2>
              <p>{t('سجل الحركات مرتبًا من الأحدث إلى الأقدم مع تحميل تدريجي')}</p>
            </div>
            <button
              className="inventory-icon-button"
              type="button"
              aria-label={t('تحديث سجل الحركات')}
              onClick={() => void movementsQuery.refetch()}
              disabled={movementsQuery.isFetching}
            >
              <RefreshCw
                size={16}
                className={movementsQuery.isFetching ? 'inventory-spinning' : ''}
              />
            </button>
          </div>
          {accessToken && branchId && movementsQuery.isPending && (
            <p className="inventory-empty">{t('جارٍ تحميل سجل الحركات...')}</p>
          )}
          {movementsQuery.isError && (
            <div className="inventory-error inventory-query-error" role="alert">
              <span>{t(movementsQuery.error.message)}</span>
              <button
                className="inventory-secondary-button"
                type="button"
                onClick={() =>
                  void (movementsQuery.isFetchNextPageError
                    ? movementsQuery.fetchNextPage()
                    : movementsQuery.refetch())
                }
                disabled={movementsQuery.isFetching}
              >
                {movementsQuery.isFetching ? t('جارٍ التحميل...') : t('إعادة المحاولة')}
              </button>
            </div>
          )}
          {accessToken &&
            branchId &&
            !movementsQuery.isPending &&
            !movementsQuery.isError &&
            movementRows.length === 0 && (
              <p className="inventory-empty">{t('لا توجد حركات مسجلة لهذا الفرع بعد.')}</p>
            )}
          {!!movementRows.length && (
            <>
              <div className="inventory-movement-list inventory-movement-history-list">
                {movementRows.map((movement) => {
                  const delta = Number(movement.quantity_delta);
                  return (
                    <div className="inventory-movement-row" key={movement.id}>
                      <div
                        className={
                          delta >= 0
                            ? 'inventory-movement-icon incoming'
                            : 'inventory-movement-icon outgoing'
                        }
                      >
                        {delta >= 0 ? <ArrowDownToLine size={17} /> : <ArrowUpFromLine size={17} />}
                      </div>
                      <div className="inventory-movement-copy">
                        <strong>
                          {movement.product?.name ?? t('منتج غير متاح')}
                          {movement.variant?.name ? ` — ${movement.variant.name}` : ''}
                        </strong>
                        <span>
                          {t(movementLabel(movement.movement_type))} ·{' '}
                          {formatDate(movement.created_at, locale)}
                        </span>
                        {movement.notes && <small>{movement.notes}</small>}
                      </div>
                      <strong
                        className={
                          delta >= 0 ? 'inventory-delta positive' : 'inventory-delta negative'
                        }
                      >
                        {delta > 0 ? '+' : ''}
                        {formatQuantity(delta, locale)}
                      </strong>
                    </div>
                  );
                })}
              </div>
              <div className="inventory-history-footer">
                <span>
                  {t('صفحة')} {movementPageIndex + 1} · {t('عدد الحركات في الصفحة')}:{' '}
                  {formatQuantity(movementRows.length, locale)}
                </span>
                <div className="inventory-pagination">
                  <button
                    className="inventory-secondary-button"
                    type="button"
                    onClick={() => setMovementPageIndex((page) => Math.max(0, page - 1))}
                    disabled={movementPageIndex === 0}
                  >
                    {t('السابق')}
                  </button>
                  <button
                    className="inventory-secondary-button"
                    type="button"
                    onClick={async () => {
                      if (movementPageIndex + 1 < movementPages.length)
                        setMovementPageIndex((page) => page + 1);
                      else if (movementsQuery.hasNextPage) {
                        const result = await movementsQuery.fetchNextPage();
                        if (
                          !result.isError &&
                          (result.data?.pages.length ?? 0) > movementPageIndex + 1
                        ) {
                          setMovementPageIndex((page) => page + 1);
                        }
                      }
                    }}
                    disabled={
                      (!movementsQuery.hasNextPage &&
                        movementPageIndex >= movementPages.length - 1) ||
                      movementsQuery.isFetchingNextPage
                    }
                  >
                    {movementsQuery.isFetchingNextPage
                      ? t('جارٍ التحميل...')
                      : movementsQuery.isFetchNextPageError
                        ? t('إعادة المحاولة')
                        : t('التالي')}
                  </button>
                </div>
              </div>
            </>
          )}
        </article>
      )}

      {activeWorkspaceTab === 'movement' && accessToken && branchId && canManage && (
        <div
          className="inventory-form-view"
          id="inventory-panel-movement"
          role="tabpanel"
          aria-labelledby="inventory-tab-movement"
          tabIndex={0}
        >
          <article className="inventory-panel">
            <div className="inventory-panel-header">
              <div className="inventory-panel-icon">
                <Settings2 size={20} />
              </div>
              <div>
                <h2>{t('تسجيل حركة جديدة')}</h2>
                <p>{t('يتم تحديث الرصيد تلقائيًا مع حفظ الحركة')}</p>
              </div>
            </div>
            <form className="inventory-form" onSubmit={submitMovement}>
              <label htmlFor="inventory-item">{t('المنتج')}</label>
              <select
                id="inventory-item"
                required
                value={selectedScope}
                onChange={(event) => setSelectedScope(event.target.value)}
                disabled={allStockItems.length === 0}
              >
                <option value="">
                  {allStockItems.length ? t('اختر المنتج') : t('لا توجد منتجات قابلة للتتبع')}
                </option>
                {allStockItems.map((item) => (
                  <option
                    key={`${item.productId}:${item.variantId ?? ''}`}
                    value={`${item.productId}:${item.variantId ?? ''}`}
                  >
                    {item.name} · {t('الرصيد')} {formatQuantity(item.quantityOnHand, locale)}{' '}
                    {t(unitLabel(item.unitCode))}
                  </option>
                ))}
              </select>

              <label htmlFor="inventory-movement-type">{t('نوع الحركة')}</label>
              <select
                id="inventory-movement-type"
                value={movementType}
                onChange={(event) => setMovementType(event.target.value as MovementInputType)}
              >
                <option value="receipt">{t('استلام توريد')}</option>
                <option value="return">{t('مرتجع إلى المخزون')}</option>
                <option value="opening_balance">{t('رصيد افتتاحي')}</option>
                <option value="waste">{t('هالك أو تالف')}</option>
              </select>

              <label htmlFor="inventory-quantity">{t('الكمية')}</label>
              <input
                id="inventory-quantity"
                type="number"
                required
                min="0.001"
                max="1000000000"
                step="0.001"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                dir="ltr"
              />
              <small className="inventory-field-hint">
                {t('استخدم حتى 3 خانات عشرية حسب وحدة قياس المنتج.')}
              </small>

              <label htmlFor="inventory-notes">
                ملاحظات <span>{t('اختياري')}</span>
              </label>
              <textarea
                id="inventory-notes"
                rows={3}
                maxLength={500}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder={t('رقم فاتورة أو سبب التسوية...')}
              />

              {createMovement.isError && (
                <p className="inventory-error" role="alert">
                  {t(createMovement.error.message)}
                </p>
              )}
              {updateReorder.isError && (
                <p className="inventory-error" role="alert">
                  {t(updateReorder.error.message)}
                </p>
              )}
              <button
                className="inventory-primary-button"
                type="submit"
                disabled={createMovement.isPending || !branchId || !selectedItem}
              >
                {createMovement.isPending
                  ? t('جارٍ تسجيل الحركة...')
                  : t('تسجيل الحركة وتحديث الرصيد')}
              </button>
            </form>
          </article>
          <article className="inventory-note-panel">
            <strong>{t('كيف يتم الحفاظ على دقة الرصيد؟')}</strong>
            <p>
              {t(
                'كل عملية تُحفظ كسجل مستقل لا يمكن تعديله أو حذفه. الرصيد يُحدّث داخل نفس معاملة قاعدة البيانات، ولا يُسمح بالصرف الذي يؤدي إلى رصيد سالب.',
              )}
            </p>
            <p>{t('إعادة إرسال نفس العملية بمفتاحها لا يكرر خصم أو إضافة الكمية.')}</p>
          </article>
        </div>
      )}

      {notice && (
        <p className="inventory-success inventory-toast" role="status" aria-live="polite">
          {t(notice)}
        </p>
      )}

      {(activeWorkspaceTab === 'operations' || activeWorkspaceTab === 'adjustments') &&
        accessToken && (
          <div
            id={`inventory-panel-${activeWorkspaceTab}`}
            role="tabpanel"
            aria-labelledby={`inventory-tab-${activeWorkspaceTab}`}
            tabIndex={0}
          >
            <InventoryOperations
              tenantId={tenantId}
              basePath={basePath}
              authUserId={authUserId}
              accessToken={accessToken}
              branchId={branchId}
              vertical={vertical}
              branches={branches}
              canManage={canManage}
              canApprove={
                ['owner', 'admin', 'manager'].includes(current.role) &&
                ['trialing', 'active'].includes(current.tenant.status)
              }
              initialPanel={activeWorkspaceTab === 'adjustments' ? 'adjustments' : 'transfers'}
              onInventoryChanged={() => {
                void queryClient.invalidateQueries({ queryKey: stockKey });
                void queryClient.invalidateQueries({ queryKey: movementsKey });
              }}
            />
          </div>
        )}
    </section>
  );
}
