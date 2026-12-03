import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { normalizeEgyptianPhone, type SignUpInput } from './registration-validation';

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  error: string | null;
  notice: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: SignUpInput) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getSignInErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  if (code === 'email_not_confirmed') {
    return 'لم يتم تأكيد البريد الإلكتروني بعد. افتح رسالة التأكيد في بريدك واضغط على رابط التفعيل، ثم حاول تسجيل الدخول.';
  }
  if (code === 'invalid_credentials') {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة. راجع البيانات وحاول مرة أخرى.';
  }
  if (code === 'too_many_requests') {
    return 'تم إجراء محاولات كثيرة خلال وقت قصير. انتظر قليلًا ثم حاول مرة أخرى.';
  }

  return 'تعذر تسجيل الدخول. تحقق من بياناتك واتصال الإنترنت ثم حاول مرة أخرى.';
}

function getSignUpErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  if (
    message.includes('already registered') ||
    message.includes('account_already_exists') ||
    message.includes('duplicate key') ||
    message.includes('user_profiles_username_unique') ||
    message.includes('user_profiles_phone_unique') ||
    message.includes('signup_username_already_exists') ||
    message.includes('signup_phone_already_exists')
  ) {
    return 'البريد الإلكتروني أو اسم المستخدم أو رقم الهاتف مستخدم بالفعل. راجع بياناتك وحاول مرة أخرى.';
  }
  if (message.includes('weak_password') || message.includes('password should be')) {
    return 'كلمة المرور غير قوية بما يكفي. استخدم 8 أحرف على الأقل.';
  }
  if (
    message.includes('signup_profile_fields_required') ||
    message.includes('signup_phone_invalid')
  ) {
    return 'راجع الاسم واسم المستخدم ورقم الهاتف، ثم حاول إنشاء الحساب مرة أخرى.';
  }
  if (message.includes('database error saving new user')) {
    return 'تعذر حفظ بيانات الحساب. تأكد من أن البريد واسم المستخدم ورقم الهاتف غير مستخدمين بالفعل، ثم حاول مرة أخرى.';
  }
  return 'تعذر إنشاء الحساب حاليًا. راجع البيانات واتصال الإنترنت ثم حاول مرة أخرى.';
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    let receivedAuthEvent = false;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      receivedAuthEvent = true;
      if (!mounted) return;
      setSession(nextSession);
      setError(null);
      setLoading(false);
    });

    void supabase.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!mounted || receivedAuthEvent) return;
        setSession(data.session);
        setError(sessionError?.message ?? null);
        setLoading(false);
      })
      .catch(() => {
        if (!mounted || receivedAuthEvent) return;
        setError('تعذر استعادة جلسة تسجيل الدخول. حاول تحديث الصفحة.');
        setLoading(false);
      });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Supabase is not configured');
    setError(null);
    setNotice(null);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) throw signInError;
    } catch (signInError) {
      setError(getSignInErrorMessage(signInError));
      throw signInError;
    }
  }, []);

  const signUp = useCallback(async (input: SignUpInput) => {
    if (!supabase) throw new Error('Supabase is not configured');
    setError(null);
    setNotice(null);

    const phone = normalizeEgyptianPhone(input.phone);
    if (!phone) {
      const validationError = new Error('signup_phone_invalid');
      setError('اكتب رقم هاتف صحيحًا بصيغة مصرية أو دولية.');
      throw validationError;
    }

    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: input.email.trim().toLowerCase(),
        password: input.password,
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            full_name: input.fullName.trim(),
            username: input.username.trim().toLowerCase(),
            phone,
          },
        },
      });
      if (signUpError) throw signUpError;

      // Supabase may intentionally return an empty identities array for an existing email.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error('account_already_exists');
      }

      if (!data.session) {
        setNotice(
          'تم إنشاء الحساب. راجع بريدك الإلكتروني واضغط على رابط التأكيد قبل تسجيل الدخول.',
        );
      }
    } catch (signUpError) {
      setError(getSignUpErrorMessage(signUpError));
      throw signUpError;
    }
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      setError('تعذر تسجيل الخروج. حاول مرة أخرى.');
      throw signOutError;
    }
    setSession(null);
    setNotice(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      configured: isSupabaseConfigured,
      loading,
      session,
      user: session?.user ?? null,
      error,
      notice,
      signIn,
      signUp,
      signOut,
    }),
    [loading, session, error, notice, signIn, signUp, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
