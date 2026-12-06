import { useEffect, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, ClipboardCheck, FileClock, ShieldCheck } from 'lucide-react';
import { useLocale } from '../../lib/locale';

type Vertical = 'restaurant' | 'retail';
type Decision = 'approve' | 'reject';

interface OperationBranch {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

interface OperationStockItem {
  productId: string;
  variantId: string | null;
  name: string;
  unitCode: string;
  quantityOnHand: number;
}

interface StockOptionsPage {
  items: OperationStockItem[];
  nextCursor: string | null;
}

interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

interface TransferRow {
  id: string;
  from_branch_id: string;
  to_branch_id: string;
  quantity: number | string;
  notes: string | null;
  created_at: string;
  product: { name: string; sku: string | null } | null;
  variant: { name: string } | null;
  from_branch: { name: string; code: string } | null;
  to_branch: { name: string; code: string } | null;
}

interface CountSession {
  id: string;
  branch_id: string;
  status: 'draft' | 'submitted' | 'rejected' | 'reconciled';
  snapshot_at: string;
  notes: string | null;
  review_note: string | null;
  created_at: string;
  submitted_at: string | null;
  lineCount: number;
  countedLineCount: number;
}

interface CountLine {
  id: string;
  product_id: string;
  variant_id: string | null;
  snapshot_quantity: number | string;
  counted_quantity: number | string | null;
  notes: string | null;
  product: { name: string; sku: string | null; unit_code: string } | null;
  variant: { name: string } | null;
}

interface AdjustmentRequest {
  id: string;
  requested_by: string;
  branch_id?: string;
  quantity_delta: number | string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  product: { name: string; sku: string | null } | null;
  variant: { name: string } | null;
}

interface AuditEvent {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

interface InventoryOperationsProps {
  tenantId: string;
  basePath: string;
  authUserId: string;
  accessToken: string;
  branchId: string;
  vertical: Vertical;
  branches: OperationBranch[];
  canManage: boolean;
  canApprove: boolean;
  initialPanel?: 'transfers' | 'adjustments';
  onInventoryChanged: () => void;
}

async function operationRequest<T>(
  path: string,
  accessToken: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const errorMessage =
      typeof payload === 'object' && payload !== null && 'message' in payload
        ? (payload as { message?: unknown }).message
        : null;
    throw new Error(
      typeof errorMessage === 'string'
        ? errorMessage
        : 'تعذر تنفيذ العملية. راجع الصلاحيات واتصال الخادم.',
    );
  }
  return payload as T;
}

function formatQty(value: number | string, locale: 'ar' | 'en' = 'ar'): string {
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
    maximumFractionDigits: 3,
  }).format(Number(value));
}

function formatMoment(value: string, locale: 'ar' | 'en' = 'ar'): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date);
}

function statusLabel(status: string, t: (value: string) => string): string {
  const labels: Record<string, string> = {
    draft: 'قيد الإدخال',
    submitted: 'بانتظار المراجعة',
    rejected: 'مرفوض — يحتاج تعديلًا',
    reconciled: 'تمت التسوية',
    pending: 'بانتظار الموافقة',
    approved: 'تمت الموافقة',
  };
  return labels[status] ? t(labels[status]) : status;
}

const auditActionLabels: Record<string, string> = {
  adjustment_requested: 'طلب تسوية رصيد',
  adjustment_approved: 'اعتماد تسوية رصيد',
  adjustment_rejected: 'رفض تسوية رصيد',
  count_started: 'بدء جلسة جرد',
  count_submitted: 'إرسال الجرد للمراجعة',
  count_approved: 'اعتماد الجرد',
  count_rejected: 'رفض الجرد',
  count_reconciled: 'تسوية فروقات الجرد',
  count_self_approval_override: 'اعتماد ذاتي باستثناء مشرف المنصة',
  transfer_created: 'إنشاء تحويل بين الفروع',
  transfer_received: 'استلام تحويل',
};

const auditEntityLabels: Record<string, string> = {
  adjustment_request: 'طلب تسوية',
  count_session: 'جلسة جرد',
  transfer: 'تحويل مخزون',
};

const auditMetadataLabels: Record<string, string> = {
  movement_id: 'رقم حركة المخزون',
  review_note: 'ملاحظة المراجع',
  platform_super_admin_self_review: 'اعتماد ذاتي بصلاحية مشرف المنصة',
  reason: 'سبب العملية',
  approved_by: 'اعتمد بواسطة',
  submitted_by: 'أرسل بواسطة',
  line_count: 'عدد بنود الجرد',
  changed_line_count: 'عدد البنود المتغيرة',
  snapshot_at: 'وقت حفظ لقطة الرصيد',
  reconciled_at: 'وقت التسوية',
  quantity_delta: 'فرق الكمية',
  product_id: 'معرّف المنتج',
  from_branch_id: 'الفرع المصدر',
  to_branch_id: 'الفرع المستلم',
  quantity: 'الكمية',
  notes: 'ملاحظات',
};

function auditValueLabel(value: unknown, locale: 'ar' | 'en'): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  if (typeof value === 'number') return formatQty(value, locale);
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return formatMoment(value, locale);
    if (/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(value)) return value.slice(0, 8);
    return value;
  }
  if (Array.isArray(value))
    return value.map((item) => auditValueLabel(item, locale)).join(locale === 'ar' ? '، ' : ', ');
  return JSON.stringify(value);
}

function auditActionLabel(action: string): string {
  return auditActionLabels[action] ?? action.replaceAll('_', ' ');
}

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:3000/api/v1'
).replace(/\/$/, '');
const newKey = () => crypto.randomUUID();

