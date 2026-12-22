// Password rules shared by Register and ResetPassword, so a reset cannot set a weaker password.
export interface PasswordRule { label: string; test: (pw: string) => boolean; }

export const PASSWORD_RULES: PasswordRule[] = [
  { label: 'At least 8 characters',              test: pw => pw.length >= 8 },
  { label: 'Contains uppercase letter (A–Z)',     test: pw => /[A-Z]/.test(pw) },
  { label: 'Contains lowercase letter (a–z)',     test: pw => /[a-z]/.test(pw) },
  { label: 'Contains number (0–9)',               test: pw => /[0-9]/.test(pw) },
  { label: 'Contains special character (!@#$…)',  test: pw => /[^A-Za-z0-9]/.test(pw) },
];
