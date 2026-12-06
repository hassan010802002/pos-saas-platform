import { useState } from 'react';
import {
  Activity,
  Boxes,
  Building2,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Package,
  Printer,
  Settings2,
  ShoppingBag,
  Store,
  Users,
} from 'lucide-react';
import { useAuth } from '../features/auth/auth-context';
import { useTenantWorkspace } from '../features/tenants/tenant-workspace-context';
import { CatalogPage } from '../features/catalog/catalog-page';
import { InventoryPage } from '../features/inventory/inventory-page';
import { useLocale } from '../lib/locale';
import './navigation.css';
import '../features/auth/dashboard-auth.css';

const navigation = [
  { id: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard },
  { id: 'pos', label: 'نقطة البيع', icon: Store },
  { id: 'sales', label: 'الطلبات والمبيعات', icon: ShoppingBag },
  { id: 'catalog', label: 'المنتجات والكتالوج', icon: Package },
  { id: 'inventory', label: 'المخازن', icon: Boxes },
  { id: 'branches', label: 'الشركات والفروع', icon: Building2 },
  { id: 'users', label: 'المستخدمون والصلاحيات', icon: Users },
  { id: 'payments', label: 'المدفوعات', icon: CreditCard },
  { id: 'printers', label: 'الطابعات', icon: Printer },
  { id: 'settings', label: 'الإعدادات', icon: Settings2 },
] as const;

type PageId = (typeof navigation)[number]['id'];

