// Browser tests exercise the real UI and API with a fake Hindsight service.
import express from 'express';
import { createMemoryStore } from '../../server/store.js';
import { createApp } from '../../server/app.js';
import { MemoryAgent } from '../../server/agent.js';
import { fakeHindsight } from '../fake-hindsight.js';
import { createSeed } from '../fixtures/sample-data.js';

// Isolated in-memory accounts and workspaces: browser tests never touch Neon.
const store = createMemoryStore({ seed: createSeed });
const client = fakeHindsight();
const app = createApp(store, {
  agentFor: (_userId, workspace) => new MemoryAgent(workspace, { client, prefix: 'browser' }),
  authRateLimit: { limit: 1000, windowMs: 60000 },
});
app.use(express.static('dist'));
app.listen(Number(process.env.PORT), process.env.HOST);
