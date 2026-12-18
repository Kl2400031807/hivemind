process.loadEnvFile('backend/.env'); // Hindsight credentials
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createMemoryStore } from '../backend/src/store.js';
import { createApp } from '../backend/src/app.js';
import { randomUUID } from 'node:crypto';
import { MemoryAgent, todayIST } from '../backend/src/agent.js';
import { cloudConfig, createHindsightClient } from '../backend/src/hindsight.js';
import { serveFrontend } from '../backend/src/static.js';

// Record against isolated in-memory accounts. This never changes the Neon database.
const store = createMemoryStore(); // starts empty: no sample data
// Real Hindsight calls (uses your .env credits), in banks separate from your workspace.
const prefix = `hivemind-demo-${randomUUID().slice(0, 8)}`;
// DEMO_DRY_RUN=1 rehearses every step against the offline test double (no credits).
const dryRun = process.env.DEMO_DRY_RUN === '1';
const fake = dryRun
  ? (await import('../backend/tests/fake-hindsight.js')).fakeHindsight()
  : undefined;
const app = createApp(store, {
  agentFor: (_userId, workspace) => {
    const agent = new MemoryAgent(workspace, { prefix, ...(fake && { client: fake }) });
    agent.requireClient();
    return agent;
  },
});
serveFrontend(app, path.resolve('frontend/dist'));
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
await mkdir('docs', { recursive: true });
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    recordVideo: { dir: 'tmp/video', size: { width: 1440, height: 1000 } },
  });
  const page = await context.newPage();
  globalThis.demoPage = page;
  page.setDefaultTimeout(dryRun ? 20000 : 300000); // Live retain and reflect calls can be slow.
  const video = page.video();
  async function caption(text, seconds = 4, keep = false) {
    await page.evaluate((text) => {
      document.getElementById('demo-caption')?.remove();
      const el = document.createElement('div');
      el.id = 'demo-caption';
      el.textContent = text;
      Object.assign(el.style, {
        position: 'fixed',
        bottom: '22px',
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'min(1000px, 90vw)',
        zIndex: '99999',
        background: '#102f29f5',
        color: '#f1f5e7',
        padding: '18px 26px',
        borderRadius: '12px',
        textAlign: 'center',
        font: '500 17px Segoe UI, sans-serif',
        lineHeight: '1.5',
        boxShadow: '0 8px 30px #0003',
        pointerEvents: 'none',
      });
      (document.querySelector('dialog[open]') || document.body).append(el);
    }, text);
    await page.waitForTimeout(seconds * 1000);
    if (!keep) await page.evaluate(() => document.getElementById('demo-caption')?.remove());
  }
  // Live Hindsight work can take a while; label the wait and block until the NEW
  // result is on screen (the old comparison stays rendered while busy).
  async function compareBriefs() {
    const button = page.getByRole('button', { name: 'Compare briefs' });
    await button.click();
    await caption('Hindsight is retaining changes, recalling memories, and reflecting…', 0, true);
    await page
      .locator('button[disabled]', { hasText: 'Compare briefs' })
      .waitFor({ timeout: 5000 })
      .catch(() => {}); // already finished
    await page.locator('button:not([disabled])', { hasText: 'Compare briefs' }).waitFor();
    await page.locator('.after .compare-summary').waitFor();
    await page.evaluate(() => document.getElementById('demo-caption')?.remove());
  }
  const typeIn = (label, text) =>
    page.getByLabel(label, { exact: true }).pressSequentially(text, { delay: 18 });
  const day = (offset) => todayIST(new Date(Date.now() + offset * 86400000));

  // 1 · Login page
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByRole('heading', { name: 'Sign in to your account' }).waitFor();
  await caption('HiveMind · A meeting-prep agent with persistent memory, powered by Hindsight.', 4);
  await caption(
    'Every user signs in to a private workspace. Accounts are stored in PostgreSQL (Neon).',
    4,
  );
  await page.getByRole('button', { name: 'Create an account' }).click();
  await typeIn('Full name', 'Akshaya Datla');
  await typeIn('Email', 'akshaya@hivemind.example');
  await page.getByLabel('Password', { exact: true }).fill('Hive-Mind-2026');
  await page.getByLabel('Confirm password').fill('Hive-Mind-2026');
  await caption('Passwords are hashed with scrypt; sessions use secure HttpOnly cookies.', 3);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('heading', { name: 'A little context goes a long way.' }).waitFor();
  await caption(
    'A brand-new account starts empty. No sample data: everything shown next is entered live.',
    5,
  );

  // 2 · Add a real contact
  await page.getByRole('button', { name: 'People & memory' }).click();
  await page.getByRole('button', { name: 'Add your first person' }).click();
  await typeIn('Full name', 'Neha Kapoor');
  await typeIn('Company', 'Zentrix Logistics');
  await typeIn('Role', 'VP Operations');
  await page.getByRole('dialog').getByRole('button', { name: 'Add person' }).click();
  await page.getByRole('heading', { name: 'Neha Kapoor' }).waitFor();

  // 3 · Two past conversations, with commitments
  await page.getByRole('button', { name: 'Add notes' }).click();
  await typeIn('Conversation title', 'Intro call · warehouse automation');
  await page.getByLabel('Date', { exact: true }).fill(day(-14));
  await page
    .getByLabel('Meeting notes')
    .fill(
      'Neha runs operations for 14 warehouses across South India. Biggest pain: manual cycle counts, with about 6% inventory mismatch every quarter. She is sceptical of AI tools after a failed pilot with another vendor in 2025. Pilot budget is capped at ₹8 lakh this financial year. She prefers short, numbers-first updates over long decks.',
    );
  await page
    .getByLabel('Commitments (optional)')
    .fill(`Send a logistics case study with measured results | You | ${day(-7)}`);
  await caption(
    'After each meeting, save what was discussed and any promises, with an owner and due date.',
    5,
  );
  await page.getByRole('button', { name: 'Save to memory' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });

  await page.getByRole('button', { name: 'Add notes' }).click();
  await typeIn('Conversation title', 'Follow-up · pilot scope');
  await page.getByLabel('Date', { exact: true }).fill(day(-5));
  await page
    .getByLabel('Meeting notes')
    .fill(
      'Neha agreed to a 6-week pilot in the Hosur warehouse only. Their IT head, Karthik, must approve data security and wants all data hosted in India. The case study has not been sent yet. Success metric: cut inventory mismatch from 6% to under 2%.',
    );
  await page
    .getByLabel('Commitments (optional)')
    .fill(`Share the India data-hosting document for Karthik | You | ${day(2)}`);
  await page.getByRole('button', { name: 'Save to memory' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await caption('Each note is retained in Neha’s own Hindsight memory bank.', 4);

  // 4 · Schedule the next meeting
  await page.getByRole('button', { name: 'Meetings', exact: true }).click();
  await page.getByRole('button', { name: 'New meeting' }).click();
  await typeIn('Meeting title', 'Zentrix · Pilot kickoff');
  await page.getByLabel('Date & time (IST)').fill(`${day(0)}T17:30`);
  await page
    .getByLabel('What would you like to achieve?')
    .fill('Confirm the Hosur pilot plan, the success metric and security sign-off.');
  await page.getByRole('button', { name: 'Schedule meeting' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });

  // 5 · Before / after memory
  await page.getByRole('button', { name: /Memory lab/ }).click();
  await compareBriefs();
  await caption(
    'Same meeting. Left: a generic agenda. Right: a brief built from Hindsight memory.',
    8,
  );
  await page.locator('.after .compare-summary').scrollIntoViewIfNeeded();
  await caption(
    'It recalls the budget cap, the India data-hosting requirement and the overdue case study.',
    7,
  );

  // 6 · The brief, and teaching the agent
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await page.getByRole('button', { name: 'Prepare for my next meeting' }).click();
  await caption('Preparing the brief from Hindsight memory…', 0, true);
  await page.getByRole('dialog').waitFor();
  await caption(
    'Overdue promises are flagged exactly; talking points come from what Neha actually said.',
    7,
  );
  await page.getByLabel('Next time, make it').selectOption('detailed');
  await page
    .getByLabel('What should I remember?')
    .fill('Lead with risks to the pilot and any promise I have not kept.');
  await caption('Feedback becomes a lasting preference for every future brief.', 4);
  await page.getByRole('button', { name: 'Remember this feedback' }).click();
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');

  // 7 · Ask the memory
  await page.getByRole('button', { name: 'People & memory' }).click();
  await page
    .getByLabel('Question about this contact')
    .fill('What is Neha worried about, and what have I promised her?');
  await page.getByRole('button', { name: 'Ask memory', exact: true }).click();
  await caption(
    'Ask anything about the relationship. Hindsight recalls and reasons over the history…',
    0,
    true,
  );
  await page.locator('.answer').waitFor();
  await page.locator('.answer').scrollIntoViewIfNeeded();
  await caption(
    'Answers come from this contact’s memory only, with due dates computed exactly.',
    8,
  );

  // 8 · Remove a person
  await page.getByRole('button', { name: 'Add person' }).first().click();
  await typeIn('Full name', 'Rahul Verma');
  await typeIn('Company', 'Old Lead Pvt Ltd');
  await typeIn('Role', 'Procurement');
  await page.getByRole('dialog').getByRole('button', { name: 'Add person' }).click();
  await page.getByRole('heading', { name: 'Rahul Verma' }).waitFor();
  await page.getByRole('button', { name: 'Remove Rahul Verma' }).click();
  await caption(
    'People can be removed too: their records and their Hindsight memory are erased.',
    5,
  );
  await page.getByRole('button', { name: 'Remove person' }).click();
  await page.getByRole('status').filter({ hasText: 'have been removed' }).waitFor();
  await caption('Rahul is gone; Neha and her history are untouched.', 4);

  // 9 · Sign out
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('heading', { name: 'Sign in to your account' }).waitFor();
  await caption(
    'Sign back in any time: the workspace and its memory are waiting. HiveMind · walk in prepared.',
    5,
  );
  await context.close();
  await video.saveAs(dryRun ? 'tmp/demo-dry-run.webm' : 'docs/hivemind-demo.webm');
  console.log(`Saved ${dryRun ? 'tmp/demo-dry-run.webm' : 'docs/hivemind-demo.webm'}`);
} catch (error) {
  await globalThis.demoPage?.screenshot({ path: 'tmp/demo-error.png' }).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  // Remove the throwaway Hindsight banks this recording created.
  try {
    if (dryRun) throw new Error('dry run: nothing to clean up');
    const hs = createHindsightClient(cloudConfig());
    for (const { bank_id } of (await hs.check()).banks)
      if (bank_id.startsWith(`${prefix}-`)) await hs.deleteBank(bank_id);
    console.log(`Cleaned up Hindsight banks ${prefix}-*`);
  } catch (error) {
    console.warn('Could not clean up demo banks:', error.message);
  }
  await new Promise((resolve) => server.close(resolve));
  store.close();
}
