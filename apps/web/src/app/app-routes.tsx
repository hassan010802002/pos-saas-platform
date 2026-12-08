import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { DashboardPage } from '../features/dashboard/dashboard-page';
import { PlannedPage } from '../features/planned/planned-page';

/**
 * Route table.
 *
 * The application previously rendered every screen from a `useState` page id
 * inside `App.tsx`. That had three consequences: navigation state was lost on
 * refresh, no screen had a URL that could be linked or bookmarked, and the
 * whole bundle - including the 1,075-line inventory page and the 1,028-line
 * catalog page - shipped to every visitor as a single 581 kB chunk.
 *
 * Each route now owns a URL, and the heavy screens are code-split so the
 * shell loads first and each workspace is fetched on demand.
 */
const CatalogPage = lazy(() =>
  import('../features/catalog/catalog-page').then((module) => ({
    default: module.CatalogPage,
  })),
);

const InventoryPage = lazy(() =>
  import('../features/inventory/inventory-page').then((module) => ({
    default: module.InventoryPage,
  })),
);

function RouteFallback() {
  return (
    <div className="route-fallback" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>جارٍ التحميل…</span>
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/catalog" element={<CatalogPage />} />
        <Route path="/inventory" element={<InventoryPage />} />

        <Route
          path="/pos"
          element={
            <PlannedPage
              module={{
                title: 'نقطة البيع',
                summary: 'شاشة بيع سريعة تُنشئ الطلبات وتخصم الرصيد وتُصدر الإيصالات.',
                dependsOn: 'الكتالوج + المخازن + الطلبات',
              }}
            />
          }
        />
        <Route
          path="/sales"
          element={
            <PlannedPage
              module={{
                title: 'الطلبات والمبيعات',
                summary: 'سجل الطلبات والمرتجعات وجلسات الخزينة والتقارير اليومية.',
                dependsOn: 'نقطة البيع',
              }}
            />
          }
        />
        <Route
          path="/branches"
          element={
            <PlannedPage
              module={{
                title: 'الشركات والفروع',
                summary: 'إدارة الفروع وأكوادها وتوزيع المستخدمين على الفروع.',
                dependsOn: 'هيكل الشركات',
              }}
            />
          }
        />
        <Route
          path="/users"
          element={
            <PlannedPage
              module={{
                title: 'المستخدمون والصلاحيات',
                summary: 'دعوة المستخدمين وإدارة أدوارهم ونطاق صلاحياتهم على الفروع.',
                dependsOn: 'هيكل الفروع',
              }}
            />
          }
        />
        <Route
          path="/payments"
          element={
            <PlannedPage
              module={{
                title: 'المدفوعات',
                summary: 'وسائل الدفع والدفع الجزئي والاسترداد والتسوية المالية.',
                dependsOn: 'الطلبات والمبيعات',
              }}
            />
          }
        />
        <Route
          path="/printers"
          element={
            <PlannedPage
              module={{
                title: 'الطابعات',
                summary: 'إرسال الإيصالات وملصقات الأسعار إلى طابعات الفروع.',
                dependsOn: 'نقطة البيع',
              }}
            />
          }
        />
        <Route
          path="/settings"
          element={
            <PlannedPage
              module={{
                title: 'الإعدادات',
                summary: 'إعدادات الشركة والضرائب والعملة ومظهر النظام.',
                dependsOn: 'هيكل الشركات',
              }}
            />
          }
        />

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
  );
}
