import { useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Store } from 'lucide-react';
import { useAuth } from './auth-context';

type AuthMode = 'sign-in' | 'sign-up';

export function SignInPage() {
  const { signIn, signUp, error, notice } = useAuth();
  const [mode, setMode] = useState<AuthMode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
    setShowPassword(false);
  }

  return (
    <main className="auth-screen" dir="rtl">
      <div className="auth-layout">
        <section className="auth-card" aria-labelledby="sign-in-title">
          <header className="auth-card-header">
            <div className="auth-brand-mark" aria-hidden="true">P</div>
            <div>
              <p className="auth-eyebrow">POS PLATFORM</p>
              <span className="auth-brand-caption">بوابة حسابك ومساحة عملك</span>
            </div>
          </header>

          <div className="auth-title-block">
            <h1 id="sign-in-title">{mode === 'sign-in' ? 'أهلًا بعودتك' : 'أنشئ حسابك الجديد'}</h1>
            <p className="auth-description">
              {mode === 'sign-in'
                ? 'سجّل الدخول للمتابعة إلى مساحة عمل شركتك.'
                : 'أنشئ حسابًا جديدًا للبدء في إعداد مساحة عملك.'}
            </p>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="auth-field">
              <label htmlFor="auth-email">البريد الإلكتروني</label>
              <input
                id="auth-email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                inputMode="email"
                dir="ltr"
                placeholder="name@example.com"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>

            <div className="auth-field">
              <label htmlFor="auth-password">كلمة المرور</label>
              <div className="auth-password-field">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
                  dir="ltr"
                  required
                  minLength={mode === 'sign-up' ? 8 : 1}
                  maxLength={128}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
              {mode === 'sign-up' && <small className="auth-field-hint">استخدم 8 أحرف على الأقل لكلمة المرور.</small>}
            </div>

            {error && <p className="auth-error" role="alert">تعذر إتمام العملية: {error}</p>}
            {notice && <p className="auth-notice" role="status">{notice}</p>}

            <button
              className="auth-submit-button"
              type="submit"
              disabled={submitting || !email.trim() || !password}
            >
              <span>
                {submitting
                  ? 'جارٍ التنفيذ...'
                  : mode === 'sign-in'
                    ? 'دخول إلى المنصة'
                    : 'إنشاء الحساب'}
              </span>
              {!submitting && <ArrowLeft size={17} aria-hidden="true" />}
              {submitting && <span className="auth-spinner" aria-hidden="true" />}
            </button>
          </form>

          <div className="auth-mode-switch">
            <span>{mode === 'sign-in' ? 'ليس لديك حساب؟' : 'لديك حساب بالفعل؟'}</span>
            <button
              type="button"
              className="auth-link-button"
              onClick={() => changeMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}
            >
              {mode === 'sign-in' ? 'إنشاء حساب' : 'تسجيل الدخول'}
            </button>
          </div>

          <p className="auth-footnote">احتفظ بكلمة المرور لنفسك ولا تشاركها مع أي شخص.</p>
        </section>

        <aside className="auth-showcase" aria-label="منصة إدارة المطاعم والمتاجر">
          <div className="auth-showcase-brand">
            <div className="auth-showcase-logo"><Store size={21} aria-hidden="true" /></div>
            <div><strong>POS Platform</strong><span>إدارة المطاعم والمتاجر</span></div>
          </div>

          <div className="auth-showcase-copy">
            <span className="auth-showcase-kicker">إدارة أبسط. رؤية أوضح.</span>
            <h2>شغلك كله يبدأ من مساحة واحدة.</h2>
            <p>نظّم منتجاتك، تابع نشاط شركتك، وابدأ تشغيل وحداتك خطوة بخطوة من مكان واحد.</p>
          </div>

          <div className="auth-showcase-visual" aria-hidden="true">
            <div className="auth-showcase-orbit auth-showcase-orbit-one" />
            <div className="auth-showcase-orbit auth-showcase-orbit-two" />
            <div className="auth-preview-card">
              <div className="auth-preview-top"><span>مساحة العمل</span><i /></div>
              <div className="auth-preview-title">إدارة نشاطك</div>
              <div className="auth-preview-lines"><span /><span /><span /></div>
              <div className="auth-preview-bottom"><span /><span /><span /></div>
            </div>
          </div>

          <div className="auth-showcase-footer">
            <span className="auth-showcase-footer-dot" />
            منصة واحدة تناسب المطاعم والمتاجر
          </div>
        </aside>
      </div>
    </main>
  );
}
