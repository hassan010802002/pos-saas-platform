import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, ClipboardCheck, FileClock, ShieldCheck } from 'lucide-react';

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
  stockItems: OperationStockItem[];
  canManage: boolean;
  canApprove: boolean;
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

function formatQty(value: number | string): string {
  return new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 3 }).format(Number(value));
}

function formatMoment(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    draft: 'قيد الإدخال',
    submitted: 'بانتظار المراجعة',
    rejected: 'مرفوض — يحتاج تعديلًا',
    reconciled: 'تمت التسوية',
    pending: 'بانتظار الموافقة',
    approved: 'تمت الموافقة',
  };
  return labels[status] ?? status;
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
  stockItems,
  canManage,
  canApprove,
  onInventoryChanged,
}: InventoryOperationsProps) {
  const queryClient = useQueryClient();
  const [activePanel, setActivePanel] = useState<'transfers' | 'counts' | 'approvals' | 'audit'>(
    'transfers',
  );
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
  const queryParams = new URLSearchParams({ branchId, vertical, limit: '20' });
  const transferKey = ['inventory-4b', 'transfers', tenantId, authUserId, branchId, vertical];
  const countKey = ['inventory-4b', 'counts', tenantId, authUserId, branchId, vertical];
  const approvalKey = ['inventory-4b', 'adjustments', tenantId, authUserId, branchId, vertical];
  const auditKey = ['inventory-4b', 'audit', tenantId, authUserId, branchId, vertical];

  useEffect(() => {
    setSelectedSessionId('');
    setTransferScope('');
    setAdjustmentScope('');
    setCountDrafts({});
    setCountLineNotes({});
  }, [branchId, vertical]);

  const transfersQuery = useQuery({
    queryKey: transferKey,
    enabled: Boolean(branchId),
    queryFn: () =>
      operationRequest<PaginatedResult<TransferRow>>(
        `${basePath}/transfers?${queryParams.toString()}`,
        accessToken,
      ),
  });

  const countsQuery = useQuery({
    queryKey: countKey,
    enabled: Boolean(branchId),
    queryFn: () =>
      operationRequest<PaginatedResult<CountSession>>(
        `${basePath}/count-sessions?${queryParams.toString()}`,
        accessToken,
      ),
  });

  const selectedSession = countsQuery.data?.items.find((item) => item.id === selectedSessionId);
  const linesQuery = useQuery({
    queryKey: ['inventory-4b', 'count-lines', tenantId, authUserId, selectedSessionId],
    enabled: Boolean(selectedSessionId),
    queryFn: () =>
      operationRequest<CountLine[]>(
        `${basePath}/count-sessions/${selectedSessionId}/lines`,
        accessToken,
      ),
  });

  const pendingQuery = useQuery({
    queryKey: approvalKey,
    enabled: Boolean(branchId),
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
    enabled: Boolean(branchId),
    queryFn: () =>
      operationRequest<PaginatedResult<AuditEvent>>(
        `${basePath}/audit?${queryParams.toString()}`,
        accessToken,
      ),
  });

  async function refreshRelated() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: transferKey }),
      queryClient.invalidateQueries({ queryKey: countKey }),
      queryClient.invalidateQueries({ queryKey: approvalKey }),
      queryClient.invalidateQueries({ queryKey: auditKey }),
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
    const item = stockItems.find(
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
    <section className="inventory-operations" aria-label="عمليات المخزون المتقدمة">
      <div className="inventory-operations-heading">
        <div>
          <span className="inventory-eyebrow">المرحلة 4B</span>
          <h2>التحويلات والجرد والمراجعة</h2>
          <p>تُسجّل كل عملية في سجل المخزون مع تحقق الصلاحيات ومنع تكرار التنفيذ.</p>
        </div>
        <button type="button" className="inventory-secondary-button" onClick={downloadCsv}>
          تصدير آخر 100 حركة CSV
        </button>
      </div>

      <div className="inventory-operation-tabs" role="tablist" aria-label="عمليات المخزون">
        <button
          type="button"
          role="tab"
          aria-selected={activePanel === 'transfers'}
          onClick={() => setActivePanel('transfers')}
        >
          <ArrowLeftRight size={16} /> التحويلات
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activePanel === 'counts'}
          onClick={() => setActivePanel('counts')}
        >
          <ClipboardCheck size={16} /> الجرد الفعلي
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activePanel === 'approvals'}
          onClick={() => setActivePanel('approvals')}
        >
          <ShieldCheck size={16} /> طلبات الاعتماد
          {(pendingQuery.data?.total ?? 0) + submittedCounts.length > 0 && (
            <span>{(pendingQuery.data?.total ?? 0) + submittedCounts.length}</span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activePanel === 'audit'}
          onClick={() => setActivePanel('audit')}
        >
          <FileClock size={16} /> سجل التدقيق
        </button>
      </div>

      {notice && (
        <p className="inventory-success" role="status">
          {notice}
        </p>
      )}
      {errorMessage && (
        <p className="inventory-error" role="alert">
          {errorMessage}
        </p>
      )}

      {activePanel === 'transfers' && (
        <div className="inventory-operation-content">
          {canManage && (
            <form className="inventory-operation-form" onSubmit={submitTransfer}>
              <div>
                <h3>إنشاء تحويل بين الفروع</h3>
                <p>يتم تسجيل الخصم من الفرع المصدر والإضافة للفرع المستلم في معاملة واحدة.</p>
              </div>
              <label>
                الصنف / الصنف الفرعي
                <select
                  required
                  value={transferScope}
                  onChange={(event) => setTransferScope(event.target.value)}
                >
                  <option value="">اختر صنفًا من مخزون الفرع الحالي</option>
                  {stockItems.map((item) => (
                    <option
                      key={`${item.productId}:${item.variantId ?? ''}`}
                      value={`${item.productId}:${item.variantId ?? ''}`}
                    >
                      {item.name} · المتاح {formatQty(item.quantityOnHand)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                الفرع المستلم
                <select
                  required
                  value={destinationBranchId}
                  onChange={(event) => setDestinationBranchId(event.target.value)}
                >
                  <option value="">اختر الفرع المستلم</option>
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
                الكمية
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
                ملاحظات التحويل
                <input
                  value={transferNotes}
                  maxLength={500}
                  onChange={(event) => setTransferNotes(event.target.value)}
                  placeholder="رقم إذن التحويل أو ملاحظات..."
                />
              </label>
              <button
                className="inventory-primary-button"
                type="submit"
                disabled={
                  !canManage || createTransfer.isPending || !transferScope || !destinationBranchId
                }
              >
                {createTransfer.isPending ? 'جارٍ تسجيل التحويل...' : 'تأكيد التحويل الذري'}
              </button>
            </form>
          )}

          <div className="inventory-operation-list">
            <div className="inventory-panel-header">
              <div>
                <h3>آخر التحويلات</h3>
                <p>التحويلات التي يكون الفرع الحالي مصدرًا أو مستلمًا فيها</p>
              </div>
            </div>
            {transfersQuery.isPending && <p className="inventory-empty">جارٍ تحميل التحويلات...</p>}
            {transfersQuery.isError && (
              <p className="inventory-error" role="alert">
                {transfersQuery.error.message}
              </p>
            )}
            {(transfersQuery.data?.items ?? []).map((transfer) => (
              <div className="inventory-operation-row" key={transfer.id}>
                <div>
                  <strong>
                    {transfer.product?.name ?? 'منتج'}
                    {transfer.variant?.name ? ` — ${transfer.variant.name}` : ''}
                  </strong>
                  <span>
                    {transfer.from_branch?.name ?? 'فرع المصدر'} ←{' '}
                    {transfer.to_branch?.name ?? 'فرع الاستلام'}
                  </span>
                  <small>
                    {formatMoment(transfer.created_at)}
                    {transfer.notes ? ` · ${transfer.notes}` : ''}
                  </small>
                </div>
                <strong>{formatQty(transfer.quantity)}</strong>
              </div>
            ))}
            {!transfersQuery.isPending && (transfersQuery.data?.items.length ?? 0) === 0 && (
              <p className="inventory-empty">لا توجد تحويلات مسجلة لهذا الفرع.</p>
            )}
          </div>
        </div>
      )}

      {activePanel === 'counts' && (
        <div className="inventory-operation-content inventory-count-layout">
          <div className="inventory-operation-list">
            <div className="inventory-panel-header">
              <div>
                <h3>جلسات الجرد</h3>
                <p>كل جلسة تبدأ بلقطة ثابتة للمخزون الحالي</p>
              </div>
              {canManage && (
                <button
                  className="inventory-primary-button compact"
                  type="button"
                  onClick={() => createCount.mutate()}
                  disabled={createCount.isPending || !branchId}
                >
                  {createCount.isPending ? 'جارٍ الإنشاء...' : 'بدء جلسة جرد'}
                </button>
              )}
            </div>
            {canManage && (
              <label>
                ملاحظات الجلسة
                <input
                  value={countNotes}
                  maxLength={500}
                  onChange={(event) => setCountNotes(event.target.value)}
                  placeholder="سبب الجرد أو رقم أمر الجرد..."
                />
              </label>
            )}
            {countsQuery.isPending && <p className="inventory-empty">جارٍ تحميل جلسات الجرد...</p>}
            {(countsQuery.data?.items ?? []).map((session) => (
              <button
                className={`inventory-session-row${selectedSessionId === session.id ? ' active' : ''}`}
                type="button"
                key={session.id}
                onClick={() => setSelectedSessionId(session.id)}
              >
                <span>
                  <strong>{formatMoment(session.created_at)}</strong>
                  <small>
                    {session.countedLineCount} / {session.lineCount} بند تم حصره
                  </small>
                </span>
                <span className={`inventory-status ${session.status}`}>
                  {statusLabel(session.status)}
                </span>
              </button>
            ))}
            {!countsQuery.isPending && (countsQuery.data?.items.length ?? 0) === 0 && (
              <p className="inventory-empty">لا توجد جلسات جرد مسجلة.</p>
            )}
          </div>

          <div className="inventory-operation-list">
            <div className="inventory-panel-header">
              <div>
                <h3>بنود الجلسة</h3>
                <p>
                  {selectedSession
                    ? `لقطة الرصيد: ${formatMoment(selectedSession.snapshot_at)}`
                    : 'اختر جلسة جرد لعرض الأصناف'}
                </p>
              </div>
            </div>
            {selectedSession && (
              <div className="inventory-count-lines">
                {linesQuery.isPending && <p className="inventory-empty">جارٍ تحميل البنود...</p>}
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
                          {line.product?.name ?? 'منتج'}
                          {line.variant?.name ? ` — ${line.variant.name}` : ''}
                        </strong>
                        <small>
                          رصيد اللقطة: {formatQty(line.snapshot_quantity)}{' '}
                          {line.product?.unit_code ?? ''}
                        </small>
                      </div>
                      <label>
                        الكمية الفعلية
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
                          حفظ
                        </button>
                      )}
                      {!locked && canManage && (
                        <input
                          aria-label={`ملاحظات ${line.product?.name ?? 'الصنف'}`}
                          className="inventory-count-note"
                          placeholder="ملاحظة اختيارية"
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
                    {submitCount.isPending ? 'جارٍ الإرسال...' : 'إرسال الجرد للمراجعة'}
                  </button>
                )}
                {selectedSession.review_note && (
                  <p className="inventory-review-note">
                    ملاحظة المراجع: {selectedSession.review_note}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {activePanel === 'approvals' && (
        <div className="inventory-operation-content">
          {!canApprove && (
            <p className="inventory-readonly">
              طلبات الاعتماد معروضة للمراجعة فقط بواسطة المالك أو الأدمن أو مدير الفرع. لا يمكن
              لمقدم الطلب اعتماد طلبه بنفسه.
            </p>
          )}
          <div className="inventory-operation-list">
            <div className="inventory-panel-header">
              <div>
                <h3>طلبات تسوية الأرصدة</h3>
                <p>كل تسوية يدوية تحتاج موافقة مستخدم مخوّل آخر قبل تعديل الرصيد</p>
              </div>
            </div>
            {canManage && (
              <form
                className="inventory-adjustment-request-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const item = stockItems.find(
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
                <h4>طلب تسوية رصيد</h4>
                <p>لن يُعدّل المخزون إلا بعد اعتماد مستخدم آخر مخوّل.</p>
                <label>
                  الصنف
                  <select
                    required
                    value={adjustmentScope}
                    onChange={(event) => setAdjustmentScope(event.target.value)}
                  >
                    <option value="">اختر الصنف</option>
                    {stockItems.map((item) => (
                      <option
                        key={`${item.productId}:${item.variantId ?? ''}`}
                        value={`${item.productId}:${item.variantId ?? ''}`}
                      >
                        {item.name} · {formatQty(item.quantityOnHand)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  نوع التسوية
                  <select
                    value={adjustmentDirection}
                    onChange={(event) => setAdjustmentDirection(event.target.value as 'in' | 'out')}
                  >
                    <option value="in">إضافة</option>
                    <option value="out">خصم</option>
                  </select>
                </label>
                <label>
                  الكمية
                  <input
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={adjustmentQuantity}
                    onChange={(event) => setAdjustmentQuantity(event.target.value)}
                    required
                  />
                </label>
                <label>
                  سبب التسوية
                  <input
                    value={adjustmentReason}
                    onChange={(event) => setAdjustmentReason(event.target.value)}
                    minLength={3}
                    maxLength={500}
                    required
                    placeholder="اذكر سبب طلب التسوية"
                  />
                </label>
                <button
                  className="inventory-primary-button"
                  type="submit"
                  disabled={createAdjustment.isPending || !branchId}
                >
                  {createAdjustment.isPending ? 'جارٍ إرسال الطلب...' : 'إرسال طلب التسوية'}
                </button>
              </form>
            )}
            {pendingQuery.isPending && <p className="inventory-empty">جارٍ تحميل الطلبات...</p>}
            {(pendingQuery.data?.items ?? []).map((request) => (
              <div className="inventory-approval-card" key={request.id}>
                <div>
                  <strong>
                    {request.product?.name ?? 'منتج'}
                    {request.variant?.name ? ` — ${request.variant.name}` : ''}
                  </strong>
                  <span>
                    {formatQty(request.quantity_delta)} · {request.reason}
                  </span>
                  <small>{formatMoment(request.created_at)}</small>
                </div>
                {canApprove && (
                  <div className="inventory-approval-actions">
                    <input
                      placeholder="ملاحظة المراجع (اختياري)"
                      value={reviewNotes[request.id] ?? ''}
                      onChange={(event) =>
                        setReviewNotes((previous) => ({
                          ...previous,
                          [request.id]: event.target.value,
                        }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        reviewAdjustment.mutate({ requestId: request.id, decision: 'approve' })
                      }
                      disabled={reviewAdjustment.isPending}
                    >
                      اعتماد
                    </button>
                    <button
                      type="button"
                      className="danger"
                      onClick={() =>
                        reviewAdjustment.mutate({ requestId: request.id, decision: 'reject' })
                      }
                      disabled={reviewAdjustment.isPending}
                    >
                      رفض
                    </button>
                  </div>
                )}
              </div>
            ))}
            {!pendingQuery.isPending && (pendingQuery.data?.items.length ?? 0) === 0 && (
              <p className="inventory-empty">لا توجد طلبات تسوية معلقة.</p>
            )}
          </div>

          <div className="inventory-operation-list">
            <div className="inventory-panel-header">
              <div>
                <h3>جلسات الجرد المرسلة</h3>
                <p>اعتماد الجرد ينفذ كل فروقات الرصيد داخل معاملة واحدة</p>
              </div>
            </div>
            {submittedCounts.map((session) => (
              <div className="inventory-approval-card" key={session.id}>
                <div>
                  <strong>جلسة {session.id.slice(0, 8)}</strong>
                  <span>
                    {session.countedLineCount} بند · {session.lineCount} إجمالي البنود
                  </span>
                  <small>{formatMoment(session.submitted_at ?? session.created_at)}</small>
                </div>
                {canApprove && (
                  <div className="inventory-approval-actions">
                    <input
                      placeholder="ملاحظة المراجع (اختياري)"
                      value={reviewNotes[session.id] ?? ''}
                      onChange={(event) =>
                        setReviewNotes((previous) => ({
                          ...previous,
                          [session.id]: event.target.value,
                        }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        reviewCount.mutate({ sessionId: session.id, decision: 'approve' })
                      }
                      disabled={reviewCount.isPending}
                    >
                      اعتماد وتسوية
                    </button>
                    <button
                      type="button"
                      className="danger"
                      onClick={() =>
                        reviewCount.mutate({ sessionId: session.id, decision: 'reject' })
                      }
                      disabled={reviewCount.isPending}
                    >
                      رفض
                    </button>
                  </div>
                )}
              </div>
            ))}
            {submittedCounts.length === 0 && (
              <p className="inventory-empty">لا توجد جلسات جرد بانتظار المراجعة.</p>
            )}
          </div>
        </div>
      )}

      {activePanel === 'audit' && (
        <div className="inventory-operation-list">
          <div className="inventory-panel-header">
            <div>
              <h3>سجل التدقيق</h3>
              <p>أحداث التحويلات والجرد واعتماد التسويات لهذا الفرع</p>
            </div>
          </div>
          {auditQuery.isPending && <p className="inventory-empty">جارٍ تحميل سجل التدقيق...</p>}
          {(auditQuery.data?.items ?? []).map((event) => (
            <div className="inventory-operation-row" key={event.id}>
              <div>
                <strong>{event.action}</strong>
                <span>
                  {event.entity_type} · {event.entity_id.slice(0, 8)}
                </span>
                <small>{formatMoment(event.created_at)}</small>
              </div>
              <code>{JSON.stringify(event.metadata)}</code>
            </div>
          ))}
          {!auditQuery.isPending && (auditQuery.data?.items.length ?? 0) === 0 && (
            <p className="inventory-empty">لا توجد أحداث تدقيق لهذا الفرع.</p>
          )}
        </div>
      )}
    </section>
  );
}
