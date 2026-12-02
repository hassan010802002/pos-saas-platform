// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignInPage } from './sign-in-page';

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
  mocks.useAuth.mockReturnValue({ signIn: mocks.signIn, signUp: mocks.signUp, error: null, notice: null });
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
      error: 'Invalid login credentials',
      notice: null,
    });

    render(<SignInPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid login credentials');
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
  it('creates an account through Supabase Auth', async () => {
    render(<SignInPage />);
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء حساب' }));
    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), {
      target: { value: 'new-user@example.test' },
    });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), {
      target: { value: 'strong-password-123' },
    });
    fireEvent.submit(screen.getByRole('button', { name: 'إنشاء الحساب' }).closest('form')!);

    await waitFor(() => {
      expect(mocks.signUp).toHaveBeenCalledWith('new-user@example.test', 'strong-password-123');
    });
  });
});
