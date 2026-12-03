import App from '../../app/App';
import { TenantWorkspaceGate } from '../tenants/tenant-workspace-gate';
import { useAuth } from './auth-context';
import { SignInPage } from './sign-in-page';

export function AuthGate() {
  const { configured, loading, user } = useAuth();

  if (!configured) {
    return (
      <main className="auth-screen" dir="rtl">
        <section className="auth-card" role="alert">
          <div className="auth-brand-mark" aria-hidden="true">
            P
          </div>
          <h1>إعداد الاتصال مطلوب</h1>
          <p className="auth-description">
            أضف VITE_SUPABASE_URL و VITE_SUPABASE_PUBLISHABLE_KEY إلى ملف البيئة المحلي، ثم أعد
            تشغيل واجهة التطبيق.
          </p>
        </section>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="auth-screen" aria-live="polite">
        جارٍ التحقق من جلسة المستخدم...
      </main>
    );
  }

  return user ? (
    <TenantWorkspaceGate>
      <App />
    </TenantWorkspaceGate>
  ) : (
    <SignInPage />
  );
}
