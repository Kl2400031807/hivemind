import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const PASSWORD = 'Meeting-prep-2026';

// Every test creates its own account through the real sign-up form.
async function signUp(page, name = 'Akshay Rao') {
  const email = `test-${randomUUID().slice(0, 8)}@example.com`;
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(
    page.getByRole('heading', { name: 'A little context goes a long way.' }),
  ).toBeVisible();
  return email;
}

test('sign-in page, validation, sign-up, sign-out and sign-in again', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/sign-in.png' });
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill('Akshay Rao');
  await page.getByLabel('Email').fill('akshay@example.com');
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByLabel('Confirm password').fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toContainText('at least 8 characters');
  await page.screenshot({ path: 'docs/screenshots/register.png' });
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  const email = await signUp(page);
  await page.getByRole('button', { name: 'New meeting' }).waitFor();
  await expect(page.locator('.profile')).toContainText(email);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('Wrong-password-1');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Incorrect email or password');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Welcome back, Akshay.', { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Welcome back, Akshay.', { exact: false })).toBeVisible();
});

test('dashboard, brief export, learning feedback, and memory comparison work', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await signUp(page);
  await page.screenshot({ path: 'docs/screenshots/dashboard.png', fullPage: true });
  await page.getByRole('button', { name: 'Prepare for my next meeting' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('Hindsight AI', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('dialog').getByText(/Overdue: Send the revised pricing proposal/),
  ).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/brief.png', fullPage: true });
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export brief' }).click();
  expect((await downloadPromise).suggestedFilename()).toBe('hivemind-meeting-brief.md');
  await page.getByLabel('Next time, make it').selectOption('detailed');
  await page
    .getByLabel('What should I remember?')
    .fill('Start with budget risks and missed commitments.');
  await page.getByRole('button', { name: 'Remember this feedback' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('button', { name: 'Memory lab' }).click();
  await page.getByRole('button', { name: 'Compare briefs' }).click();
  await expect(page.locator('.after')).toContainText(
    'Start with budget risks and missed commitments.',
  );
  await expect(page.locator('.before')).toContainText('0 saved interactions used');
  await expect(page.locator('.after')).toContainText('3 saved interactions used');
  await page.screenshot({ path: 'docs/screenshots/memory-lab.png', fullPage: true });
  expect(errors).toEqual([]);
});

test('add a contact, schedule a meeting, retain outcome, recall, and complete a commitment', async ({
  page,
}) => {
  await signUp(page);
  await page.getByRole('button', { name: 'People & memory' }).click();
  await page.getByRole('button', { name: 'Add person', exact: true }).click();
  await page.getByLabel('Full name').fill('Maya Rao');
  await page.getByLabel('Company', { exact: true }).fill('Testworks');
  await page.getByLabel('Role', { exact: true }).fill('Founder');
  await page.getByRole('dialog').getByRole('button', { name: 'Add person' }).click();
  await expect(page.getByRole('heading', { name: 'Maya Rao' })).toBeVisible();
  await page.getByRole('button', { name: 'Meetings', exact: true }).click();
  await page.getByRole('button', { name: 'New meeting' }).click();
  await page.getByLabel('Meeting title').fill('Testworks pilot review');
  await page.getByLabel('Who are you meeting?').selectOption({ label: 'Maya Rao · Testworks' });
  await page.getByLabel('What would you like to achieve?').fill('Agree on pilot scope.');
  await page.getByRole('button', { name: 'Schedule meeting' }).click();
  const meeting = page.locator('.meeting-list-item').filter({ hasText: 'Testworks pilot review' });
  await meeting.getByRole('button', { name: 'Log outcome' }).click();
  await page
    .getByLabel('Meeting notes')
    .fill('Maya approved a pilot with 75 users and prefers a one-page brief.');
  await page
    .getByLabel('Commitments (optional)')
    .fill('Send approved pilot scope | You | 2026-12-30');
  await page.getByRole('button', { name: 'Save to memory' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('button', { name: 'People & memory' }).click();
  await page.getByRole('button', { name: /MR Maya Rao/ }).click();
  await expect(page.locator('.timeline-panel')).toContainText('75 users');
  await page
    .getByRole('textbox', { name: 'Question about this contact' })
    .fill('How many users are in the pilot?');
  await page.getByRole('button', { name: 'Ask memory', exact: true }).click();
  await expect(page.locator('.answer')).toContainText('75 users');
  await page.reload();
  await page.getByRole('button', { name: /Follow-ups/ }).click();
  await page.getByRole('button', { name: 'Complete Send approved pilot scope' }).click();
  await page.getByRole('button', { name: 'Completed', exact: true }).click();
  await expect(page.locator('.action-row')).toContainText('Send approved pilot scope');

  // Remove the person: confirmation lists what is deleted, then they are gone.
  await page.getByRole('button', { name: 'People & memory' }).click();
  await page.getByRole('button', { name: /Maya Rao/ }).click();
  await page.getByRole('button', { name: 'Remove Maya Rao' }).click();
  await expect(page.getByRole('dialog')).toContainText('cannot be undone');
  await page.screenshot({ path: 'docs/screenshots/remove-person.png' });
  await page.getByRole('button', { name: 'Remove person' }).click();
  await expect(page.getByRole('status')).toContainText(
    'Maya Rao and their memory have been removed',
  );
  await expect(page.getByRole('button', { name: /Maya Rao/ })).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'People & memory' }).click();
  await expect(page.getByRole('button', { name: /Maya Rao/ })).toHaveCount(0);
});

test('mobile layout has no page overflow and dialogs work with keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: 'docs/screenshots/sign-in-mobile.png', fullPage: true });
  await signUp(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: 'docs/screenshots/mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'New meeting' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
});
