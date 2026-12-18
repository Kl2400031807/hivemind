import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createMemoryStore } from '../src/store.js';
import { createApp } from '../src/app.js';
import { MemoryAgent } from '../src/agent.js';
import { fakeHindsight } from './fake-hindsight.js';

// Production layout: the browser talks to the Vercel frontend, and Vercel
// forwards /api/* to this backend on Render. These tests send the headers
// that path produces.
const FRONTEND = 'https://hivemind-meet.vercel.app';
const BACKEND = 'hivemind-backend.onrender.com';

async function hosted(options = {}) {
  const client = fakeHindsight();
  const app = createApp(createMemoryStore(), {
    behindProxy: true,
    agentFor: (_userId, workspace) => new MemoryAgent(workspace, { client, prefix: 'proxy' }),
    ...options,
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  const call = (path, body, headers = {}) =>
    new Promise((resolve, reject) => {
      const data = body === undefined ? undefined : JSON.stringify(body);
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          path,
          method: data ? 'POST' : 'GET',
          headers: {
            Host: BACKEND,
            'X-Forwarded-Proto': 'https',
            'X-Forwarded-For': '203.0.113.7',
            ...(data && { 'Content-Type': 'application/json' }),
            ...headers,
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

const user = { name: 'Akshaya Datla', email: 'akshaya@example.com', password: 'Render-2026' };

test('requests forwarded by the Vercel frontend can register and sign in', async () => {
  const site = await hosted();
  try {
    const viaFrontend = { Origin: FRONTEND, 'X-Forwarded-Host': 'hivemind-meet.vercel.app' };
    const reg = await site.call('/api/auth/register', user, viaFrontend);
    assert.equal(reg.status, 201);
    const cookie = reg.headers['set-cookie'][0];
    assert.match(cookie, /Secure/);
    assert.match(cookie, /HttpOnly/);
    const me = await site.call('/api/auth/me', undefined, { Cookie: cookie.split(';')[0] });
    assert.equal(me.data.user.email, user.email);
    const login = await site.call(
      '/api/auth/login',
      { email: user.email, password: user.password },
      viaFrontend,
    );
    assert.equal(login.status, 200);
  } finally {
    await site.close();
  }
});

test('ALLOWED_ORIGINS admits a listed site even without a forwarded host', async () => {
  const site = await hosted({ allowedOrigins: [`${FRONTEND}/`] });
  try {
    assert.equal((await site.call('/api/auth/register', user, { Origin: FRONTEND })).status, 201);
  } finally {
    await site.close();
  }
});

test('writes from any other site are rejected', async () => {
  const site = await hosted();
  try {
    const evil = { Origin: 'https://evil.example', 'X-Forwarded-Host': 'hivemind-meet.vercel.app' };
    const res = await site.call('/api/auth/register', user, evil);
    assert.equal(res.status, 403);
    assert.match(res.data.error, /Cross-origin/);
  } finally {
    await site.close();
  }
});
