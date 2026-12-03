import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type PropsWithChildren,
} from 'react';
import { useAuth } from '../auth/auth-context';
import { TenantWorkspaceProvider, type TenantMembership } from './tenant-workspace-context';
import './tenant-workspace.css';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:3000/api/v1'
).replace(/\/$/, '');

type Vertical = 'restaurant' | 'retail';
type TenantForm = {
  name: string;
  slug: string;
  branchName: string;
  branchCode: string;
  enabledVerticals: Vertical[];
};

const INITIAL_FORM: TenantForm = {
  name: '',
  slug: '',
  branchName: 'الفرع الرئيسي',
  branchCode: 'MAIN',
  enabledVerticals: ['restaurant'],
};

function isTenantMembershipArray(value: unknown): value is TenantMembership[] {
  if (!Array.isArray(value)) return false;
  return value.every((item) => {
    if (typeof item !== 'object' || item === null) return false;
    const membership = item as Record<string, unknown>;
    if (
      typeof membership.id !== 'string' ||
      typeof membership.tenant_id !== 'string' ||
      typeof membership.role !== 'string' ||
      typeof membership.status !== 'string' ||
      typeof membership.tenant !== 'object' ||
      membership.tenant === null ||
      !Array.isArray(membership.branch_memberships)
    )
      return false;

    const tenant = membership.tenant as Record<string, unknown>;
    const validBranches = (membership.branch_memberships as unknown[]).every((entry) => {
      if (typeof entry !== 'object' || entry === null || !('branch' in entry)) return false;
      const branch = entry.branch;
      if (branch === null) return true;
      if (typeof branch !== 'object') return false;
      const value = branch as Record<string, unknown>;
      return (
        typeof value.id === 'string' &&
        typeof value.code === 'string' &&
        typeof value.name === 'string' &&
        typeof value.timezone === 'string' &&
        typeof value.is_active === 'boolean'
      );
    });
    return (
      validBranches &&
      typeof tenant.id === 'string' &&
      typeof tenant.name === 'string' &&
      typeof tenant.slug === 'string' &&
      typeof tenant.status === 'string' &&
      Array.isArray(tenant.enabled_verticals)
    );
  });
}

function getErrorMessage(body: unknown, fallback: string): string {
  if (typeof body === 'object' && body !== null && 'message' in body) {
    const message = (body as { message?: unknown }).message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message) && message.every((item) => typeof item === 'string'))
      return message.join('، ');
  }
  return fallback;
}

