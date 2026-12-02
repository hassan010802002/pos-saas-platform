import { useState, type FormEvent } from 'react';
import { useAuth } from './auth-context';

type AuthMode = 'sign-in' | 'sign-up';

export function SignInPage() {
  const { signIn, signUp, error, notice } = useAuth();
  const [mode, setMode] = useState<AuthMode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'sign-in') {
        await signIn(email.trim(), password);
      } else {
        await signUp(email.trim(), password);
      }
    } catch {
      // AuthProvider exposes a user-visible error without logging credentials.
    } finally {
      setSubmitting(false);
    }
  }

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
  }

  return (
    <main className="auth-screen" dir="rtl">
      <section className="auth-card" aria-labelledby="sign-in-title">
        <div className="auth-brand-mark" aria-hidden="true">P</div>
        <p className="auth-eyebrow">POS SaaS Platform</p>
        <h1 id="sign-in-title">{mode === 'sign-in' ? 'تسجيل الدخول' : 'إنشاء حساب جديد'}</h1>
        <p className="auth-description">
          {mode === 'sign-in'
            ? 'سجّل الدخول للوصول إلى مساحة عمل شركتك.'
            : 'أنشئ حسابك للبدء في إعداد مساحة عمل شركتك.'}
        </p>
        <form className="auth-form" onSubmit={handleSubmit}>
          <label htmlFor="auth-email">البريد الإلكتروني</label>
          <input
            id="auth-email"
            type="email"
            autoComplete="username"
            inputMode="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label htmlFor="auth-password">كلمة المرور</label>
          <input
            id="auth-password"
            type="password"
            autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
            required
            minLength={mode === 'sign-up' ? 8 : 1}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error && <p className="auth-error" role="alert">تعذر إتمام العملية: {error}</p>}
          {notice && <p className="auth-notice" role="status">{notice}</p>}
          <button type="submit" disabled={submitting || !email.trim() || !password}>
            {submitting
              ? 'جارٍ التنفيذ...'
              : mode === 'sign-in'
                ? 'دخول إلى المنصة'
                : 'إنشاء الحساب'}
          </button>
        </form>
        <div className="auth-mode-switch">
          {mode === 'sign-in' ? 'ليس لديك حساب؟' : 'لديك حساب بالفعل؟'}
          <button
            type="button"
            className="auth-link-button"
            onClick={() => changeMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}
          >
            {mode === 'sign-in' ? 'إنشاء حساب' : 'تسجيل الدخول'}
          </button>
        </div>
        <p className="auth-footnote">تتم إدارة الحسابات والجلسات عبر Supabase Auth.</p>
      </section>
    </main>
  );
}
