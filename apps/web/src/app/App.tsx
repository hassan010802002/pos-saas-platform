import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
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
import { useLocale } from '../lib/locale';
import { useOnlineStatus } from '../lib/online-status';
import { AppRoutes } from './app-routes';
import './navigation.css';
import '../features/auth/dashboard-auth.css';

const navigation = [
  { id: 'dashboard', path: '/dashboard', label: 'لوحة التحكم', icon: LayoutDashboard },
  { id: 'pos', path: '/pos', label: 'نقطة البيع', icon: Store },
  { id: 'sales', path: '/sales', label: 'الطلبات والمبيعات', icon: ShoppingBag },
  { id: 'catalog', path: '/catalog', label: 'المنتجات والكتالوج', icon: Package },
  { id: 'inventory', path: '/inventory', label: 'المخازن', icon: Boxes },
  { id: 'branches', path: '/branches', label: 'الشركات والفروع', icon: Building2 },
  { id: 'users', path: '/users', label: 'المستخدمون والصلاحيات', icon: Users },
  { id: 'payments', path: '/payments', label: 'المدفوعات', icon: CreditCard },
  { id: 'printers', path: '/printers', label: 'الطابعات', icon: Printer },
  { id: 'settings', path: '/settings', label: 'الإعدادات', icon: Settings2 },
] as const;

/** Modules that are implemented end to end. The rest render an honest
 *  "planned module" route that explains what is coming and what it needs. */
const availableModules = new Set(['dashboard', 'catalog', 'inventory']);

export default function App() {
  const { user, signOut, error } = useAuth();
  const { locale, setLocale, t, direction } = useLocale();
  const { memberships, current, selectTenant } = useTenantWorkspace();
  const [signingOut, setSigningOut] = useState(false);
  const isOnline = useOnlineStatus();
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
          {navigation.map(({ id, path, label, icon: Icon }) => {
            const available = availableModules.has(id);
            return (
              <NavLink
                className={({ isActive }) => (isActive ? 'nav-item active' : 'nav-item')}
                to={path}
                key={id}
                title={!available ? t('هذه الوحدة لم تُفعّل بعد') : undefined}
                data-planned={!available ? 'true' : undefined}
              >
                <Icon size={18} />
                <span>{t(label)}</span>
              </NavLink>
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
          <div className="offline-chip" data-online={isOnline ? 'true' : 'false'}>
            <span className="dot" />{' '}
            {isOnline
              ? t('متصل · مزامنة البيانات غير مفعّلة بعد')
              : t('غير متصل · العمليات تحتاج اتصالًا')}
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
        <AppRoutes />
      </main>
    </div>
  );
}