export function TenantWorkspaceGate({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const [memberships, setMemberships] = useState<TenantMembership[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<TenantForm>(INITIAL_FORM);

  const accessToken = session?.access_token;

  const loadMemberships = useCallback(
    async (signal?: AbortSignal) => {
      if (!accessToken) {
        setMemberships([]);
        setSelectedTenantId('');
        setLoading(false);
        return;
      }

      setError(null);
      const response = await fetch(`${API_BASE_URL}/tenants`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
        signal,
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          getErrorMessage(body, 'تعذر تحميل مساحات العمل. تحقق من اتصال API ثم أعد المحاولة.'),
        );
      }
      if (!isTenantMembershipArray(body)) {
        throw new Error('استجابة مساحات العمل من API غير صحيحة.');
      }

      const nextMemberships = body;
      setMemberships(nextMemberships);
      setSelectedTenantId((currentId) =>
        nextMemberships.some((item) => item.tenant?.id === currentId)
          ? currentId
          : (nextMemberships[0]?.tenant?.id ?? ''),
      );
    },
    [accessToken],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void loadMemberships(controller.signal)
      .catch((loadError: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'حدث خطأ غير متوقع أثناء تحميل مساحات العمل.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [loadMemberships]);

  function updateForm<K extends keyof TenantForm>(key: K, value: TenantForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function toggleVertical(vertical: Vertical) {
    setForm((current) => {
      const enabled = current.enabledVerticals.includes(vertical);
      const enabledVerticals = enabled
        ? current.enabledVerticals.filter((item) => item !== vertical)
        : [...current.enabledVerticals, vertical];
      return { ...current, enabledVerticals };
    });
  }

  async function createTenant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || form.enabledVerticals.length === 0) return;

    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/tenants`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(form),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          getErrorMessage(body, 'تعذر إنشاء مساحة العمل. راجع البيانات وحاول مرة أخرى.'),
        );
      }
      if (
        typeof body !== 'object' ||
        body === null ||
        !('tenantId' in body) ||
        typeof body.tenantId !== 'string'
      ) {
        throw new Error('تم استلام استجابة غير مكتملة من خدمة إنشاء الشركة.');
      }
      const createdTenantId = body.tenantId;
      await loadMemberships();
      setSelectedTenantId(createdTenantId);
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : 'تعذر إنشاء مساحة العمل. حاول مرة أخرى.',
      );
    } finally {
      setSaving(false);
    }
  }

  const current = useMemo(
    () => memberships.find((item) => item.tenant?.id === selectedTenantId) ?? null,
    [memberships, selectedTenantId],
  );

  if (loading) {
    return (
      <main className="tenant-screen" aria-live="polite">
        جارٍ تحميل مساحات العمل والصلاحيات...
      </main>
    );
  }

  if (memberships.length === 0) {
    return (
      <main className="tenant-screen" dir="rtl">
        <section className="tenant-card" aria-labelledby="tenant-create-title">
          <p className="tenant-eyebrow">POS SaaS Platform</p>
          <h1 id="tenant-create-title">أنشئ مساحة عمل شركتك</h1>
          <p className="tenant-description">
            سيتم إنشاء الشركة وعضوية المالك والفرع الأول داخل معاملة واحدة. لا يتم إرسال أي صلاحية
            مالك من المتصفح؛ قاعدة البيانات تربط الملكية بالمستخدم المسجل.
          </p>
          <form className="tenant-form" onSubmit={(event) => void createTenant(event)}>
            <label htmlFor="tenant-name">اسم الشركة</label>
            <input
              id="tenant-name"
              required
              minLength={2}
              maxLength={160}
              value={form.name}
              onChange={(event) => updateForm('name', event.target.value)}
            />
            <label htmlFor="tenant-slug">المعرّف المختصر (بالإنجليزية)</label>
            <input
              id="tenant-slug"
              required
              minLength={1}
              maxLength={63}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              value={form.slug}
              onChange={(event) => updateForm('slug', event.target.value.toLowerCase())}
              placeholder="my-company"
              dir="ltr"
            />
            <span className="tenant-help">حروف إنجليزية صغيرة وأرقام وشرطة بين الكلمات فقط.</span>
            <fieldset>
              <legend>نوع النشاط</legend>
              <label className="tenant-check">
                <input
                  type="checkbox"
                  checked={form.enabledVerticals.includes('restaurant')}
                  onChange={() => toggleVertical('restaurant')}
                />{' '}
                مطاعم
              </label>
              <label className="tenant-check">
                <input
                  type="checkbox"
                  checked={form.enabledVerticals.includes('retail')}
                  onChange={() => toggleVertical('retail')}
                />{' '}
                تجزئة ومحلات
              </label>
            </fieldset>
            <div className="tenant-form-grid">
              <div>
                <label htmlFor="branch-name">اسم الفرع الأول</label>
                <input
                  id="branch-name"
                  required
                  minLength={2}
                  maxLength={160}
                  value={form.branchName}
                  onChange={(event) => updateForm('branchName', event.target.value)}
                />
              </div>
              <div>
                <label htmlFor="branch-code">كود الفرع</label>
                <input
                  id="branch-code"
                  required
                  minLength={1}
                  maxLength={32}
                  pattern="[A-Za-z0-9][A-Za-z0-9_\\x2d]{0,31}"
                  value={form.branchCode}
                  onChange={(event) => updateForm('branchCode', event.target.value.toUpperCase())}
                  dir="ltr"
                />
              </div>
            </div>
            {form.enabledVerticals.length === 0 && (
              <p className="tenant-error" role="alert">
                اختر نوع نشاط واحدًا على الأقل.
              </p>
            )}
            {error && (
              <p className="tenant-error" role="alert">
                {error}
              </p>
            )}
            <button
              className="tenant-primary"
              type="submit"
              disabled={saving || form.enabledVerticals.length === 0}
            >
              {saving ? 'جارٍ إنشاء الشركة...' : 'إنشاء مساحة العمل'}
            </button>
          </form>
        </section>
      </main>
    );
  }

  if (!current) {
    return (
      <main className="tenant-screen" dir="rtl">
        <section className="tenant-card" aria-labelledby="tenant-select-title">
          <h1 id="tenant-select-title">اختر مساحة العمل</h1>
          <p className="tenant-description">
            لديك عضوية في أكثر من شركة. اختر مساحة العمل التي تريد إدارتها.
          </p>
          <div className="tenant-list">
            {memberships.map((membership) => (
              <button
                className="tenant-choice"
                key={membership.id}
                onClick={() => setSelectedTenantId(membership.tenant.id)}
              >
                <strong>{membership.tenant.name}</strong>
                <span>{membership.role}</span>
              </button>
            ))}
          </div>
          {error && (
            <p className="tenant-error" role="alert">
              {error}
            </p>
          )}
        </section>
      </main>
    );
  }

  const contextValue = {
    memberships,
    current,
    selectTenant: setSelectedTenantId,
  };
  return <TenantWorkspaceProvider value={contextValue}>{children}</TenantWorkspaceProvider>;
}
