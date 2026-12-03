// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignInPage } from './sign-in-page';
import { normalizeEgyptianPhone, validateSignUpInput } from './registration-validation';

const mocks = vi.hoisted(() => ({
  signIn: vi.fn(),
  signUp: vi.fn(),
  useAuth: vi.fn(),
}));

vi.mock('./auth-context', () => ({
  useAuth: mocks.useAuth,
}));

afterEach(() => cleanup());

beforeEach(() => {
  vi.clearAllMocks();
  mocks.signIn.mockResolvedValue(undefined);
  mocks.signUp.mockResolvedValue(undefined);
  mocks.useAuth.mockReturnValue({
    signIn: mocks.signIn,
    signUp: mocks.signUp,
    error: null,
    notice: null,
  });
});

describe('SignInPage', () => {
  it('submits normalized email and password through the auth provider', async () => {
    render(<SignInPage />);

    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), {
      target: { value: '  operator@example.test  ' },
    });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), {
      target: { value: 'correct-horse-battery' },
    });
    fireEvent.submit(screen.getByRole('button', { name: 'دخول إلى المنصة' }).closest('form')!);

    await waitFor(() => {
      expect(mocks.signIn).toHaveBeenCalledWith('operator@example.test', 'correct-horse-battery');
    });
  });

  it('shows authentication errors accessibly', () => {
    mocks.useAuth.mockReturnValue({
      signIn: mocks.signIn,
      signUp: mocks.signUp,
      error: 'تعذر تسجيل الدخول.',
      notice: null,
    });

    render(<SignInPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('تعذر تسجيل الدخول.');
  });

  it('lets the user reveal and hide the password', () => {
    render(<SignInPage />);
    const password = screen.getByLabelText('كلمة المرور');
    expect(password).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: 'إظهار كلمة المرور' }));
    expect(password).toHaveAttribute('type', 'text');

    fireEvent.click(screen.getByRole('button', { name: 'إخفاء كلمة المرور' }));
    expect(password).toHaveAttribute('type', 'password');
  });
});

describe('Sign-up mode', () => {
  function fillRegistrationForm() {
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء حساب' }));
    fireEvent.change(screen.getByLabelText('الاسم بالكامل'), {
      target: { value: 'Test User' },
    });
    fireEvent.change(screen.getByLabelText('اسم المستخدم'), {
      target: { value: 'Test_User' },
    });
    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), {
      target: { value: ' New-User@example.test ' },
    });
    fireEvent.change(screen.getByLabelText('رقم الهاتف'), {
      target: { value: '01012345678' },
    });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), {
      target: { value: 'strong-password-123' },
    });
    fireEvent.change(screen.getByLabelText('تأكيد كلمة المرور'), {
      target: { value: 'strong-password-123' },
    });
  }

  it('creates an account with all required profile fields and normalized identity values', async () => {
    render(<SignInPage />);
    fillRegistrationForm();

    const submit = screen.getByRole('button', { name: 'إنشاء الحساب' });
    expect(submit).toBeEnabled();
    fireEvent.submit(submit.closest('form')!);

    await waitFor(() => {
      expect(mocks.signUp).toHaveBeenCalledWith({
        fullName: 'Test User',
        username: 'test_user',
        phone: '+201012345678',
        email: 'new-user@example.test',
        password: 'strong-password-123',
      });
    });
  });

  it('does not enable submission when passwords do not match', () => {
    render(<SignInPage />);
    fillRegistrationForm();
    fireEvent.change(screen.getByLabelText('تأكيد كلمة المرور'), {
      target: { value: 'different-password' },
    });
    expect(screen.getByRole('button', { name: 'إنشاء الحساب' })).toBeDisabled();
    expect(screen.getByText('كلمتا المرور غير متطابقتين.')).toBeInTheDocument();
  });

  it('does not enable submission for an invalid username or phone number', () => {
    render(<SignInPage />);
    fillRegistrationForm();
    fireEvent.change(screen.getByLabelText('اسم المستخدم'), {
      target: { value: 'ab' },
    });
    fireEvent.change(screen.getByLabelText('رقم الهاتف'), {
      target: { value: '12345' },
    });
    expect(screen.getByRole('button', { name: 'إنشاء الحساب' })).toBeDisabled();
  });
});

describe('registration validation', () => {
  it('normalizes common Egyptian mobile number formats to E.164', () => {
    expect(normalizeEgyptianPhone('01012345678')).toBe('+201012345678');
    expect(normalizeEgyptianPhone('+20 101 234 5678')).toBe('+201012345678');
    expect(normalizeEgyptianPhone('00201012345678')).toBe('+201012345678');
  });

  it('rejects invalid phone formats and accepts supported Egyptian mobile prefixes', () => {
    expect(normalizeEgyptianPhone('12345')).toBeNull();
    expect(normalizeEgyptianPhone('01112345678')).toBe('+201112345678');
  });

  it('validates the mandatory profile fields and password length', () => {
    expect(
      validateSignUpInput({
        fullName: 'A',
        username: 'valid_user',
        phone: '01012345678',
        email: 'person@example.test',
        password: 'short',
      }),
    ).toContain('الاسم بالكامل');
  });
});
