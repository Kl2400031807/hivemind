import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHandler } from '../api/index.js';
import { createMemoryStore } from '../server/store.js';
import { MemoryAgent } from '../server/agent.js';
import { fakeHindsight } from './fake-hindsight.js';

// Serves the Vercel function handler the way Vercel does: behind an HTTPS
// proxy, on the deployment's own host name.
async function vercelLike(makeStore) {
  const client = fakeHindsight();
  const handler = createHandler(makeStore, {
    agentFor: (_userId, workspace) => new MemoryAgent(workspace, { client, prefix: 'vercel' }),
  });
  const server = http.createServer(handler).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  const call = (path, body, cookie) =>
    new Promise((resolve, reject) => {
      const data = body === undefined ? undefined : JSON.stringify(body);
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          path,
          method: data ? 'POST' : 'GET',
          headers: {
            Host: 'hivemind-meet.vercel.app',
            Origin: 'https://hivemind-meet.vercel.app',
            'X-Forwarded-Proto': 'https',
            'X-Forwarded-For': '203.0.113.7',
            ...(data && { 'Content-Type': 'application/json' }),
            ...(cookie && { Cookie: cookie }),
          },
        },
        (res) => {
          let text = '';
          res.on('data', (c) => (text += c));
          res.on('end', () =>
            resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(text) }),
          );
        },
      );
      req.on('error', reject);
      req.end(data);
    });
  return { call, close: () => new Promise((r) => server.close(r)) };
}

test('on Vercel the API answers JSON on the deployment host with Secure cookies', async () => {
  const site = await vercelLike(async () => createMemoryStore());
  try {
    assert.equal((await site.call('/api/health')).status, 200);
    const reg = await site.call('/api/auth/register', {
      name: 'Akshaya Datla',
      email: 'akshaya@example.com',
      password: 'Vercel-2026',
    });
    assert.equal(reg.status, 201);
    const cookie = reg.headers['set-cookie'][0];
    assert.match(cookie, /Secure/);
    assert.match(cookie, /HttpOnly/);
    const me = await site.call('/api/auth/me', undefined, cookie.split(';')[0]);
    assert.equal(me.data.user.email, 'akshaya@example.com');
    const login = await site.call('/api/auth/login', {
      email: 'akshaya@example.com',
      password: 'Vercel-2026',
    });
    assert.equal(login.status, 200);
  } finally {
    await site.close();
  }
});

test('a database failure on Vercel returns a JSON error, and the next request retries', async () => {
  let attempts = 0;
  const site = await vercelLike(async () => {
    attempts += 1;
    if (attempts === 1) throw new Error('connect ETIMEDOUT');
    return createMemoryStore();
  });
  try {
    const first = await site.call('/api/auth/login', { email: 'a@b.co', password: 'x' });
    assert.equal(first.status, 500);
    assert.match(first.data.error, /database|DATABASE_URL/);
    const second = await site.call('/api/health');
    assert.equal(second.status, 200);
    assert.equal(attempts, 2);
  } finally {
    await site.close();
  }
});
