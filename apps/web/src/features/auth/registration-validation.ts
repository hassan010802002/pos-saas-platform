export interface SignUpInput {
  fullName: string;
  username: string;
  phone: string;
  email: string;
  password: string;
}

const USERNAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,23}$/;
const E164_PATTERN = /^\+[1-9]\d{7,14}$/;
const EGYPT_MOBILE_PATTERN = /^01[0125]\d{8}$/;

export function normalizeEgyptianPhone(value: string): string | null {
  const input = value.trim();
  if (!input) return null;

  const digits = input.replace(/\D/g, '');
  let normalized: string;

  if (input.startsWith('+')) {
    normalized = `+${digits}`;
  } else if (digits.startsWith('00')) {
    normalized = `+${digits.slice(2)}`;
  } else if (EGYPT_MOBILE_PATTERN.test(digits)) {
    normalized = `+20${digits.slice(1)}`;
  } else if (digits.startsWith('20') && digits.length === 12) {
    normalized = `+${digits}`;
  } else {
    return null;
  }

  return E164_PATTERN.test(normalized) ? normalized : null;
}

export function isValidUsername(value: string): boolean {
  return USERNAME_PATTERN.test(value.trim());
}

export function validateSignUpInput(input: SignUpInput): string | null {
  if (input.fullName.trim().length < 2 || input.fullName.trim().length > 100) {
    return 'اكتب الاسم بالكامل بشكل صحيح (من حرفين إلى 100 حرف).';
  }

  if (!isValidUsername(input.username)) {
    return 'اسم المستخدم يجب أن يكون من 3 إلى 24 حرفًا إنجليزيًا أو رقمًا، ويمكن استخدام النقطة والشرطة والشرطة السفلية.';
  }

  if (!normalizeEgyptianPhone(input.phone)) {
    return 'اكتب رقم موبايل مصري صحيحًا مثل 01012345678 أو رقمًا دوليًا يبدأ بعلامة +.';
  }

  if (input.password.length < 8 || input.password.length > 128) {
    return 'كلمة المرور يجب أن تكون بين 8 و128 حرفًا.';
  }

  return null;
}
