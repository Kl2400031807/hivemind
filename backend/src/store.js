import pg from 'pg';
import { lookup, Resolver } from 'node:dns/promises';
import { isIP } from 'node:net';
import { randomUUID } from 'node:crypto';

const PREFIX = /^[a-z_][a-z0-9_]{0,40}$|^$/;

// Some routers and ISP resolvers refuse or intermittently fail lookups for
// Neon's host names. The store therefore resolves the host itself (system DNS
// first, then public DNS), caches the address for five minutes, and connects to
// that address. TLS still verifies the certificate against the original host
// name (servername), so security is unchanged; SNI also routes to the endpoint.
const DNS_TTL_MS = 5 * 60 * 1000;
async function resolveAddress(hostname) {
  if (isIP(hostname)) return hostname;
  try {
    // Prefer IPv4: some hosts (Render included) cannot open outbound IPv6
    // connections, and Neon publishes both IPv4 and IPv6 addresses.
    return (await lookup(hostname, { family: 4 })).address;
  } catch {
    const resolver = new Resolver({ timeout: 5000, tries: 2 });
    resolver.setServers(['1.1.1.1', '8.8.8.8']);
    const [address] = await resolver
      .resolve4(hostname)
      .catch(() => lookup(hostname).then((r) => [r.address]))
      .catch(() => resolver.resolve6(hostname));
    if (!address) throw new Error(`Could not resolve database host ${hostname}`);
    return address;
  }
}

function resolvingClient(hostname, initialAddress) {
  const cache = { address: initialAddress, at: Date.now(), refreshing: null };
  const refresh = () => {
    cache.refreshing ??= resolveAddress(hostname)
      .then((address) => Object.assign(cache, { address, at: Date.now() }))
      .catch((error) => console.warn('Database DNS refresh failed:', error.message))
      .finally(() => (cache.refreshing = null));
  };
  // pg creates a Client per pooled connection; each one uses the cached address.
  return class ResolvingClient extends pg.Client {
    constructor(config) {
      if (Date.now() - cache.at > DNS_TTL_MS) refresh();
      // pg-pool hides the password as a non-enumerable property, so copy it explicitly.
      super({ ...config, password: config.password, host: cache.address });
    }
  };
}

export async function connectionConfig(connectionString) {
  const url = new URL(connectionString);
  if (!['postgres:', 'postgresql:'].includes(url.protocol))
    throw new Error('DATABASE_URL must start with postgresql://');
  const sslmode = url.searchParams.get('sslmode') || 'require';
  const address = await resolveAddress(url.hostname);
  return {
    Client: resolvingClient(url.hostname, address),
    host: address,
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)) || 'postgres',
    // Certificates are always verified unless TLS is explicitly disabled.
    ssl: sslmode === 'disable' ? false : { servername: url.hostname },
    enableChannelBinding: url.searchParams.get('channel_binding') === 'require',
  };
}

export class EmailTakenError extends Error {
  constructor() {
    super('An account with this email already exists. Sign in instead.');
    this.status = 409;
  }
}

// A new account starts with an empty workspace: no sample contacts or notes.
export const emptyWorkspace = () => ({
  version: 1,
  contacts: [],
  meetings: [],
  notes: [],
  actions: [],
  preferences: { name: '', style: 'concise', focus: 'relationships', instructions: '' },
  feedback: [],
  briefs: [],
  sync: {},
  createdAt: new Date().toISOString(),
});
const starterWorkspace = (name, seed) => {
  const state = seed();
  state.preferences.name = name.split(' ')[0];
  return state;
};
const publicUser = (row) =>
  row && { id: row.id, name: row.name, email: row.email, createdAt: row.created_at };