export default function App() {
  const { user, signOut, error } = useAuth();
  const { locale, setLocale, t, direction } = useLocale();
  const { memberships, current, selectTenant } = useTenantWorkspace();
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [signingOut, setSigningOut] = useState(false);
  const email = user?.email ?? t('مستخدم مسجل');
  const avatar = email.slice(0, 1).toLocaleUpperCase('en');

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
    } catch {
      // AuthProvider exposes the failure as a safe, user-visible message.
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="shell" dir={direction}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">P</div>
          <div>
            <strong>POS Platform</strong>
            <span>{t('إدارة المطاعم والمتاجر')}</span>
          </div>
        </div>

        <div className="tenant-switch">
          <span className="tenant-avatar">{current.tenant.name.slice(0, 1)}</span>
          <div className="tenant-current">
            <small>{t('مساحة العمل')}</small>
            <strong>{current.tenant.name}</strong>
            <small>
              {current.branch_memberships.find((item) => item.branch?.is_active)?.branch?.name ??
                current.role}
            </small>
          </div>
          {memberships.length > 1 ? (
            <select
              className="tenant-selector"
              aria-label={t('اختيار الشركة')}
              value={current.tenant.id}
              onChange={(event) => selectTenant(event.target.value)}
            >
              {memberships.map((membership) => (
                <option key={membership.tenant.id} value={membership.tenant.id}>
                  {membership.tenant.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="chevron">⌄</span>
          )}
        </div>

        <div className="nav-label">{t('القائمة الرئيسية')}</div>
        <nav aria-label={t('القائمة الرئيسية')}>
          {navigation.map(({ id, label, icon: Icon }) => {
            const available = id === 'dashboard' || id === 'catalog' || id === 'inventory';
            return (
              <button
                className={activePage === id ? 'nav-item active' : 'nav-item'}
                type="button"
                key={id}
                aria-current={activePage === id ? 'page' : undefined}
                disabled={!available}
                onClick={() => setActivePage(id)}
                title={!available ? t('هذه الوحدة لم تُفعّل بعد') : undefined}
              >
                <Icon size={18} />
                <span>{t(label)}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <button
            type="button"
            className="locale-switch"
            aria-label={locale === 'ar' ? 'Switch language to English' : 'التبديل إلى العربية'}
            onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
          >
            <span aria-hidden="true">{locale === 'ar' ? 'EN' : 'عربي'}</span>
            <span>{locale === 'ar' ? 'English' : 'العربية'}</span>
          </button>
          <div className="offline-chip">
            <span className="dot" /> {t('وضع التطوير · المزامنة غير مفعّلة حاليًا')}
          </div>
          <div className="user-card">
            <div className="user-avatar">{avatar}</div>
            <div className="user-identity">
              <strong>{email}</strong>
              <small>{t('حساب مسجل الدخول')}</small>
            </div>
            <button
              type="button"
              className="logout-button"
              aria-label={t('تسجيل الخروج')}
              title={t('تسجيل الخروج')}
              disabled={signingOut}
              onClick={() => void handleSignOut()}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main">
        {error && (
          <p className="app-auth-error" role="alert">
            {error}
          </p>
        )}
        {activePage === 'catalog' ? (
          <CatalogPage />
        ) : activePage === 'inventory' ? (
          <InventoryPage />
        ) : (
          <>
            <header className="topbar">
              <div>
                <span className="eyebrow">{t('مساحة العمل / نظرة عامة')}</span>
                <h1>{t('لوحة التحكم')}</h1>
              </div>
              <div className="top-actions">
                <span className="date-pill">
                  {new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
                    dateStyle: 'medium',
                  }).format(new Date())}
                </span>
              </div>
            </header>
            <section className="welcome">
              <div>
                <div className="welcome-kicker">{t('نظام موحّد لإدارة أعمالك')}</div>
                <h2>{t('إدارة أعمالك من مكان واحد.')}</h2>
                <p>
                  {t(
                    'ابدأ بإضافة منتجاتك وتنظيم أرصدتها، ثم جهّز باقي وحدات التشغيل حسب احتياج نشاطك.',
                  )}
                </p>
                <div className="welcome-actions">
                  <button
                    className="light-btn"
                    type="button"
                    onClick={() => setActivePage('catalog')}
                  >
                    {t('فتح المنتجات والكتالوج')}
                  </button>
                  <span className="status-text">
                    <i /> {t('المرحلة الرابعة قيد التنفيذ')}
                  </span>
                </div>
              </div>
              <div className="welcome-art">
                <div className="orbit orbit-one" />
                <div className="orbit orbit-two" />
                <div className="art-card">
                  <Store size={28} />
                  <span>{t('نظام نقاط بيع موحّد')}</span>
                  <strong>{t('مطاعم ومتاجر')}</strong>
                </div>
              </div>
            </section>
            <section className="metric-grid">
              {[
                {
                  label: 'إجمالي المبيعات اليوم',
                  value: '—',
                  hint: 'ستظهر بعد تنفيذ وحدة المبيعات',
                  icon: CreditCard,
                },
                {
                  label: 'الطلبات النشطة',
                  value: '—',
                  hint: 'وحدة الطلبات لم تُنفذ بعد',
                  icon: ShoppingBag,
                },
                {
                  label: 'المنتجات النشطة',
                  value: '—',
                  hint: 'متاحة داخل الكتالوج',
                  icon: Package,
                },
                {
                  label: 'حالة المزامنة',
                  value: 'غير متصل',
                  hint: 'محرك المزامنة ضمن مرحلة لاحقة',
                  icon: Activity,
                },
              ].map(({ label, value, hint, icon: Icon }) => (
                <article className="metric-card" key={label}>
                  <div className="metric-top">
                    <span>{t(label)}</span>
                    <div className="metric-icon">
                      <Icon size={19} />
                    </div>
                  </div>
                  <strong className="metric-value">{value}</strong>
                  <small>{t(hint)}</small>
                </article>
              ))}
            </section>
            <section className="content-grid">
              <article className="panel">
                <div className="panel-head">
                  <div>
                    <h3>{t('وحدات المنصة')}</h3>
                    <p>{t('خريطة مراحل التطوير')}</p>
                  </div>
                  <span className="muted-tag">{t('مكوّنات المنصة')}</span>
                </div>
                <div className="module-list">
                  <div className="module-row">
                    <div className="module-icon blue">
                      <Building2 />
                    </div>
                    <div>
                      <strong>{t('الشركات والفروع والصلاحيات')}</strong>
                      <small>{t('إدارة الشركات والفروع وتحديد صلاحيات المستخدمين')}</small>
                    </div>
                    <span className="module-state">{t('الأساس جاهز')}</span>
                  </div>
                  <div className="module-row">
                    <div className="module-icon green">
                      <Package />
                    </div>
                    <div>
                      <strong>{t('المنتجات والكتالوج')}</strong>
                      <small>{t('تصنيفات المنتجات والمنتجات والأنواع وتجهيز الأسعار')}</small>
                    </div>
                    <span className="module-state">{t('قيد التنفيذ')}</span>
                  </div>
                  <div className="module-row">
                    <div className="module-icon purple">
                      <Boxes />
                    </div>
                    <div>
                      <strong>{t('المخازن')}</strong>
                      <small>{t('أرصدة الفروع وحركات الاستلام والصرف والتسويات')}</small>
                    </div>
                    <span className="module-state">{t('قيد التنفيذ')}</span>
                  </div>
                  <div className="module-row">
                    <div className="module-icon amber">
                      <ShoppingBag />
                    </div>
                    <div>
                      <strong>{t('المبيعات ونقطة البيع')}</strong>
                      <small>{t('إدارة الطلبات والمبيعات والمرتجعات وجلسات الخزينة')}</small>
                    </div>
                    <span className="module-state">{t('لاحقًا')}</span>
                  </div>
                  <div className="module-row">
                    <div className="module-icon pink">
                      <CreditCard />
                    </div>
                    <div>
                      <strong>{t('المدفوعات والمزامنة')}</strong>
                      <small>{t('وسائل الدفع ومزامنة البيانات عند انقطاع الإنترنت')}</small>
                    </div>
                    <span className="module-state">{t('لاحقًا')}</span>
                  </div>
                </div>
              </article>
              <article className="panel progress-panel">
                <div className="panel-head">
                  <div>
                    <h3>{t('المرحلة الحالية')}</h3>
                    <p>{t('دفتر حركة المخزون')}</p>
                  </div>
                  <Activity size={19} />
                </div>
                <div className="progress-caption">
                  <span>{t('نطاق المرحلة')}</span>
                  <strong>{t('إدارة أرصدة الفروع')}</strong>
                </div>
                <p>
                  {t(
                    'تُسجّل كل حركة في دفتر مستقل، ويُحدّث رصيد الفرع داخل نفس معاملة قاعدة البيانات لمنع الصرف الزائد وتكرار العمليات.',
                  )}
                </p>
                <button
                  className="primary-btn"
                  type="button"
                  onClick={() => setActivePage('inventory')}
                >
                  {t('إدارة المخازن')}
                </button>
              </article>
            </section>
            <footer>
              POS Platform <span>·</span> {t('إدارة المطاعم والمتاجر')}
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
