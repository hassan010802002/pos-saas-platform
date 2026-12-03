import { useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Store } from 'lucide-react';
import { useAuth } from './auth-context';
import {
  isValidUsername,
  normalizeEgyptianPhone,
  validateSignUpInput,
  type SignUpInput,
} from './registration-validation';

type AuthMode = 'sign-in' | 'sign-up';

export function SignInPage() {
  const { signIn, signUp, error, notice } = useAuth();
  const [mode, setMode] = useState<AuthMode>('sign-in');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const normalizedPhone = normalizeEgyptianPhone(phone);
  const usernameValid = isValidUsername(username);
  const passwordMatches = password === confirmPassword;
  const signUpReady =
    fullName.trim().length >= 2 &&
    fullName.trim().length <= 100 &&
    usernameValid &&
    Boolean(email.trim()) &&
    Boolean(normalizedPhone) &&
    password.length >= 8 &&
    password.length <= 128 &&
    passwordMatches;
  const signInReady = Boolean(email.trim()) && Boolean(password);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);
    if (mode === 'sign-up') {
      const signUpInput: SignUpInput = {
        fullName: fullName.trim(),
        username: username.trim().toLowerCase(),
        phone,
        email: email.trim().toLowerCase(),
        password,
      };
      const validationError = validateSignUpInput(signUpInput);
      if (validationError) {
        setLocalError(validationError);
        return;
      }
      if (!passwordMatches) {
        setLocalError('كلمتا المرور غير متطابقتين. راجع التأكيد وحاول مرة أخرى.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'sign-in') {
        await signIn(email.trim(), password);
      } else {
        await signUp({
          fullName: fullName.trim(),
          username: username.trim().toLowerCase(),
          phone: normalizedPhone!,
          email: email.trim().toLowerCase(),
          password,
        });
      }
    } catch {
      // AuthProvider exposes a safe, user-visible message without logging credentials.
    } finally {
      setSubmitting(false);
    }
  }

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    setShowPassword(false);
    setShowConfirmPassword(false);
    setLocalError(null);
    setConfirmPassword('');
  }

  const hasUsernameValue = username.trim().length > 0;
  const hasPhoneValue = phone.trim().length > 0;

  return (
    <main className="auth-screen" dir="rtl">
      <div className={`auth-layout${mode === 'sign-up' ? ' auth-layout-sign-up' : ''}`}>
        <section className="auth-card" aria-labelledby="sign-in-title">
          <header className="auth-card-header">
            <div className="auth-brand-mark" aria-hidden="true">
              P
            </div>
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
                : 'أدخل بياناتك الأساسية لإنشاء حسابك والبدء في استخدام المنصة.'}
            </p>
          </div>

          <form
            className={`auth-form${mode === 'sign-up' ? ' auth-signup-form' : ''}`}
            onSubmit={handleSubmit}
          >
            {mode === 'sign-up' && (
              <div className="auth-signup-grid">
                <div className="auth-field">
                  <label htmlFor="auth-full-name">الاسم بالكامل</label>
                  <input
                    id="auth-full-name"
                    type="text"
                    autoComplete="name"
                    placeholder="الاسم كما تحب أن يظهر"
                    required
                    minLength={2}
                    maxLength={100}
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                  />
                </div>

                <div className="auth-field">
                  <label htmlFor="auth-username">اسم المستخدم</label>
                  <input
                    id="auth-username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    dir="ltr"
                    placeholder="your_username"
                    required
                    minLength={3}
                    maxLength={24}
                    aria-invalid={hasUsernameValue && !usernameValid}
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                  />
                  <small className="auth-field-hint">
                    3–24 حرفًا أو رقمًا، ويمكن استخدام . _ -
                  </small>
                </div>
              </div>
            )}

            <div className={mode === 'sign-up' ? 'auth-signup-grid' : undefined}>
              <div className="auth-field">
                <label htmlFor="auth-email">البريد الإلكتروني</label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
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

              {mode === 'sign-up' && (
                <div className="auth-field">
                  <label htmlFor="auth-phone">رقم الهاتف</label>
                  <input
                    id="auth-phone"
                    type="tel"
                    autoComplete="tel"
                    inputMode="tel"
                    dir="ltr"
                    placeholder="01012345678"
                    required
                    maxLength={24}
                    aria-invalid={hasPhoneValue && !normalizedPhone}
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                  />
                  <small className="auth-field-hint">
                    رقم مصري أو دولي بصيغة +، وسيتم حفظه بصيغة موحّدة.
                  </small>
                </div>
              )}
            </div>

            <div className={mode === 'sign-up' ? 'auth-signup-grid' : undefined}>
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
                    {showPassword ? (
                      <EyeOff size={18} aria-hidden="true" />
                    ) : (
                      <Eye size={18} aria-hidden="true" />
                    )}
                  </button>
                </div>
                {mode === 'sign-up' && (
                  <small className="auth-field-hint">استخدم من 8 إلى 128 حرفًا.</small>
                )}
              </div>

              {mode === 'sign-up' && (
                <div className="auth-field">
                  <label htmlFor="auth-confirm-password">تأكيد كلمة المرور</label>
                  <div className="auth-password-field">
                    <input
                      id="auth-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      dir="ltr"
                      required
                      minLength={8}
                      maxLength={128}
                      aria-invalid={confirmPassword.length > 0 && !passwordMatches}
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                    />
                    <button
                      type="button"
                      className="auth-password-toggle"
                      aria-label={
                        showConfirmPassword ? 'إخفاء تأكيد كلمة المرور' : 'إظهار تأكيد كلمة المرور'
                      }
                      aria-pressed={showConfirmPassword}
                      onClick={() => setShowConfirmPassword((visible) => !visible)}
                    >
                      {showConfirmPassword ? (
                        <EyeOff size={18} aria-hidden="true" />
                      ) : (
                        <Eye size={18} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {confirmPassword.length > 0 && !passwordMatches && (
                    <small className="auth-field-error">كلمتا المرور غير متطابقتين.</small>
                  )}
                </div>
              )}
            </div>

            {(localError || error) && (
              <p className="auth-error" role="alert">
                {localError ?? error}
              </p>
            )}
            {notice && (
              <p className="auth-notice" role="status">
                {notice}
              </p>
            )}

            <button
              className="auth-submit-button"
              type="submit"
              disabled={submitting || (mode === 'sign-in' ? !signInReady : !signUpReady)}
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

          <p className="auth-footnote">
            {mode === 'sign-in'
              ? 'احتفظ بكلمة المرور لنفسك ولا تشاركها مع أي شخص.'
              : 'بياناتك تستخدم لإنشاء حسابك وتأمين الوصول إلى المنصة.'}
          </p>
        </section>

        <aside className="auth-showcase" aria-label="منصة إدارة المطاعم والمتاجر">
          <div className="auth-showcase-brand">
            <div className="auth-showcase-logo">
              <Store size={21} aria-hidden="true" />
            </div>
            <div>
              <strong>POS Platform</strong>
              <span>إدارة المطاعم والمتاجر</span>
            </div>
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
              <div className="auth-preview-top">
                <span>مساحة العمل</span>
                <i />
              </div>
              <div className="auth-preview-title">إدارة نشاطك</div>
              <div className="auth-preview-lines">
                <span />
                <span />
                <span />
              </div>
              <div className="auth-preview-bottom">
                <span />
                <span />
                <span />
              </div>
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
