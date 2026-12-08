import { useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  Boxes,
  CreditCard,
  Package,
  ShoppingBag,
  Store,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useTenantWorkspace } from '../tenants/tenant-workspace-context';
import { useLocale } from '../../lib/locale';
import { useOnlineStatus } from '../../lib/online-status';

/**
 * The workspace overview.
 *
 * Every card on this screen shows a value the application actually knows:
 * the network state reported by the browser, the branch the workspace is
 * scoped to, the vertical in use, and the signed-in user's role. The previous
 * version rendered four `—` placeholders described as "total sales today",
 * "active orders" and so on - values that look like a failed load but are in
 * fact features that do not exist yet. Those are now stated as availability
 * rather than implied through a missing number.
 */
export function DashboardPage() {
  const { locale, t, direction } = useLocale();
  const { current } = useTenantWorkspace();
  const isOnline = useOnlineStatus();
  const navigate = useNavigate();

  const activeBranch =
    current.branch_memberships.find((item) => item.branch?.is_active)?.branch ?? null;

  const cards = [
    {
      label: 'حالة الاتصال',
      value: isOnline ? t('متصل') : t('غير متصل'),
      hint: isOnline
        ? t('الاتصال بالشبكة متاح. مزامنة البيانات غير مفعّلة بعد.')
        : t('لا يوجد اتصال بالشبكة. العمليات تحتاج اتصالًا لإتمامها.'),
      icon: isOnline ? Wifi : WifiOff,
      tone: isOnline ? 'green' : 'amber',
    },
    {
      label: 'الفرع الحالي',
      value: activeBranch?.name ?? t('لم يُحدَّد'),
      hint: activeBranch?.code ?? t('اختر فرعًا لعرض تفاصيله'),
      icon: Building2,
      tone: 'blue',
    },
    {
      label: 'نوع النشاط',
      value: current.tenant.enabled_verticals
        .map((v) => (v === 'retail' ? 'تجزئة' : 'مطاعم'))
        .join(' · '),
      hint: current.tenant.name,
      icon: Store,
      tone: 'purple',
    },
    {
      label: 'صلاحيتك',
      value: current.role,
      hint: t('مستوى صلاحياتك في هذه الشركة'),
      icon: Activity,
      tone: 'pink',
    },
  ];

  return (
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
            {t('ابدأ بإضافة منتجاتك وتنظيم أرصدتها، ثم جهّز باقي وحدات التشغيل حسب احتياج نشاطك.')}
          </p>
          <div className="welcome-actions">
            <button className="light-btn" type="button" onClick={() => navigate('/catalog')}>
              {t('فتح المنتجات والكتالوج')}
            </button>
            <span className="status-text">
              <i /> {t('الكتالوج والمخازن جاهزان للاستخدام')}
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
        {cards.map(({ label, value, hint, icon: Icon, tone }) => (
          <article className="metric-card" key={label} data-tone={tone}>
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
                <small>{t('تصنيفات المنتجات والمنتجات والأنواع')}</small>
              </div>
              <span className="module-state">{t('جاهز')}</span>
            </div>
            <div className="module-row">
              <div className="module-icon purple">
                <Boxes />
              </div>
              <div>
                <strong>{t('المخازن')}</strong>
                <small>{t('أرصدة الفروع وحركات الاستلام والصرف والتسويات')}</small>
              </div>
              <span className="module-state">{t('جاهز')}</span>
            </div>
            <div className="module-row">
              <div className="module-icon amber">
                <ShoppingBag />
              </div>
              <div>
                <strong>{t('المبيعات ونقطة البيع')}</strong>
                <small>{t('إدارة الطلبات والمبيعات والمرتجعات وجلسات الخزينة')}</small>
              </div>
              <span className="module-state">{t('قيد التطوير')}</span>
            </div>
            <div className="module-row">
              <div className="module-icon pink">
                <CreditCard />
              </div>
              <div>
                <strong>{t('المدفوعات والمزامنة')}</strong>
                <small>{t('وسائل الدفع ومزامنة البيانات عند انقطاع الإنترنت')}</small>
              </div>
              <span className="module-state">{t('قيد التطوير')}</span>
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
          <button className="primary-btn" type="button" onClick={() => navigate('/inventory')}>
            {t('إدارة المخازن')}
          </button>
        </article>
      </section>
      <footer>
        POS Platform <span>·</span> {t('إدارة المطاعم والمتاجر')}
      </footer>
      <span hidden aria-hidden="true" data-direction={direction} />
    </>
  );
}
