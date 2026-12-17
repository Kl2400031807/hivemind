import test from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { createMemoryWorkspace, createStore } from '../server/store.js';
import { MemoryAgent, genericBrief, isOverdue, withDueStatus } from '../server/agent.js';
import { cloudConfig } from '../server/hindsight.js';
import { createSeed } from './fixtures/sample-data.js';
import { fakeHindsight } from './fake-hindsight.js';

const setup = async (fn, client = fakeHindsight()) => {
  const store = createMemoryWorkspace(createSeed());
  await fn({ store, client, agent: new MemoryAgent(store, { client, prefix: 'test' }) });
};
const disconnected = { configured: false, prefix: 'test' };

test('due today is not overdue and uses IST across the UTC boundary', () => {
  const now = new Date('2026-12-17T19:00:00Z');
  assert.equal(isOverdue({ due: '2026-12-17', status: 'open' }, now), true);
  assert.equal(isOverdue({ due: '2026-12-18', status: 'open' }, now), false);
  assert.equal(isOverdue({ due: '2026-12-17', status: 'done' }, now), false);
});

test('memory store rolls back a failed update', async () => {
  const store = createMemoryWorkspace(createSeed());
  await store.update((s) => {
    s.preferences.name = 'Kept';
  });
  await assert.rejects(
    store.update((s) => {
      s.preferences.name = 'Bad update';
      throw new Error('rollback');
    }),
  );
  assert.equal((await store.read()).preferences.name, 'Kept');
});

// Runs against the real PostgreSQL in DATABASE_URL, using throwaway tables with
// a random prefix that are dropped afterwards. The app's own tables are untouched.
test(
  'PostgreSQL stores accounts and per-user workspaces, persists, rolls back, and serializes writers',
  { skip: !process.env.DATABASE_URL && 'DATABASE_URL not set' },
  async () => {
    const prefix = `t${randomUUID().replaceAll('-', '').slice(0, 10)}_`;
    let store = await createStore({ prefix });
    try {
      const alice = await store.users.create({
        name: 'Alice Rao',
        email: 'Alice@Example.com',
        passwordHash: 'scrypt$hash',
      });
      const bob = await store.users.create({
        name: 'Bob Iyer',
        email: 'bob@example.com',
        passwordHash: 'scrypt$hash',
      });
      assert.equal(alice.email, 'alice@example.com');
      await assert.rejects(
        store.users.create({ name: 'Dup', email: 'ALICE@example.com', passwordHash: 'x' }),
        (e) => e.status === 409,
      );
      const space = store.workspace(alice.id);
      await space.update((s) => {
        s.preferences.instructions = 'Persistence check';
      });
      await assert.rejects(
        space.update((s) => {
          s.preferences.instructions = 'Bad update';
          throw new Error('rollback');
        }),
      );
      // Concurrent writers must not lose each other's changes (row lock).
      await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          space.update((s) => {
            s.contacts.push({ id: `concurrent-${i}` });
          }),
        ),
      );
      const expires = new Date(Date.now() + 60000);
      await store.sessions.create(alice.id, 'token-hash', expires);
      await store.close();
      store = await createStore({ prefix });
      const state = await store.workspace(alice.id).read();
      assert.equal(state.preferences.name, 'Alice');
      assert.equal(state.preferences.instructions, 'Persistence check');
      assert.equal(state.contacts.filter((c) => c.id.startsWith('concurrent-')).length, 5);
      // Users are isolated from each other.
      const other = await store.workspace(bob.id).read();
      assert.equal(other.preferences.name, 'Bob');
      assert.equal(other.contacts.filter((c) => c.id.startsWith('concurrent-')).length, 0);
      assert.equal((await store.sessions.findUser('token-hash')).id, alice.id);
      await store.sessions.delete('token-hash');
      assert.equal(await store.sessions.findUser('token-hash'), null);
      assert.equal(
        (await store.users.findByEmail('ALICE@example.com')).passwordHash,
        'scrypt$hash',
      );
    } finally {
      await store.drop();
      await store.close();
    }
  },
);

