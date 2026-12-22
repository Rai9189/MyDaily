import { test, expect, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { skipPinLock } from './helpers';

const { VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, E2E_EMAIL, E2E_PASSWORD } =
  process.env as Record<string, string>;

// Own sessions, not the shared storageState: these tests sign out and expire tokens.
test.use({ storageState: { cookies: [], origins: [] } });

async function newDevice() {
  const client = createClient(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email: E2E_EMAIL, password: E2E_PASSWORD });
  if (error) throw error;
  return { client, session: data.session };
}

async function openAppWith(page: Page, session: object) {
  const key = `sb-${new URL(VITE_SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
  await page.goto('/login');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(session)]);
  await skipPinLock(page);
}

test('signing out keeps other devices signed in', async ({ page }) => {
  const phone = await newDevice();
  const laptop = await newDevice();
  await openAppWith(page, laptop.session);

  // The Profile page button is the mobile one
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await page.getByRole('button', { name: 'Sign Out' }).last().click();
  await expect(page).toHaveURL(/\/login/);

  const { error: laptopError } = await laptop.client.auth.refreshSession();
  expect(laptopError).not.toBeNull();
  const { error: phoneError } = await phone.client.auth.refreshSession();
  expect(phoneError).toBeNull();
});

test('an expired token with no network waits instead of showing the login page', async ({ page }) => {
  test.setTimeout(90_000);
  const { session } = await newDevice();
  await page.route('**/auth/v1/token**', (route) => route.abort());
  await openAppWith(page, { ...session, expires_at: Math.floor(Date.now() / 1000) - 3600 });
  await page.goto('/notes');

  await expect(page.getByText(/You are still signed in/)).toBeVisible({ timeout: 45_000 });
  // The old code gave up and redirected 10 s after the first failure
  await page.waitForTimeout(12_000);
  await expect(page).toHaveURL(/\/notes/);

  await page.unroute('**/auth/v1/token**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByPlaceholder(/Search/).first()).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/notes/);
});

test('typing in a checklist does not rewrite other text next to the cursor', async ({ page }) => {
  const { session } = await newDevice();
  await openAppWith(page, session);
  await page.goto('/notes/new');
  await page.locator('.ProseMirror').click();
  await page.getByTitle('Checklist').click();

  const item = page.locator('.ProseMirror li');
  await expect(item).toHaveCount(1);
  await page.keyboard.type('buy milk');
  await expect(item).toHaveText('buy milk');
  await expect(item.locator('label')).toHaveText('');
  await expect(item.getByRole('checkbox', { name: /buy milk/ })).toBeVisible();

  await item.getByRole('checkbox').click();
  await expect(item).toHaveAttribute('data-checked', 'true');
  await page.keyboard.press('Enter');
  await page.keyboard.type('eggs');
  await expect(item).toHaveCount(2);
  await expect(item.nth(1)).toHaveText('eggs');
});
