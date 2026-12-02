import { useState } from 'react';
import { Activity, ArrowDownLeft, ArrowUpRight, Boxes, Building2, CreditCard, LayoutDashboard, LogOut, Package, Printer, Settings2, ShoppingBag, Store, Users } from 'lucide-react';
import { useAuth } from '../features/auth/auth-context';
import { useTenantWorkspace } from '../features/tenants/tenant-workspace-context';
import '../features/auth/dashboard-auth.css';

const metrics = [
  { label: 'إجمالي المبيعات اليوم', value: '—', hint: 'ستظهر بعد ربط بيانات التشغيل', icon: CreditCard },
  { label: 'الطلبات النشطة', value: '—', hint: 'بيانات تشغيلية مباشرة', icon: ShoppingBag },
  { label: 'الفروع النشطة', value: '—', hint: 'حسب مساحة العمل', icon: Building2 },
  { label: 'حالة المزامنة', value: 'غير متصل', hint: 'لم يتم إعداد Sync Engine بعد', icon: Activity },
];

const nav = [
  { label: 'لوحة التحكم', icon: LayoutDashboard, active: true },
  { label: 'نقطة البيع', icon: Store },
  { label: 'الطلبات والمبيعات', icon: ShoppingBag },
  { label: 'المنتجات والكتالوج', icon: Package },
  { label: 'المخزون', icon: Boxes },
  { label: 'الشركات والفروع', icon: Building2 },
  { label: 'المستخدمون والصلاحيات', icon: Users },
  { label: 'المدفوعات', icon: CreditCard },
  { label: 'الطابعات', icon: Printer },
  { label: 'الإعدادات', icon: Settings2 },
];

export default function App() {
  const { user, signOut, error } = useAuth();
  const { memberships, current, selectTenant } = useTenantWorkspace();
  const [signingOut, setSigningOut] = useState(false);
  const email = user?.email ?? 'مستخدم مسجل';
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
    <div className="shell" dir="rtl">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">P</div><div><strong>POS Platform</strong><span>Commerce operating system</span></div></div>
        <div className="tenant-switch"><span className="tenant-avatar">{current.tenant.name.slice(0, 1)}</span><div className="tenant-current"><small>مساحة العمل</small><strong>{current.tenant.name}</strong><small>{current.branch_memberships.find((item) => item.branch?.is_active)?.branch?.name ?? current.role}</small></div>{memberships.length > 1 ? <select className="tenant-selector" aria-label="اختيار الشركة" value={current.tenant.id} onChange={(event) => selectTenant(event.target.value)}>{memberships.map((membership) => <option key={membership.tenant.id} value={membership.tenant.id}>{membership.tenant.name}</option>)}</select> : <span className="chevron">⌄</span>}</div>
        <div className="nav-label">القائمة الرئيسية</div>
        <nav>{nav.map(({label, icon: Icon, active}) => <a className={active ? 'nav-item active' : 'nav-item'} href="#" key={label}><Icon size={18}/><span>{label}</span></a>)}</nav>
        <div className="sidebar-bottom">
          <div className="offline-chip"><span className="dot"/> وضع التطوير · بدون اتصال بالبيانات</div>
          <div className="user-card">
            <div className="user-avatar">{avatar}</div>
            <div className="user-identity"><strong>{email}</strong><small>حساب مسجل الدخول</small></div>
            <button type="button" className="logout-button" aria-label="تسجيل الخروج" title="تسجيل الخروج" disabled={signingOut} onClick={() => void handleSignOut()}>
              <LogOut size={17}/>
            </button>
          </div>
        </div>
      </aside>
      <main className="main">
        {error && <p className="app-auth-error" role="alert">{error}</p>}
        <header className="topbar"><div><span className="eyebrow">مساحة العمل / نظرة عامة</span><h1>لوحة التحكم</h1></div><div className="top-actions"><span className="date-pill">2 ديسمبر 2026</span><button className="primary-btn" disabled>إعداد الشركة <ArrowUpRight size={16}/></button></div></header>
        <section className="welcome"><div><div className="welcome-kicker">منصة تشغيل موحدة للمطاعم والمتاجر</div><h2>إدارة أعمالك من مكان واحد.</h2><p>تم تفعيل تسجيل الدخول. أنشئ مساحة عمل أو اختر شركة قبل تشغيل البيانات والعمليات الفعلية.</p><div className="welcome-actions"><button className="light-btn" disabled>استكشف وحدات النظام <ArrowDownLeft size={16}/></button><span className="status-text"><i/> الأساس التقني قيد التجهيز</span></div></div><div className="welcome-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="art-card"><Store size={28}/><span>Unified POS</span><strong>Restaurant + Retail</strong></div></div></section>
        <section className="metric-grid">{metrics.map(({label,value,hint,icon:Icon}) => <article className="metric-card" key={label}><div className="metric-top"><span>{label}</span><div className="metric-icon"><Icon size={19}/></div></div><strong className="metric-value">{value}</strong><small>{hint}</small></article>)}</section>
        <section className="content-grid"><article className="panel"><div className="panel-head"><div><h3>وحدات المنصة</h3><p>البنية الوظيفية المستهدفة</p></div><span className="muted-tag">Core + Verticals</span></div><div className="module-list"><div className="module-row"><div className="module-icon blue"><Building2/></div><div><strong>إدارة الشركات والفروع</strong><small>Multi-tenant · Membership · Branch scope</small></div><span className="module-state">قيد التنفيذ</span></div><div className="module-row"><div className="module-icon purple"><ShoppingBag/></div><div><strong>المبيعات ونقطة البيع</strong><small>Unified sales · Cash sessions · Returns</small></div><span className="module-state">المرحلة التالية</span></div><div className="module-row"><div className="module-icon green"><Boxes/></div><div><strong>المخزون والكتالوج</strong><small>Variants · Barcodes · Stock movements</small></div><span className="module-state">المرحلة التالية</span></div><div className="module-row"><div className="module-icon amber"><CreditCard/></div><div><strong>المدفوعات والاسترداد</strong><small>Split tender · Gateways · Reconciliation</small></div><span className="module-state">المرحلة التالية</span></div><div className="module-row"><div className="module-icon pink"><Printer/></div><div><strong>الطباعة والمزامنة</strong><small>Print agent · Offline sync · Outbox</small></div><span className="module-state">المرحلة التالية</span></div></div></article><article className="panel progress-panel"><div className="panel-head"><div><h3>جاهزية التأسيس</h3><p>متابعة تجهيز Phase 2</p></div><Activity size={19}/></div><div className="progress-ring"><div><strong>—</strong><small>بانتظار فحوص البيئة</small></div></div><div className="progress-caption"><span>إعدادات المستودع والبيئة</span><strong>قيد التحقق</strong></div><div className="progress-bar"><i/></div><div className="check-lines"><span><i className="pending"/> Monorepo وWorkspace</span><span><i className="pending"/> Frontend وBackend</span><span><i className="pending"/> Supabase وRedis</span><span><i className="pending"/> CI وفحوص الجودة</span></div></article></section>
        <footer>POS SaaS Platform <span>·</span> Engineering Foundation <span>·</span> No production data connected</footer>
      </main>
    </div>
  );
}
