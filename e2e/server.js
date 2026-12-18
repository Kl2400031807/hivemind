// Browser tests exercise the real UI and API with a fake Hindsight service.
import { createMemoryStore } from '../backend/src/store.js';
import { createApp } from '../backend/src/app.js';
import { MemoryAgent } from '../backend/src/agent.js';
import { serveFrontend } from '../backend/src/static.js';
import { fakeHindsight } from '../backend/tests/fake-hindsight.js';
import { createSeed } from '../backend/tests/fixtures/sample-data.js';

// Isolated in-memory accounts and workspaces: browser tests never touch Neon.
const store = createMemoryStore({ seed: createSeed });
const client = fakeHindsight();
const app = createApp(store, {
  agentFor: (_userId, workspace) => new MemoryAgent(workspace, { client, prefix: 'browser' }),
  authRateLimit: { limit: 1000, windowMs: 60000 },
});
serveFrontend(app, 'frontend/dist');
app.listen(Number(process.env.PORT), process.env.HOST);