test('briefs come from Hindsight, with recalled evidence and exact overdue checks', () =>
  setup(async ({ store, client, agent }) => {
    const meeting = (await store.read()).meetings[0];
    const brief = await agent.prepare(meeting);
    assert.equal(brief.provider, 'hindsight');
    assert.deepEqual(brief.talkingPoints, ['Discuss the revised pilot scope.']);
    assert.ok(brief.recalled.length > 0);
    assert.equal(brief.sources.length, 3);
    assert.match(brief.watchouts[0], /Overdue.*pricing/);
    await store.update((s) => {
      s.actions.find((a) => a.id === 'action-proposal').status = 'done';
      s.preferences.instructions = 'Start with budget risks.';
    });
    const next = await agent.prepare(meeting);
    assert.ok(!next.watchouts.some((w) => w.startsWith('Overdue:')));
    assert.equal(next.approach, 'Start with budget risks.');
    assert.match(client.calls.at(-1)[3].context, /Start with budget risks/);
  }));

test('sync uses stable document IDs, sends only changes, and isolates banks', () =>
  setup(async ({ store, client, agent }) => {
    assert.ok((await agent.sync('priya')).synced > 0);
    assert.equal(client.calls[1][1], 'test-priya');
    assert.ok(client.calls[1][2].every((d) => d.document_id));
    assert.doesNotMatch(JSON.stringify(client.calls), /Arjun/);
    assert.equal((await agent.sync('priya')).synced, 0);
    await store.update((s) => {
      s.actions[0].status = 'done';
    });
    assert.equal((await agent.sync('priya')).synced, 1);
    const [item] = client.calls.at(-1)[2];
    assert.equal(item.document_id, 'action-proposal');
    assert.match(item.content, /CURRENT STATUS: done/);
  }));

test('failed writes stay pending, report the error, and never produce a local brief', () => {
  const client = fakeHindsight();
  const retain = client.retainBatch;
  client.retainBatch = async () => {
    throw new Error('service down');
  };
  return setup(async ({ store, agent }) => {
    await assert.rejects(agent.prepare((await store.read()).meetings[0]));
    assert.ok(agent.lastError);
    assert.equal((await store.read()).sync['test-priya']['note-nova-1'], undefined);
    client.retainBatch = retain;
    assert.ok((await agent.sync('priya')).synced > 0);
    assert.equal(agent.lastError, null);
  }, client);
});

test('incomplete Hindsight output is rejected', () => {
  const client = fakeHindsight();
  client.reflect = async () => ({ text: '', structured_output: { summary: 'Only this' } });
  return setup(async ({ store, agent }) => {
    await assert.rejects(agent.prepare((await store.read()).meetings[0]), /incomplete brief/);
    await assert.rejects(agent.ask('priya', 'Budget?'), /empty answer/);
  }, client);
});

test('without credentials, memory operations explain how to connect', async () => {
  const store = createMemoryWorkspace(createSeed());
  try {
    const agent = new MemoryAgent(store, { config: disconnected });
    const meeting = (await store.read()).meetings[0];
    assert.equal(agent.configured, false);
    for (const operation of [
      () => agent.prepare(meeting),
      () => agent.ask('priya', 'Budget?'),
      () => agent.sync('priya'),
    ])
      await assert.rejects(
        operation,
        (e) => e.status === 503 && /HINDSIGHT_API_KEY/.test(e.message),
      );
    const generic = await agent.prepare(meeting, false);
    assert.deepEqual(generic, genericBrief(meeting));
    assert.equal(generic.provider, 'no-memory');
  } finally {
    /* in-memory workspace needs no cleanup */
  }
});

test('cloud configuration requires HTTPS and a key', () => {
  const config = (HINDSIGHT_API_URL, HINDSIGHT_API_KEY) =>
    cloudConfig({ HINDSIGHT_API_URL, HINDSIGHT_API_KEY }).configured;
  assert.equal(config('https://api.example.com/', 'key'), true);
  assert.equal(config('https://api.example.com', ''), false);
  assert.equal(config('http://api.example.com', 'key'), false);
});

test('due status labels are exact so the model never guesses overdue', () => {
  const now = new Date('2026-12-17T06:00:00Z'); // 11:30 IST on 17 Dec
  const labels = withDueStatus(
    [
      { due: '2026-12-15', status: 'open' },
      { due: '2026-12-17', status: 'open' },
      { due: '2026-12-20', status: 'open' },
      { due: '2026-12-01', status: 'done' },
    ],
    now,
  ).map((a) => a.dueStatus);
  assert.deepEqual(labels, ['OVERDUE', 'due today (not overdue)', 'upcoming', 'completed']);
});