// PostgreSQL store (e.g. Neon).
// - users:      registered accounts (email is unique, password is a scrypt hash)
// - sessions:   sign-in sessions; only a SHA-256 hash of each token is stored
// - workspaces: one JSONB document per user. Every write runs in a transaction
//   that locks that user's row, so concurrent requests cannot overwrite each other.
export async function createStore({
  connectionString = process.env.DATABASE_URL,
  prefix = '',
  seed = emptyWorkspace,
  poolSize = 5,
} = {}) {
  if (!connectionString)
    throw new Error(
      'DATABASE_URL is not set. Add your PostgreSQL (Neon) connection string to backend/.env locally, or under Environment in your Render service.',
    );
  if (!PREFIX.test(prefix)) throw new Error(`Invalid table prefix: ${prefix}`);
  const users = `${prefix}users`;
  const sessions = `${prefix}sessions`;
  const workspaces = `${prefix}workspaces`;
  const pool = new pg.Pool({
    ...(await connectionConfig(connectionString)),
    max: poolSize,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  });
  // Idle pooled connections can be closed by Neon; log instead of crashing.
  pool.on('error', (error) => console.error('PostgreSQL pool error:', error.message));
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ${users} (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_login_at TIMESTAMPTZ
    );
    CREATE TABLE IF NOT EXISTS ${sessions} (
      token_hash TEXT PRIMARY KEY,
      user_id UUID NOT NULL REFERENCES ${users}(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ${sessions}_user_idx ON ${sessions}(user_id);
    CREATE TABLE IF NOT EXISTS ${workspaces} (
      user_id UUID PRIMARY KEY REFERENCES ${users}(id) ON DELETE CASCADE,
      content JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  async function transaction(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  return {
    kind: 'postgres',
    users: {
      async create({ name, email, passwordHash }) {
        try {
          return await transaction(async (client) => {
            const { rows } = await client.query(
              `INSERT INTO ${users} (name, email, password_hash) VALUES ($1, $2, $3)
               RETURNING id, name, email, created_at`,
              [name, email.toLowerCase(), passwordHash],
            );
            const content = starterWorkspace(name, seed);
            await client.query(`INSERT INTO ${workspaces} (user_id, content) VALUES ($1, $2)`, [
              rows[0].id,
              JSON.stringify(content),
            ]);
            return publicUser(rows[0]);
          });
        } catch (error) {
          if (error.code === '23505') throw new EmailTakenError();
          throw error;
        }
      },
      async findByEmail(email) {
        const { rows } = await pool.query(
          `SELECT id, name, email, created_at, password_hash FROM ${users} WHERE email = $1`,
          [email.toLowerCase()],
        );
        return rows[0] ? { ...publicUser(rows[0]), passwordHash: rows[0].password_hash } : null;
      },
      async recordLogin(id) {
        await pool.query(`UPDATE ${users} SET last_login_at = now() WHERE id = $1`, [id]);
      },
    },
    sessions: {
      async create(userId, tokenHash, expiresAt) {
        await pool.query(`DELETE FROM ${sessions} WHERE expires_at < now()`);
        await pool.query(
          `INSERT INTO ${sessions} (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
          [tokenHash, userId, expiresAt],
        );
      },
      async findUser(tokenHash) {
        const { rows } = await pool.query(
          `SELECT u.id, u.name, u.email, u.created_at FROM ${sessions} s
           JOIN ${users} u ON u.id = s.user_id
           WHERE s.token_hash = $1 AND s.expires_at > now()`,
          [tokenHash],
        );
        return publicUser(rows[0]) || null;
      },
      async delete(tokenHash) {
        await pool.query(`DELETE FROM ${sessions} WHERE token_hash = $1`, [tokenHash]);
      },
    },
    workspace(userId) {
      return {
        async read() {
          const { rows } = await pool.query(
            `SELECT content FROM ${workspaces} WHERE user_id = $1`,
            [userId],
          );
          if (!rows[0]) throw Object.assign(new Error('Workspace not found'), { status: 404 });
          return rows[0].content;
        },
        update(fn) {
          return transaction(async (client) => {
            const { rows } = await client.query(
              `SELECT content FROM ${workspaces} WHERE user_id = $1 FOR UPDATE`,
              [userId],
            );
            if (!rows[0]) throw Object.assign(new Error('Workspace not found'), { status: 404 });
            const state = rows[0].content;
            const result = await fn(state);
            await client.query(
              `UPDATE ${workspaces} SET content = $1, updated_at = now() WHERE user_id = $2`,
              [JSON.stringify(state), userId],
            );
            return result;
          });
        },
      };
    },
    // Test helper: removes throwaway prefixed tables. Never called by the app.
    async drop() {
      if (!prefix) throw new Error('Refusing to drop unprefixed application tables');
      await pool.query(`DROP TABLE IF EXISTS ${sessions}, ${workspaces}, ${users}`);
    },
    close: () => pool.end(),
  };
}

// One user's workspace held in process memory, with the same async API and
// rollback behaviour as PostgreSQL. Used by tests and the demo recorder.
export function createMemoryWorkspace(initial = emptyWorkspace()) {
  let content = JSON.stringify(initial);
  let queue = Promise.resolve();
  return {
    async read() {
      return JSON.parse(content);
    },
    update(fn) {
      const run = queue.then(async () => {
        const state = JSON.parse(content);
        const result = await fn(state);
        content = JSON.stringify(state);
        return result;
      });
      queue = run.catch(() => {});
      return run;
    },
  };
}

// Full multi-user store in process memory (same interface as createStore).
// Automated tests and the demo recorder use it so they never touch Neon.
export function createMemoryStore({ seed = emptyWorkspace } = {}) {
  const users = new Map();
  const sessions = new Map();
  const spaces = new Map();
  return {
    kind: 'memory',
    users: {
      async create({ name, email, passwordHash }) {
        const key = email.toLowerCase();
        if ([...users.values()].some((u) => u.email === key)) throw new EmailTakenError();
        const user = {
          id: randomUUID(),
          name,
          email: key,
          passwordHash,
          createdAt: new Date().toISOString(),
        };
        users.set(user.id, user);
        spaces.set(user.id, createMemoryWorkspace(starterWorkspace(name, seed)));
        return publicUser({ ...user, created_at: user.createdAt });
      },
      async findByEmail(email) {
        const user = [...users.values()].find((u) => u.email === email.toLowerCase());
        return user ? { ...user } : null;
      },
      async recordLogin() {},
    },
    sessions: {
      async create(userId, tokenHash, expiresAt) {
        sessions.set(tokenHash, { userId, expiresAt: new Date(expiresAt) });
      },
      async findUser(tokenHash) {
        const s = sessions.get(tokenHash);
        if (!s || s.expiresAt <= new Date()) return null;
        const u = users.get(s.userId);
        return publicUser({ ...u, created_at: u.createdAt });
      },
      async delete(tokenHash) {
        sessions.delete(tokenHash);
      },
    },
    workspace(userId) {
      const space = spaces.get(userId);
      if (!space) throw Object.assign(new Error('Workspace not found'), { status: 404 });
      return space;
    },
    async close() {},
  };
}