export function InventoryOperations({
  tenantId,
  basePath,
  authUserId,
  accessToken,
  branchId,
  vertical,
  branches,
  canManage,
  canApprove,
  onInventoryChanged,
  initialPanel = 'transfers',
}: InventoryOperationsProps) {
  const queryClient = useQueryClient();
  const { t, direction, locale } = useLocale();
  const [activePanel, setActivePanel] = useState<
    'transfers' | 'counts' | 'adjustments' | 'approvals' | 'audit'
  >(initialPanel);
  const [destinationBranchId, setDestinationBranchId] = useState('');
  const [transferScope, setTransferScope] = useState('');
  const [transferQuantity, setTransferQuantity] = useState('1');
  const [transferNotes, setTransferNotes] = useState('');
  const [countNotes, setCountNotes] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [countDrafts, setCountDrafts] = useState<Record<string, string>>({});
  const [countLineNotes, setCountLineNotes] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [adjustmentScope, setAdjustmentScope] = useState('');
  const [adjustmentDirection, setAdjustmentDirection] = useState<'in' | 'out'>('in');
  const [adjustmentQuantity, setAdjustmentQuantity] = useState('1');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [auditPage, setAuditPage] = useState(1);
  const queryParams = new URLSearchParams({ branchId, vertical, limit: '20' });
  const transferKey = ['inventory-4b', 'transfers', tenantId, authUserId, branchId, vertical];
  const countKey = ['inventory-4b', 'counts', tenantId, authUserId, branchId, vertical];
  const approvalKey = ['inventory-4b', 'adjustments', tenantId, authUserId, branchId, vertical];
  const auditKey = ['inventory-4b', 'audit', tenantId, authUserId, branchId, vertical, auditPage];

  useEffect(() => {
    setAuditPage(1);
  }, [branchId, vertical]);

  useEffect(() => {
    setActivePanel(initialPanel);
  }, [initialPanel]);

  useEffect(() => {
    setSelectedSessionId('');
    setTransferScope('');
    setAdjustmentScope('');
    setCountDrafts({});
    setCountLineNotes({});
  }, [branchId, vertical]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(null), 4200);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const transfersQuery = useQuery({
    queryKey: transferKey,
    enabled: Boolean(branchId && accessToken),
    queryFn: () =>
      operationRequest<PaginatedResult<TransferRow>>(
        `${basePath}/transfers?${queryParams.toString()}`,
        accessToken,
      ),
  });

  const countsQuery = useQuery({
    queryKey: countKey,
    enabled: Boolean(branchId && accessToken),
    queryFn: () =>
      operationRequest<PaginatedResult<CountSession>>(
        `${basePath}/count-sessions?${queryParams.toString()}`,
        accessToken,
      ),
  });

  const selectedSession = countsQuery.data?.items.find((item) => item.id === selectedSessionId);
  const linesQuery = useQuery({
    queryKey: ['inventory-4b', 'count-lines', tenantId, authUserId, selectedSessionId],
    enabled: Boolean(selectedSessionId && branchId && accessToken),
    queryFn: () =>
      operationRequest<CountLine[]>(
        `${basePath}/count-sessions/${selectedSessionId}/lines`,
        accessToken,
      ),
  });

  const pendingQuery = useQuery({
    queryKey: approvalKey,
    enabled: Boolean(branchId && accessToken),
    queryFn: () =>
      operationRequest<PaginatedResult<AdjustmentRequest>>(
        `${basePath}/adjustment-requests?${queryParams.toString()}&status=pending`,
        accessToken,
      ),
  });

  const submittedCounts = (countsQuery.data?.items ?? []).filter(
    (session) => session.status === 'submitted',
  );

  const auditQuery = useQuery({
    queryKey: auditKey,
    enabled: Boolean(branchId && accessToken),
    queryFn: () =>
      operationRequest<PaginatedResult<AuditEvent>>(
        `${basePath}/audit?${queryParams.toString()}&page=${auditPage}&pageSize=20`,
        accessToken,
      ),
  });

  // Product selectors must not inherit the stock screen's search/low-stock filters or 50-item page.
  const stockOptionsKey = [
    'inventory-4b',
    'stock-options',
    tenantId,
    authUserId,
    branchId,
    vertical,
  ] as const;
  const stockOptionsQuery = useInfiniteQuery({
    queryKey: stockOptionsKey,
    enabled: Boolean(branchId && accessToken),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ branchId, vertical, limit: '100' });
      if (pageParam) params.set('cursor', pageParam);
      return operationRequest<StockOptionsPage>(
        `${basePath}/stock?${params.toString()}`,
        accessToken,
      );
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
  const stockOptions = stockOptionsQuery.data?.pages.flatMap((page) => page.items) ?? [];

  async function refreshRelated() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: transferKey }),
      queryClient.invalidateQueries({ queryKey: countKey }),
      queryClient.invalidateQueries({ queryKey: approvalKey }),
      queryClient.invalidateQueries({ queryKey: auditKey }),
      queryClient.invalidateQueries({ queryKey: stockOptionsKey }),
      queryClient.invalidateQueries({
        queryKey: ['inventory-4b', 'count-lines', tenantId, authUserId],
      }),
    ]);
    onInventoryChanged();
  }

  const createTransfer = useMutation({
    mutationFn: (payload: {
      fromBranchId: string;
      toBranchId: string;
      vertical: Vertical;
      productId: string;
      variantId: string | null;
      quantity: number;
      idempotencyKey: string;
      notes?: string;
    }) =>
      operationRequest(`${basePath}/transfers`, accessToken, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: async () => {
      setNotice('تم تسجيل التحويل وتحديث رصيد الفرعين ذريًا.');
      setTransferQuantity('1');
      setTransferNotes('');
      await refreshRelated();
    },
  });

  const createCount = useMutation({
    mutationFn: () =>
      operationRequest<CountSession>(`${basePath}/count-sessions`, accessToken, {
        method: 'POST',
        body: JSON.stringify({
          branchId,
          vertical,
          idempotencyKey: newKey(),
          notes: countNotes || undefined,
        }),
      }),
    onSuccess: async (session) => {
      setNotice('تم إنشاء جلسة الجرد وحفظ لقطة الرصيد الحالية.');
      setSelectedSessionId(session.id);
      setCountNotes('');
      await refreshRelated();
    },
  });

  const saveCountLine = useMutation({
    mutationFn: ({
      lineId,
      countedQuantity,
      notes,
    }: {
      lineId: string;
      countedQuantity: number;
      notes?: string;
    }) =>
      operationRequest(
        `${basePath}/count-sessions/${selectedSessionId}/lines/${lineId}`,
        accessToken,
        {
          method: 'PATCH',
          body: JSON.stringify({ countedQuantity, notes }),
        },
      ),
    onSuccess: async () => {
      setNotice('تم حفظ الكمية الفعلية.');
      await queryClient.invalidateQueries({
        queryKey: ['inventory-4b', 'count-lines', tenantId, authUserId, selectedSessionId],
      });
      await queryClient.invalidateQueries({ queryKey: countKey });
    },
  });

  const submitCount = useMutation({
    mutationFn: (sessionId: string) =>
      operationRequest(`${basePath}/count-sessions/${sessionId}/submit`, accessToken, {
        method: 'POST',
      }),
    onSuccess: async () => {
      setNotice('تم إرسال الجرد للمراجعة والاعتماد.');
      await refreshRelated();
    },
  });

  const reviewCount = useMutation({
    mutationFn: ({ sessionId, decision }: { sessionId: string; decision: Decision }) =>
      operationRequest(`${basePath}/count-sessions/${sessionId}/review`, accessToken, {
        method: 'POST',
        body: JSON.stringify({ decision, reviewNote: reviewNotes[sessionId] || undefined }),
      }),
    onSuccess: async (_data, variables) => {
      setNotice(
        variables.decision === 'approve'
          ? 'تم اعتماد الجرد وتسوية الفروقات.'
          : 'تم رفض الجرد وإعادته لمقدمه.',
      );
      await refreshRelated();
    },
  });

  const createAdjustment = useMutation({
    mutationFn: (payload: {
      branchId: string;
      vertical: Vertical;
      productId: string;
      variantId: string | null;
      direction: 'in' | 'out';
      quantity: number;
      reason: string;
      idempotencyKey: string;
    }) =>
      operationRequest(`${basePath}/adjustment-requests`, accessToken, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: async () => {
      setNotice('تم إرسال طلب التسوية للموافقة. لم يتغير الرصيد بعد.');
      setAdjustmentReason('');
      setAdjustmentQuantity('1');
      await refreshRelated();
    },
  });

  const reviewAdjustment = useMutation({
    mutationFn: ({ requestId, decision }: { requestId: string; decision: Decision }) =>
      operationRequest(`${basePath}/adjustment-requests/${requestId}/review`, accessToken, {
        method: 'POST',
        body: JSON.stringify({ decision, reviewNote: reviewNotes[requestId] || undefined }),
      }),
    onSuccess: async (_data, variables) => {
      setNotice(
        variables.decision === 'approve'
          ? 'تم اعتماد التسوية وتطبيقها على الرصيد.'
          : 'تم رفض طلب التسوية.',
      );
      await refreshRelated();
    },
  });

  function submitTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const item = stockOptions.find(
      (candidate) => `${candidate.productId}:${candidate.variantId ?? ''}` === transferScope,
    );
    if (!item || !destinationBranchId) return;
    const quantity = Number(transferQuantity);
    if (
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity > item.quantityOnHand ||
      !Number.isInteger(quantity * 1000)
    ) {
      setNotice(
        'راجع كمية التحويل؛ يجب أن تكون موجبة ولا تتجاوز رصيد الفرع وبحد أقصى 3 خانات عشرية.',
      );
      return;
    }
    createTransfer.mutate({
      fromBranchId: branchId,
      toBranchId: destinationBranchId,
      vertical,
      productId: item.productId,
      variantId: item.variantId,
      quantity,
      idempotencyKey: newKey(),
      notes: transferNotes.trim() || undefined,
    });
  }

  function saveLine(line: CountLine) {
    const raw =
      countDrafts[line.id] ?? (line.counted_quantity === null ? '' : String(line.counted_quantity));
    const value = Number(raw);
    if (
      raw.trim() === '' ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > 1_000_000_000 ||
      !Number.isInteger(value * 1000)
    ) {
      setNotice('أدخل كمية فعلية صحيحة (صفر أو أكثر وبحد أقصى 3 خانات عشرية).');
      return;
    }
    saveCountLine.mutate({
      lineId: line.id,
      countedQuantity: value,
      notes: countLineNotes[line.id],
    });
  }

  function downloadCsv() {
    const query = new URLSearchParams({ branchId, vertical, limit: '100' });
    const url = `${basePath}/movements/export?${query.toString()}`;
    void fetch(`${API_BASE_URL}${url}`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'text/csv' },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('تعذر تصدير سجل الحركات.');
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = 'inventory-movements.csv';
        anchor.click();
        URL.revokeObjectURL(objectUrl);
      })
      .catch((error: unknown) =>
        setNotice(error instanceof Error ? error.message : 'تعذر التصدير.'),
      );
  }

  const errorMessage =
    createTransfer.error?.message ??
    createCount.error?.message ??
    saveCountLine.error?.message ??
    submitCount.error?.message ??
    reviewCount.error?.message ??
    reviewAdjustment.error?.message ??
    createAdjustment.error?.message;

  return (
    <section
      className="inventory-operations"
      aria-label={t('عمليات المخزون المتقدمة')}
      dir={direction}
    >
      <div className="inventory-operations-heading">
        <div>
          <span className="inventory-eyebrow">{t('المرحلة 4B')}</span>
          <h2>
            {activePanel === 'adjustments'
              ? t('إدارة تسويات المخزون')
              : t('التحويلات والجرد والمراجعة')}
          </h2>
          <p>
            {activePanel === 'adjustments'
              ? t('أنشئ طلبات التسوية وتابع الموافقات المعلقة دون تغيير الرصيد قبل الاعتماد.')
              : t('تُسجّل كل عملية في سجل المخزون مع تحقق الصلاحيات ومنع تكرار التنفيذ.')}
          </p>
        </div>
        {activePanel !== 'adjustments' && (
          <button type="button" className="inventory-secondary-button" onClick={downloadCsv}>
            {t('تصدير آخر 100 حركة CSV')}
          </button>
        )}
      </div>

      {activePanel !== 'adjustments' && (
        <div
          className="inventory-operation-tabs"
          role="tablist"
          aria-orientation="horizontal"
          aria-label={t('التحويلات والجرد والمراجعة')}
          onKeyDown={(event) => {
            const tabs = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>(
                '[role="tab"]:not(:disabled)',
              ),
            );
            const currentIndex = tabs.indexOf(document.activeElement as HTMLButtonElement);
            if (currentIndex < 0) return;

            let nextIndex: number | null = null;
            if (event.key === 'Home') nextIndex = 0;
            else if (event.key === 'End') nextIndex = tabs.length - 1;
            else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
              const step = (event.key === 'ArrowRight') === (direction === 'rtl') ? -1 : 1;
              nextIndex = (currentIndex + step + tabs.length) % tabs.length;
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
            id="inventory-operation-tab-transfers"
            aria-controls="inventory-operation-panel-transfers"
            tabIndex={activePanel === 'transfers' ? 0 : -1}
            aria-selected={activePanel === 'transfers'}
            onClick={() => setActivePanel('transfers')}
          >
            <ArrowLeftRight size={16} /> {t('التحويلات')}
          </button>
          <button
            type="button"
            role="tab"
            id="inventory-operation-tab-counts"
            aria-controls="inventory-operation-panel-counts"
            tabIndex={activePanel === 'counts' ? 0 : -1}
            aria-selected={activePanel === 'counts'}
            onClick={() => setActivePanel('counts')}
          >
            <ClipboardCheck size={16} /> {t('الجرد الفعلي')}
          </button>
          <button
            type="button"
            role="tab"
            id="inventory-operation-tab-approvals"
            aria-controls="inventory-operation-panel-approvals"
            tabIndex={activePanel === 'approvals' ? 0 : -1}
            aria-selected={activePanel === 'approvals'}
            onClick={() => setActivePanel('approvals')}
          >
            <ShieldCheck size={16} /> {t('طلبات الاعتماد')}
            {submittedCounts.length > 0 && <span>{submittedCounts.length}</span>}
          </button>
          <button
            type="button"
            role="tab"
            id="inventory-operation-tab-audit"
            aria-controls="inventory-operation-panel-audit"
            tabIndex={activePanel === 'audit' ? 0 : -1}
            aria-selected={activePanel === 'audit'}
            onClick={() => setActivePanel('audit')}
          >
            <FileClock size={16} /> {t('سجل العمليات')}
          </button>
        </div>
      )}

      {notice && (
        <p className="inventory-success inventory-toast" role="status" aria-live="polite">
          {t(notice)}
        </p>
      )}
      {errorMessage && (
        <p className="inventory-error inventory-toast error" role="alert" aria-live="assertive">
          {t(errorMessage)}
        </p>
      )}

      {activePanel === 'transfers' && (
        <div
          id="inventory-operation-panel-transfers"
          role="tabpanel"
          aria-labelledby="inventory-operation-tab-transfers"
          tabIndex={0}
        >
          <div className="inventory-operation-content">
            {canManage && (
              <form className="inventory-operation-form" onSubmit={submitTransfer}>
                <div>
                  <h3>{t('إنشاء تحويل بين الفروع')}</h3>
                  <p>
                    {t('يتم تسجيل الخصم من الفرع المصدر والإضافة للفرع المستلم في معاملة واحدة.')}
                  </p>
                </div>
                <label>
                  {t('الصنف / الصنف الفرعي')}
                  <select
                    required
                    value={transferScope}
                    onChange={(event) => setTransferScope(event.target.value)}
                  >
                    <option value="">{t('اختر صنفًا من مخزون الفرع الحالي')}</option>
                    {stockOptions.map((item) => (
                      <option
                        key={`${item.productId}:${item.variantId ?? ''}`}
                        value={`${item.productId}:${item.variantId ?? ''}`}
                      >
                        {item.name} · {t('المتاح')} {formatQty(item.quantityOnHand, locale)}
                      </option>
                    ))}
                  </select>
                </label>
                {stockOptionsQuery.isPending && (
                  <p className="inventory-empty">{t('جارٍ تحميل أصناف الفرع...')}</p>
                )}
                {stockOptionsQuery.isError && (
                  <div className="inventory-error inventory-query-error" role="alert">
                    <span>{t(stockOptionsQuery.error.message)}</span>
                    <button
                      type="button"
                      className="inventory-secondary-button"
                      onClick={() =>
                        void (stockOptionsQuery.isFetchNextPageError
                          ? stockOptionsQuery.fetchNextPage()
                          : stockOptionsQuery.refetch())
                      }
                      disabled={stockOptionsQuery.isFetching}
                    >
                      {stockOptionsQuery.isFetching ? t('جارٍ التحميل...') : t('إعادة المحاولة')}
                    </button>
                  </div>
                )}
                {stockOptionsQuery.hasNextPage && !stockOptionsQuery.isError && (
                  <button
                    type="button"
                    className="inventory-secondary-button"
                    onClick={() => void stockOptionsQuery.fetchNextPage()}
                    disabled={stockOptionsQuery.isFetchingNextPage}
                  >
                    {stockOptionsQuery.isFetchingNextPage
                      ? t('جارٍ تحميل الأصناف...')
                      : t('تحميل المزيد من الأصناف')}
                  </button>
                )}
                {!stockOptionsQuery.isPending &&
                  !stockOptionsQuery.isError &&
                  stockOptions.length === 0 && (
                    <p className="inventory-empty">
                      {t('لا توجد أصناف مخزنية متاحة في هذا الفرع.')}
                    </p>
                  )}
                <label>
                  {t('الفرع المستلم')}
                  <select
                    required
                    value={destinationBranchId}
                    onChange={(event) => setDestinationBranchId(event.target.value)}
                  >
                    <option value="">{t('اختر الفرع المستلم')}</option>
                    {branches
                      .filter((branch) => branch.id !== branchId)
                      .map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name} · {branch.code}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  {t('الكمية')}
                  <input
                    type="number"
                    required
                    min="0.001"
                    step="0.001"
                    value={transferQuantity}
                    onChange={(event) => setTransferQuantity(event.target.value)}
                    dir="ltr"
                  />
                </label>
                <label>
                  {t('ملاحظات التحويل')}
                  <input
                    value={transferNotes}
                    maxLength={500}
                    onChange={(event) => setTransferNotes(event.target.value)}
                    placeholder={t('رقم إذن التحويل أو ملاحظات...')}
                  />
                </label>
                <button
                  className="inventory-primary-button"
                  type="submit"
                  disabled={
                    !canManage || createTransfer.isPending || !transferScope || !destinationBranchId
                  }
                >
                  {createTransfer.isPending ? t('جارٍ تسجيل التحويل...') : t('تأكيد التحويل الذري')}
                </button>
              </form>
            )}

            <div className="inventory-operation-list">
              <div className="inventory-panel-header">
                <div>
                  <h3>{t('آخر التحويلات')}</h3>
                  <p>{t('التحويلات التي يكون الفرع الحالي مصدرًا أو مستلمًا فيها')}</p>
                </div>
              </div>
              {transfersQuery.isPending && (
                <p className="inventory-empty">{t('جارٍ تحميل التحويلات...')}</p>
              )}
              {transfersQuery.isError && (
                <div className="inventory-error inventory-query-error" role="alert">
                  <span>{transfersQuery.error.message}</span>
                  <button
                    type="button"
                    className="inventory-secondary-button"
                    onClick={() => void transfersQuery.refetch()}
                    disabled={transfersQuery.isFetching}
                  >
                    {transfersQuery.isFetching ? t('جارٍ التحميل...') : t('إعادة المحاولة')}
                  </button>
                </div>
              )}
              {(transfersQuery.data?.items ?? []).map((transfer) => (
                <div className="inventory-operation-row" key={transfer.id}>
                  <div>
                    <strong>
                      {transfer.product?.name ?? t('منتج')}
                      {transfer.variant?.name ? ` — ${transfer.variant.name}` : ''}
                    </strong>
                    <span>
                      {transfer.from_branch?.name ?? t('فرع المصدر')} ←{' '}
                      {transfer.to_branch?.name ?? t('فرع الاستلام')}
                    </span>
                    <small>
                      {formatMoment(transfer.created_at, locale)}
                      {transfer.notes ? ` · ${transfer.notes}` : ''}
                    </small>
                  </div>
                  <strong>{formatQty(transfer.quantity, locale)}</strong>
                </div>
              ))}
              {!transfersQuery.isPending &&
                !transfersQuery.isError &&
                (transfersQuery.data?.items.length ?? 0) === 0 && (
                  <p className="inventory-empty">{t('لا توجد تحويلات مسجلة لهذا الفرع.')}</p>
                )}
            </div>
          </div>
        </div>
      )}

      {activePanel === 'counts' && (
        <div
          id="inventory-operation-panel-counts"
          role="tabpanel"
          aria-labelledby="inventory-operation-tab-counts"
          tabIndex={0}
        >
          <div className="inventory-operation-content inventory-count-layout">
            <div className="inventory-operation-list">
              <div className="inventory-panel-header">
                <div>
                  <h3>{t('جلسات الجرد')}</h3>
                  <p>{t('كل جلسة تبدأ بلقطة ثابتة للمخزون الحالي')}</p>
                </div>
                {canManage && (
                  <button
                    className="inventory-primary-button compact"
                    type="button"
                    onClick={() => createCount.mutate()}
                    disabled={createCount.isPending || !branchId}
                  >
                    {createCount.isPending ? t('جارٍ الإنشاء...') : t('بدء جلسة جرد')}
                  </button>
                )}
              </div>
              {canManage && (
                <label>
                  {t('ملاحظات الجلسة')}
                  <input
                    value={countNotes}
                    maxLength={500}
                    onChange={(event) => setCountNotes(event.target.value)}
                    placeholder={t('سبب الجرد أو رقم أمر الجرد...')}
                  />
                </label>
              )}
              {countsQuery.isPending && (
                <p className="inventory-empty">{t('جارٍ تحميل جلسات الجرد...')}</p>
              )}
              {countsQuery.isError && (
                <div className="inventory-error inventory-query-error" role="alert">
                  <span>{countsQuery.error.message}</span>
                  <button
                    type="button"
                    className="inventory-secondary-button"
                    onClick={() => void countsQuery.refetch()}
                    disabled={countsQuery.isFetching}
                  >
                    {countsQuery.isFetching ? t('جارٍ التحميل...') : t('إعادة المحاولة')}
                  </button>
                </div>
              )}
              {(countsQuery.data?.items ?? []).map((session) => (
                <button
                  className={`inventory-session-row${selectedSessionId === session.id ? ' active' : ''}`}
                  type="button"
                  key={session.id}
                  onClick={() => setSelectedSessionId(session.id)}
                >
                  <span>
                    <strong>{formatMoment(session.created_at, locale)}</strong>
                    <small>
                      {session.countedLineCount} / {session.lineCount} {t('بند تم حصره')}
                    </small>
                  </span>
                  <span className={`inventory-status ${session.status}`}>
                    {statusLabel(session.status, t)}
                  </span>
                </button>
              ))}
              {!countsQuery.isPending &&
                !countsQuery.isError &&
                (countsQuery.data?.items.length ?? 0) === 0 && (
                  <p className="inventory-empty">{t('لا توجد جلسات جرد مسجلة.')}</p>
                )}
            </div>

            <div className="inventory-operation-list">
              <div className="inventory-panel-header">
                <div>
                  <h3>{t('بنود الجلسة')}</h3>
                  <p>
                    {selectedSession
                      ? `${t('لقطة الرصيد:')} ${formatMoment(selectedSession.snapshot_at, locale)}`
                      : t('اختر جلسة جرد لعرض الأصناف')}
                  </p>
                </div>
              </div>
              {selectedSession && (
                <div className="inventory-count-lines">
                  {linesQuery.isPending && (
                    <p className="inventory-empty">{t('جارٍ تحميل البنود...')}</p>
                  )}
                  {linesQuery.isError && (
                    <div className="inventory-error inventory-query-error" role="alert">
                      <span>{linesQuery.error.message}</span>
                      <button
                        type="button"
                        className="inventory-secondary-button"
                        onClick={() => void linesQuery.refetch()}
                        disabled={linesQuery.isFetching}
                      >
                        {linesQuery.isFetching ? t('جارٍ التحميل...') : t('إعادة المحاولة')}
                      </button>
                    </div>
                  )}
                  {(linesQuery.data ?? []).map((line) => {
                    const locked =
                      selectedSession.status !== 'draft' && selectedSession.status !== 'rejected';
                    const countedValue =
                      countDrafts[line.id] ??
                      (line.counted_quantity === null ? '' : String(line.counted_quantity));
                    return (
                      <div className="inventory-count-line" key={line.id}>
                        <div>
                          <strong>
                            {line.product?.name ?? t('منتج')}
                            {line.variant?.name ? ` — ${line.variant.name}` : ''}
                          </strong>
                          <small>
                            {t('رصيد اللقطة:')} {formatQty(line.snapshot_quantity, locale)}{' '}
                            {line.product?.unit_code ?? ''}
                          </small>
                        </div>
                        <label>
                          {t('الكمية الفعلية')}
                          <input
                            type="number"
                            min="0"
                            max="1000000000"
                            step="0.001"
                            disabled={locked || !canManage}
                            value={countedValue}
                            onChange={(event) =>
                              setCountDrafts((previous) => ({
                                ...previous,
                                [line.id]: event.target.value,
                              }))
                            }
                            dir="ltr"
                          />
                        </label>
                        {!locked && canManage && (
                          <button
                            type="button"
                            className="inventory-secondary-button"
                            onClick={() => saveLine(line)}
                            disabled={saveCountLine.isPending}
                          >
                            {t('حفظ')}
                          </button>
                        )}
                        {!locked && canManage && (
                          <input
                            aria-label={`ملاحظات ${line.product?.name ?? 'الصنف'}`}
                            className="inventory-count-note"
                            placeholder={t('ملاحظة اختيارية')}
                            value={countLineNotes[line.id] ?? ''}
                            onChange={(event) =>
                              setCountLineNotes((previous) => ({
                                ...previous,
                                [line.id]: event.target.value,
                              }))
                            }
                          />
                        )}
                      </div>
                    );
                  })}
                  {canManage && selectedSession.status === 'draft' && (
                    <button
                      className="inventory-primary-button"
                      type="button"
                      onClick={() => submitCount.mutate(selectedSession.id)}
                      disabled={
                        submitCount.isPending ||
                        selectedSession.countedLineCount !== selectedSession.lineCount
                      }
                    >
                      {submitCount.isPending ? t('جارٍ الإرسال...') : t('إرسال الجرد للمراجعة')}
                    </button>
                  )}
                  {selectedSession.review_note && (
                    <p className="inventory-review-note">
                      {t('ملاحظة المراجع:')} {selectedSession.review_note}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activePanel === 'adjustments' && (
        <div className="inventory-adjustment-workspace">
          <section
            className="inventory-operation-list inventory-adjustment-queue"
            aria-labelledby="pending-adjustments-title"
          >
            <div className="inventory-panel-header">
              <div>
                <h3 id="pending-adjustments-title">{t('طلبات التسوية المعلقة')}</h3>
                <p>{t('الطلبات التي تنتظر مراجعة مستخدم مخوّل للفرع الحالي')}</p>
              </div>
              <span className="inventory-count-badge">
                {pendingQuery.isPending || pendingQuery.isError
                  ? '—'
                  : (pendingQuery.data?.total ?? 0)}
              </span>
            </div>
            {pendingQuery.isPending && (
              <p className="inventory-empty">{t('جارٍ تحميل الطلبات...')}</p>
            )}
            {pendingQuery.isError && (
              <p className="inventory-error" role="alert">
                {pendingQuery.error.message}
              </p>
            )}
            {(pendingQuery.data?.items ?? []).map((request) => {
              const isRequester = request.requested_by === authUserId;
              const delta = Number(request.quantity_delta);
              return (
                <article className="inventory-adjustment-queue-card" key={request.id}>
                  <div className="inventory-adjustment-queue-top">
                    <div>
                      <strong>
                        {request.product?.name ?? t('منتج')}
                        {request.variant?.name ? ` — ${request.variant.name}` : ''}
                      </strong>
                      <small>
                        {request.product?.sku ?? t('بدون كود')} ·{' '}
                        {formatMoment(request.created_at, locale)}
                      </small>
                    </div>
                    <span
                      className={`inventory-adjustment-delta ${delta >= 0 ? 'increase' : 'decrease'}`}
                    >
                      {delta > 0 ? '+' : ''}
                      {formatQty(delta, locale)}
                    </span>
                  </div>
                  <p className="inventory-adjustment-reason">{request.reason}</p>
                  <div className="inventory-adjustment-meta">
                    <span className="inventory-status pending">{t('بانتظار الموافقة')}</span>
                    {isRequester && (
                      <span className="inventory-requester-warning">
                        {t('أنت مقدم الطلب — لا يمكنك اعتماده بنفسك')}
                      </span>
                    )}
                  </div>
                  {canApprove && !isRequester && (
                    <div className="inventory-adjustment-review">
                      <input
                        aria-label={`${t('ملاحظة مراجعة الطلب')} ${request.id.slice(0, 8)}`}
                        placeholder={t('ملاحظة المراجع (اختياري)')}
                        value={reviewNotes[request.id] ?? ''}
                        onChange={(event) =>
                          setReviewNotes((previous) => ({
                            ...previous,
                            [request.id]: event.target.value,
                          }))
                        }
                      />
                      <div className="inventory-adjustment-review-actions">
                        <button
                          type="button"
                          className="inventory-approve-button"
                          onClick={() =>
                            reviewAdjustment.mutate({ requestId: request.id, decision: 'approve' })
                          }
                          disabled={reviewAdjustment.isPending}
                        >
                          {t('اعتماد')}
                        </button>
                        <button
                          type="button"
                          className="inventory-reject-button"
                          onClick={() =>
                            reviewAdjustment.mutate({ requestId: request.id, decision: 'reject' })
                          }
                          disabled={reviewAdjustment.isPending}
                        >
                          {t('رفض')}
                        </button>
                      </div>
                    </div>
                  )}
                  {!canApprove && (
                    <p className="inventory-readonly compact">
                      {t('لا تملك صلاحية اعتماد طلبات هذا الفرع.')}
                    </p>
                  )}
                </article>
              );
            })}
            {!pendingQuery.isPending &&
              !pendingQuery.isError &&
              (pendingQuery.data?.items.length ?? 0) === 0 && (
                <div className="inventory-adjustment-empty">
                  <ShieldCheck size={25} />
                  <strong>{t('لا توجد طلبات معلقة')}</strong>
                  <span>{t('ستظهر طلبات التسوية هنا بمجرد إرسالها للمراجعة.')}</span>
                </div>
              )}
          </section>

          <section className="inventory-operation-list inventory-adjustment-create">
            <div className="inventory-panel-header">
              <div>
                <h3>{t('إنشاء طلب تسوية')}</h3>
                <p>{t('أرسل طلبًا لإضافة كمية أو خصمها بعد توضيح السبب')}</p>
              </div>
              <div className="inventory-panel-icon">
                <ClipboardCheck size={19} />
              </div>
            </div>
            {!canManage && (
              <p className="inventory-readonly">
                {t('تسجيل طلب التسوية متاح للمالك والمدير ومسؤول المخزون.')}
              </p>
            )}
            {canManage && (
              <form
                className="inventory-adjustment-request-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const item = stockOptions.find(
                    (candidate) =>
                      `${candidate.productId}:${candidate.variantId ?? ''}` === adjustmentScope,
                  );
                  const quantity = Number(adjustmentQuantity);
                  if (
                    !item ||
                    !adjustmentReason.trim() ||
                    !Number.isFinite(quantity) ||
                    quantity <= 0 ||
                    !Number.isInteger(quantity * 1000)
                  ) {
                    setNotice('اختر صنفًا وأدخل كمية صحيحة وسببًا واضحًا للتسوية.');
                    return;
                  }
                  createAdjustment.mutate({
                    branchId,
                    vertical,
                    productId: item.productId,
                    variantId: item.variantId,
                    direction: adjustmentDirection,
                    quantity,
                    reason: adjustmentReason.trim(),
                    idempotencyKey: newKey(),
                  });
                }}
              >
                <label>
                  {t('الصنف')}
                  <select
                    required
                    value={adjustmentScope}
                    onChange={(event) => setAdjustmentScope(event.target.value)}
                  >
                    <option value="">{t('اختر الصنف')}</option>
                    {stockOptions.map((item) => (
                      <option
                        key={`${item.productId}:${item.variantId ?? ''}`}
                        value={`${item.productId}:${item.variantId ?? ''}`}
                      >
                        {item.name} · {t('المتاح')} {formatQty(item.quantityOnHand, locale)}{' '}
                        {item.unitCode}
                      </option>
                    ))}
                  </select>
                </label>
                {stockOptionsQuery.isPending && (
                  <p className="inventory-empty">{t('جارٍ تحميل أصناف الفرع...')}</p>
                )}
                {stockOptionsQuery.isError && (
                  <div className="inventory-error inventory-query-error" role="alert">
                    <span>{t(stockOptionsQuery.error.message)}</span>
                    <button
                      type="button"
                      className="inventory-secondary-button"
                      onClick={() =>
                        void (stockOptionsQuery.isFetchNextPageError
                          ? stockOptionsQuery.fetchNextPage()
                          : stockOptionsQuery.refetch())
                      }
                      disabled={stockOptionsQuery.isFetching}
                    >
                      {stockOptionsQuery.isFetching ? t('جارٍ التحميل...') : t('إعادة المحاولة')}
                    </button>
                  </div>
                )}
                {stockOptionsQuery.hasNextPage && !stockOptionsQuery.isError && (
                  <button
                    type="button"
                    className="inventory-secondary-button"
                    onClick={() => void stockOptionsQuery.fetchNextPage()}
                    disabled={stockOptionsQuery.isFetchingNextPage}
                  >
                    {stockOptionsQuery.isFetchingNextPage
                      ? t('جارٍ تحميل الأصناف...')
                      : t('تحميل المزيد من الأصناف')}
                  </button>
                )}
                <div className="inventory-adjustment-form-grid">
                  <label>
                    {t('نوع التسوية')}
                    <select
                      value={adjustmentDirection}
                      onChange={(event) =>
                        setAdjustmentDirection(event.target.value as 'in' | 'out')
                      }
                    >
                      <option value="in">{t('إضافة للمخزون')}</option>
                      <option value="out">{t('خصم من المخزون')}</option>
                    </select>
                  </label>
                  <label>
                    {t('الكمية')}
                    <input
                      type="number"
                      min="0.001"
                      step="0.001"
                      value={adjustmentQuantity}
                      onChange={(event) => setAdjustmentQuantity(event.target.value)}
                      required
                      dir="ltr"
                    />
                  </label>
                </div>
                <label>
                  {t('سبب التسوية')}
                  <textarea
                    value={adjustmentReason}
                    onChange={(event) => setAdjustmentReason(event.target.value)}
                    minLength={3}
                    maxLength={500}
                    required
                    placeholder={t('اكتب سببًا واضحًا للتسوية...')}
                    rows={3}
                  />
                </label>
                <div className="inventory-adjustment-policy">
                  <ShieldCheck size={16} />
                  <span>
                    {t(
                      'لن يتغير الرصيد إلا بعد اعتماد الطلب من مستخدم مخوّل، ولا يمكن لمقدم الطلب اعتماد طلبه بنفسه.',
                    )}
                  </span>
                </div>
                <button
                  className="inventory-primary-button"
                  type="submit"
                  disabled={createAdjustment.isPending || !branchId || !stockOptions.length}
                >
                  {createAdjustment.isPending ? t('جارٍ إرسال الطلب...') : t('إرسال طلب التسوية')}
                </button>
              </form>
            )}
          </section>
        </div>
      )}

      {activePanel === 'approvals' && (
        <div
          id="inventory-operation-panel-approvals"
          role="tabpanel"
          aria-labelledby="inventory-operation-tab-approvals"
          tabIndex={0}
        >
          <div className="inventory-operation-content">
            {!canApprove && (
              <p className="inventory-readonly">
                {t('جلسات الجرد معروضة للمراجعة. الاعتماد متاح للمستخدمين المخوّلين على الفرع.')}
              </p>
            )}
            <div className="inventory-operation-list">
              <div className="inventory-panel-header">
                <div>
                  <h3>{t('جلسات الجرد المرسلة')}</h3>
                  <p>{t('اعتماد الجرد ينفذ كل فروقات الرصيد داخل معاملة واحدة')}</p>
                </div>
              </div>
              {countsQuery.isPending && (
                <p className="inventory-empty">{t('جارٍ تحميل جلسات الجرد...')}</p>
              )}
              {countsQuery.isError && (
                <div className="inventory-error inventory-query-error" role="alert">
                  <span>{countsQuery.error.message}</span>
                  <button
                    type="button"
                    className="inventory-secondary-button"
                    onClick={() => void countsQuery.refetch()}
                    disabled={countsQuery.isFetching}
                  >
                    {countsQuery.isFetching ? t('جارٍ التحميل...') : t('إعادة المحاولة')}
                  </button>
                </div>
              )}
              {!countsQuery.isPending &&
                !countsQuery.isError &&
                submittedCounts.map((session) => (
                  <div className="inventory-approval-card" key={session.id}>
                    <div>
                      <strong>
                        {t('جلسة')} {session.id.slice(0, 8)}
                      </strong>
                      <span>
                        {session.countedLineCount} {t('بند')} · {session.lineCount}{' '}
                        {t('إجمالي البنود')}
                      </span>
                      <small>
                        {formatMoment(session.submitted_at ?? session.created_at, locale)}
                      </small>
                    </div>
                    {canApprove && (
                      <div className="inventory-approval-actions">
                        <input
                          placeholder={t('ملاحظة المراجع (اختياري)')}
                          value={reviewNotes[session.id] ?? ''}
                          onChange={(event) =>
                            setReviewNotes((previous) => ({
                              ...previous,
                              [session.id]: event.target.value,
                            }))
                          }
                        />
                        <div className="inventory-adjustment-review-actions">
                          <button
                            type="button"
                            className="inventory-approve-button"
                            onClick={() =>
                              reviewCount.mutate({ sessionId: session.id, decision: 'approve' })
                            }
                            disabled={reviewCount.isPending}
                          >
                            {t('اعتماد وتسوية')}
                          </button>
                          <button
                            type="button"
                            className="inventory-reject-button"
                            onClick={() =>
                              reviewCount.mutate({ sessionId: session.id, decision: 'reject' })
                            }
                            disabled={reviewCount.isPending}
                          >
                            {t('رفض')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              {!countsQuery.isPending && !countsQuery.isError && submittedCounts.length === 0 && (
                <p className="inventory-empty">{t('لا توجد جلسات جرد بانتظار المراجعة.')}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {activePanel === 'audit' && (
        <div
          className="inventory-operation-list"
          id="inventory-operation-panel-audit"
          role="tabpanel"
          aria-labelledby="inventory-operation-tab-audit"
          tabIndex={0}
        >
          <div className="inventory-panel-header">
            <div>
              <h3>{t('سجل العمليات')}</h3>
              <p>{t('العمليات التي تمت على التحويلات والجرد والتسويات لهذا الفرع')}</p>
            </div>
          </div>
          {auditQuery.isPending && (
            <p className="inventory-empty">{t('جارٍ تحميل سجل العمليات...')}</p>
          )}
          {auditQuery.isError && (
            <div className="inventory-error inventory-query-error" role="alert">
              <span>{auditQuery.error.message}</span>
              <button
                type="button"
                className="inventory-secondary-button"
                onClick={() => void auditQuery.refetch()}
                disabled={auditQuery.isFetching}
              >
                {auditQuery.isFetching ? t('جارٍ التحميل...') : t('إعادة المحاولة')}
              </button>
            </div>
          )}
          {(auditQuery.data?.items ?? []).map((event) => {
            const entries = Object.entries(event.metadata ?? {});
            return (
              <article className="inventory-audit-card" key={event.id}>
                <div className="inventory-audit-heading">
                  <div>
                    <strong>{t(auditActionLabel(event.action))}</strong>
                    <span>
                      {t(auditEntityLabels[event.entity_type] ?? event.entity_type)}
                      {' · '}
                      {t('مرجع')} {event.entity_id.slice(0, 8)}
                    </span>
                  </div>
                  <time dateTime={event.created_at}>{formatMoment(event.created_at, locale)}</time>
                </div>
                {entries.length > 0 ? (
                  <dl className="inventory-audit-details">
                    {entries.map(([key, value]) => (
                      <div key={key} className="inventory-audit-detail">
                        <dt>{t(auditMetadataLabels[key] ?? key.replaceAll('_', ' '))}</dt>
                        <dd>{auditValueLabel(value, locale)}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="inventory-empty">{t('لا توجد تفاصيل إضافية لهذه العملية.')}</p>
                )}
              </article>
            );
          })}
          {!auditQuery.isPending &&
            !auditQuery.isError &&
            (auditQuery.data?.items.length ?? 0) === 0 && (
              <p className="inventory-empty">{t('لا توجد عمليات مسجلة لهذا الفرع.')}</p>
            )}
          <div className="inventory-history-footer">
            <span>
              {t('صفحة')}{' '}
              {auditQuery.isPending || auditQuery.isError
                ? '—'
                : (auditQuery.data?.page ?? auditPage)}{' '}
              · {t('إجمالي السجلات')}:{' '}
              {auditQuery.isPending || auditQuery.isError ? '—' : (auditQuery.data?.total ?? 0)}
            </span>
            <div className="inventory-pagination">
              <button
                className="inventory-secondary-button"
                type="button"
                onClick={() => setAuditPage((page) => Math.max(1, page - 1))}
                disabled={auditPage <= 1 || auditQuery.isFetching}
              >
                {t('السابق')}
              </button>
              <button
                className="inventory-secondary-button"
                type="button"
                onClick={() => setAuditPage((page) => page + 1)}
                disabled={auditQuery.isFetching || !auditQuery.data?.hasMore}
              >
                {t('التالي')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
