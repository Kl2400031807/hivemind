import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore, emptyWorkspace } from '../server/store.js';
import { createApp } from '../server/app.js';
import { MemoryAgent } from '../server/agent.js';
import { fakeHindsight } from './fake-hindsight.js';
import { createSeed } from './fixtures/sample-data.js';

const fakeAgents = (prefix = 'api') => {
  const client = fakeHindsight();
  return { agentFor: (_userId, workspace) => new MemoryAgent(workspace, { client, prefix }) };
};

async function serve(appOptions) {
  const store = createMemoryStore({ seed: appOptions.seed || createSeed });
  const app = createApp(store, appOptions);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  // A tiny client that keeps the session cookie like a browser would.
  const client = () => {
    let cookie = '';
    const request = async (url, body, method = 'POST', headers = {}) => {
      const r = await fetch(base + url, {
        method: body === undefined ? 'GET' : method,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(cookie ? { Cookie: cookie } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const set = r.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
      return { status: r.status, data: await r.json(), headers: r.headers };
    };
    request.cookie = () => cookie;
    return request;
  };
  return { store, server, base, client, close: () => new Promise((r) => server.close(r)) };
}

const account = (n = 1) => ({
  name: `Test User ${n}`,
  email: `user${n}@example.com`,
  password: 'Sup3r-secret',
});

async function fixture(fn, appOptions = fakeAgents()) {
  const ctx = await serve(appOptions);
  try {
    const request = ctx.client();
    assert.equal((await request('auth/register', account())).status, 201);
    await fn(request, ctx);
  } finally {
    await ctx.close();
  }
}

test('sign-up stores a hashed password, signs in, and protects every data route', async () => {
  const ctx = await serve(fakeAgents());
  try {
    const anon = ctx.client();
    assert.equal((await anon('workspace')).status, 401);
    assert.equal((await anon('auth/me')).status, 401);
    const user = ctx.client();
    const reg = await user('auth/register', { ...account(), remember: true });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.email, 'user1@example.com');
    assert.equal(reg.data.user.passwordHash, undefined);
    const cookie = reg.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.match(cookie, /Max-Age=2592000/);
    const stored = await ctx.store.users.findByEmail('USER1@example.com');
    assert.match(stored.passwordHash, /^scrypt\$/);
    assert.ok(!stored.passwordHash.includes('Sup3r-secret'));
    assert.equal((await user('auth/me')).data.user.name, 'Test User 1');
    assert.equal((await user('workspace')).data.preferences.name, 'Test');
  } finally {
    await ctx.close();
  }
});

test('registration rejects weak passwords, bad emails, and duplicate accounts', async () => {
  const ctx = await serve(fakeAgents());
  try {
    const r = ctx.client();
    assert.equal((await r('auth/register', { ...account(), password: 'short1' })).status, 400);
    assert.equal((await r('auth/register', { ...account(), password: 'lettersonly' })).status, 400);
    assert.equal((await r('auth/register', { ...account(), email: 'not-an-email' })).status, 400);
    assert.equal((await r('auth/register', account())).status, 201);
    const dup = await ctx.client()('auth/register', { ...account(), email: 'USER1@example.com' });
    assert.equal(dup.status, 409);
    assert.match(dup.data.error, /already exists/);
  } finally {
    await ctx.close();
  }
});

test('sign-in checks the password, sign-out ends the session, and users are isolated', async () => {
  const ctx = await serve(fakeAgents());
  try {
    const first = ctx.client();
    await first('auth/register', account(1));
    await first('contacts', { name: 'Private Person', company: 'Secret Co', role: 'CFO' });
    await first('auth/logout', {});
    assert.equal((await first('workspace')).status, 401);

    const wrong = await ctx.client()('auth/login', {
      email: 'user1@example.com',
      password: 'nope',
    });
    const unknown = await ctx.client()('auth/login', {
      email: 'ghost@example.com',
      password: 'Sup3r-secret',
    });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.data.error, unknown.data.error); // no account enumeration

    const again = ctx.client();
    const login = await again('auth/login', {
      email: 'USER1@example.com',
      password: 'Sup3r-secret',
    });
    assert.equal(login.status, 200);
    assert.ok(!/Max-Age/.test(login.headers.get('set-cookie'))); // not remembered
    const mine = (await again('workspace')).data.contacts.map((c) => c.name);
    assert.ok(mine.includes('Private Person'));

    const second = ctx.client();
    await second('auth/register', account(2));
    const theirs = (await second('workspace')).data.contacts.map((c) => c.name);
    assert.ok(!theirs.includes('Private Person'));
  } finally {
    await ctx.close();
  }
});

test('sign-in attempts are rate limited', async () => {
  const ctx = await serve({ ...fakeAgents(), authRateLimit: { limit: 3, windowMs: 60000 } });
  try {
    const r = ctx.client();
    for (let i = 0; i < 3; i++)
      assert.equal((await r('auth/login', { email: 'a@b.co', password: 'x' })).status, 401);
    assert.equal((await r('auth/login', { email: 'a@b.co', password: 'x' })).status, 429);
  } finally {
    await ctx.close();
  }
});

test('full meeting workflow retains outcomes, feedback, and commitment completion', () =>
  fixture(async (request) => {
    const person = await request('contacts', {
      name: 'Maya Rao',
      company: 'Test Co',
      role: 'Product lead',
    });
    assert.equal(person.status, 201);
    const m = await request('meetings', {
      contactId: person.data.id,
      title: 'Pilot review',
      date: new Date().toISOString(),
      duration: 30,
      location: 'Office',
      objective: 'Agree on scope',
    });
    assert.equal(m.status, 201);
    const n = await request('notes', {
      contactId: person.data.id,
      meetingId: m.data.id,
      title: 'Scope agreed',
      date: new Date().toISOString(),
      content: 'Maya prefers concise briefs. The pilot will include 50 users.',
      actions: [{ title: 'Send the scope', owner: 'You', due: '2026-12-20' }],
    });
    assert.equal(n.status, 201);
    const b = await request('briefs', { meetingId: m.data.id });
    assert.equal(b.data.provider, 'hindsight');
    assert.match(JSON.stringify(b.data.recalled), /Maya prefers concise briefs/);
    assert.equal(b.data.sources.length, 1);
    const feedback = await request('feedback', {
      briefId: b.data.id,
      style: 'detailed',
      comment: 'Prioritize implementation risks.',
    });
    assert.equal(feedback.status, 201);
    let ws = (await request('workspace')).data;
    assert.equal(ws.meetings.find((x) => x.id === m.data.id).status, 'completed');
    const action = ws.actions.find((x) => x.noteId === n.data.id);
    assert.equal((await request(`actions/${action.id}`, { status: 'done' }, 'PATCH')).status, 200);
    ws = (await request('workspace')).data;
    assert.equal(ws.preferences.style, 'detailed');
    assert.equal(ws.actions.find((x) => x.id === action.id).status, 'done');
    assert.equal(ws.sync, undefined);
  }));

test('invalid dates, unknown contacts, and cross-contact meeting notes are rejected', () =>
  fixture(async (request) => {
    const payload = {
      contactId: 'missing',
      title: 'Bad note',
      date: new Date().toISOString(),
      content: 'Some notes',
    };
    assert.equal((await request('notes', payload)).status, 404);
    assert.equal(
      (await request('notes', { ...payload, contactId: 'priya', date: 'bad' })).status,
      400,
    );
    assert.equal(
      (await request('notes', { ...payload, contactId: 'priya', meetingId: 'stack-sync' })).status,
      400,
    );
    assert.equal(
      (
        await request('notes', {
          ...payload,
          contactId: 'priya',
          actions: [{ title: 'Invalid date', owner: 'You', due: '2026-02-30' }],
        })
      ).status,
      400,
    );
    assert.equal((await request('actions/missing', { status: 'done' }, 'PATCH')).status, 404);
    assert.equal(
      (await request('notes', { ...payload, contactId: 'priya', content: ' ' })).status,
      400,
    );
  }));

test('cross-origin browser mutations are blocked and sync reaches every contact', () =>
  fixture(async (request) => {
    const blocked = await request('contacts', { name: 'X', company: 'Y', role: 'Z' }, 'POST', {
      Origin: 'https://untrusted.example',
    });
    assert.equal(blocked.status, 403);
    const synced = await request('sync', {});
    assert.equal(synced.data.ok, true);
    assert.equal(synced.data.results.length, 4);
    assert.equal((await request('workspace')).data.integration.pending, 0);
  }));

test('a disconnected server saves records but refuses to imitate memory', () =>
  fixture(
    async (request) => {
      const note = await request('notes', {
        contactId: 'priya',
        title: 'Saved first',
        date: new Date().toISOString(),
        content: 'A record.',
      });
      assert.equal(note.status, 201);
      assert.match(note.data.sync.warning, /not yet in Hindsight.*HINDSIGHT_API_KEY/);
      assert.equal((await request('briefs', { meetingId: 'nova-review' })).status, 503);
      assert.equal((await request('ask', { contactId: 'priya', question: 'Budget?' })).status, 503);
      assert.equal((await request('sync', {})).status, 503);
      assert.equal((await request('health')).data.configured, false);
    },
    { config: { configured: false, prefix: 'api' } },
  ));

test('memory endpoints are rate limited and unknown Host headers are rejected', async () => {
  const ctx = await serve({ ...fakeAgents('rl'), aiRateLimit: { limit: 2, windowMs: 60000 } });
  try {
    const request = ctx.client();
    await request('auth/register', account());
    const ask = () => request('ask', { contactId: 'priya', question: 'Any promises?' });
    assert.equal((await ask()).status, 200);
    assert.equal((await ask()).status, 200);
    const limited = await ask();
    assert.equal(limited.status, 429);
    assert.ok(limited.headers.get('retry-after'));
    const { port } = ctx.server.address();
    const rebind = await new Promise((resolve, reject) => {
      import('node:http').then(({ request: raw }) => {
        const r = raw(
          { host: '127.0.0.1', port, path: '/api/health', headers: { Host: 'evil.example:80' } },
          resolve,
        );
        r.on('error', reject);
        r.end();
      });
    });
    assert.equal(rebind.statusCode, 403);
  } finally {
    await ctx.close();
  }
});

test('a new account starts with an empty workspace (no sample data)', async () => {
  const ctx = await serve({ ...fakeAgents(), seed: emptyWorkspace });
  try {
    const r = ctx.client();
    await r('auth/register', account());
    const w = (await r('workspace')).data;
    for (const key of ['contacts', 'meetings', 'notes', 'actions', 'briefs'])
      assert.deepEqual(w[key], [], key);
    assert.equal(w.preferences.name, 'Test');
    const first = await r('contacts', { name: 'Maya Rao', company: 'Acme', role: 'CTO' });
    const second = await r('contacts', { name: 'Ravi K', company: 'Beta', role: 'CEO' });
    assert.notEqual(first.data.color, second.data.color);
  } finally {
    await ctx.close();
  }
});

test('removing a person deletes their records and erases their Hindsight bank', () => {
  const agents = fakeAgents('rm');
  let client;
  return fixture(
    async (request) => {
      const before = (await request('workspace')).data;
      assert.ok(before.notes.some((n) => n.contactId === 'priya'));
      await request('sync', {});
      const removed = await request('contacts/priya', {}, 'DELETE');
      assert.equal(removed.status, 200);
      assert.equal(removed.data.memoryDeleted, true);
      assert.ok(removed.data.removed.notes > 0);
      const after = (await request('workspace')).data;
      assert.ok(!after.contacts.some((c) => c.id === 'priya'));
      for (const key of ['meetings', 'notes', 'actions', 'briefs', 'feedback'])
        assert.ok(!after[key].some((x) => x.contactId === 'priya'), key);
      assert.ok(after.contacts.some((c) => c.id === 'arjun')); // others untouched
      assert.equal(after.integration.pending, 0);
      assert.ok(client.calls.some(([op, bank]) => op === 'deleteBank' && bank === 'rm-priya'));
      assert.equal((await request('contacts/priya', {}, 'DELETE')).status, 404);
    },
    {
      agentFor: (userId, workspace) => {
        const agent = agents.agentFor(userId, workspace);
        client = agent.client;
        return agent;
      },
    },
  );
});

test('a person is not removed if their Hindsight memory cannot be erased', () => {
  const agents = fakeAgents('fail');
  return fixture(
    async (request) => {
      await request('sync', {});
      const res = await request('contacts/priya', {}, 'DELETE');
      assert.equal(res.status, 502);
      assert.ok((await request('workspace')).data.contacts.some((c) => c.id === 'priya'));
    },
    {
      agentFor: (userId, workspace) => {
        const agent = agents.agentFor(userId, workspace);
        agent.client.deleteBank = async () => {
          throw Object.assign(new Error('Hindsight Cloud unavailable'), { status: 502 });
        };
        return agent;
      },
    },
  );
});
