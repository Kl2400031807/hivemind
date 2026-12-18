import express from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { MemoryAgent, isOverdue, memoryDocuments } from './agent.js';
import { CloudError, cloudConfig } from './hindsight.js';
import {
  LONG_SESSION_MS,
  SESSION_COOKIE,
  SHORT_SESSION_MS,
  burnPasswordCheck,
  hashPassword,
  hashToken,
  newSessionToken,
  readCookie,
  sessionCookie,
  verifyPassword,
} from './auth.js';

const text = (max = 200) => z.string().trim().min(1).max(max);
const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
    'Use a valid calendar date',
  );
const instant = z.string().datetime({ offset: true });
const preferences = z.object({
  name: text(60),
  style: z.enum(['concise', 'detailed']),
  focus: z.enum(['relationships', 'decisions', 'risks']),
  instructions: z.string().trim().max(1000),
});
const contact = z.object({
  name: text(100),
  company: text(100),
  role: text(100),
  email: z.union([z.string().email().max(200), z.literal('')]).default(''),
  color: z.enum(['purple', 'blue', 'peach', 'green']).optional(),
});
const meeting = z.object({
  contactId: text(),
  title: text(),
  date: instant,
  duration: z.number().int().min(5).max(240),
  location: text(100),
  objective: text(1500),
});
const action = z.object({ title: text(300), owner: text(100).default('You'), due: calendarDate });
const note = z.object({
  contactId: text(),
  meetingId: text().optional(),
  title: text(),
  date: instant,
  content: text(20000),
  actions: z.array(action).max(30).default([]),
});
const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(200);
const register = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(80),
  email,
  password: z
    .string()
    .min(8, 'Use at least 8 characters')
    .max(128)
    .regex(/[A-Za-z]/, 'Include at least one letter')
    .regex(/[0-9]/, 'Include at least one number'),
  remember: z.boolean().default(false),
});
const login = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(128),
  remember: z.boolean().default(false),
});
const fail = (status, message) => Object.assign(new Error(message), { status });

const loopbackHosts = ['localhost', '127.0.0.1', '[::1]'];

// Fixed-window limiter per client, used for credit-spending and sign-in routes.
function rateLimit(
  { limit = 20, windowMs = 60000 } = {},
  message = 'Too many memory requests. Wait a moment and retry.',
) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || 'local';
    const entry = hits.get(key);
    if (!entry || now - entry.start >= windowMs) hits.set(key, { start: now, count: 1 });
    else if (++entry.count > limit) {
      res.set('Retry-After', String(Math.ceil((entry.start + windowMs - now) / 1000)));
      return res.status(429).json({ error: message });
    }
    next();
  };
}

export function createApp(store, options = {}) {
  const app = express();
  // Each user has their own workspace and their own Hindsight banks
  // (<prefix>-<first 8 characters of the user id>-<contact id>).
  const config = options.config || cloudConfig();
  const agents = new Map();
  const agentFor =
    options.agentFor ||
    ((userId, workspace) =>
      new MemoryAgent(workspace, { config, prefix: `${config.prefix}-${userId.slice(0, 8)}` }));
  const userAgent = (userId) => {
    if (!agents.has(userId)) agents.set(userId, agentFor(userId, store.workspace(userId)));
    return agents.get(userId);
  };
  const allowedHosts = new Set([
    ...loopbackHosts,
    ...(options.allowedHosts ?? (process.env.ALLOWED_HOSTS || '').split(','))
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  ]);
  const limitAI = rateLimit(options.aiRateLimit);
  const limitAuth = rateLimit(
    options.authRateLimit || { limit: 10, windowMs: 60000 },
    'Too many sign-in attempts. Wait a minute and try again.',
  );
  app.disable('x-powered-by');
  // Hosted on Render (or Vercel), requests arrive through the platform's proxy.
  // Trust X-Forwarded-* so cookies are marked Secure over HTTPS and rate limits
  // see the visitor's IP. The Host check guards a local server against DNS
  // rebinding; hosting platforms only route their own domains, so it is skipped.
  const behindProxy =
    options.behindProxy ?? !!(process.env.RENDER || process.env.VERCEL || process.env.TRUST_PROXY);
  if (behindProxy) app.set('trust proxy', true);
  const checkHost = options.checkHost ?? !behindProxy;
  // The frontend (Vercel) forwards /api/* to this server, so its origin is
  // trusted for writes. FRONTEND_URL (and ALLOWED_ORIGINS, comma-separated)
  // list sites allowed to call the API directly.
  const allowedOrigins = new Set(
    (
      options.allowedOrigins ?? [
        process.env.FRONTEND_URL,
        ...(process.env.ALLOWED_ORIGINS || '').split(','),
      ]
    )
      .map((o) => (o || '').trim().replace(/\/$/, '').toLowerCase())
      .filter(Boolean),
  );
  const firstHeader = (value) => (value || '').split(',')[0].trim().toLowerCase();
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'no-referrer');
    // DNS-rebinding defence: only answer for known host names.
    const hostname = (req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
    if (checkHost && !allowedHosts.has(hostname))
      return res.status(403).json({ error: 'Unknown host' });
    // Browser writes must come from this site (directly, or through the
    // frontend's proxy) or a listed origin. There is no wildcard CORS.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin) {
      let origin;
      try {
        origin = new URL(req.headers.origin);
      } catch {
        return res.status(403).json({ error: 'Invalid origin' });
      }
      const sameSite =
        origin.host === req.headers.host ||
        (behindProxy && origin.host === firstHeader(req.headers['x-forwarded-host'])) ||
        allowedOrigins.has(origin.origin.toLowerCase());
      if (!sameSite) return res.status(403).json({ error: 'Cross-origin write rejected' });
    }
    next();
  });
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '128kb' }));
  async function startSession(req, res, user, remember) {
    const token = newSessionToken();
    const lifetime = remember ? LONG_SESSION_MS : SHORT_SESSION_MS;
    await store.sessions.create(user.id, hashToken(token), new Date(Date.now() + lifetime));
    // Without "Remember me" the cookie ends with the browser session.
    res.set('Set-Cookie', sessionCookie(req, token, remember ? lifetime : undefined));
  }
  app.get('/api/health', (_req, res) =>
    res.json({
      ok: true,
      provider: 'hindsight',
      configured: options.agentFor ? true : config.configured,
    }),
  );
  app.post('/api/auth/register', limitAuth, async (req, res) => {
    const input = register.parse(req.body);
    const user = await store.users.create({
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
    });
    await startSession(req, res, user, input.remember);
    res.status(201).json({ user });
  });
  app.post('/api/auth/login', limitAuth, async (req, res) => {
    const input = login.parse(req.body);
    const found = await store.users.findByEmail(input.email);
    // Same message and similar timing whether the email or the password is wrong.
    if (!found) {
      await burnPasswordCheck(input.password);
      throw fail(401, 'Incorrect email or password.');
    }
    if (!(await verifyPassword(input.password, found.passwordHash)))
      throw fail(401, 'Incorrect email or password.');
    const { passwordHash: _hidden, ...user } = found;
    await store.users.recordLogin(user.id);
    await startSession(req, res, user, input.remember);
    res.json({ user });
  });
  app.post('/api/auth/logout', async (req, res) => {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) await store.sessions.delete(hashToken(token));
    res.set('Set-Cookie', sessionCookie(req, '', 0));
    res.json({ ok: true });
  });
  // Every other API route requires a signed-in user and sees only their workspace.
  app.use('/api', async (req, res, next) => {
    const token = readCookie(req, SESSION_COOKIE);
    const user = token && (await store.sessions.findUser(hashToken(token)));
    if (!user) return res.status(401).json({ error: 'Please sign in to continue.' });
    req.user = user;
    req.store = store.workspace(user.id);
    req.agent = userAgent(user.id);
    next();
  });
  app.get('/api/auth/me', (req, res) => res.json({ user: req.user }));
  const requireContact = async (req, id) => {
    const found = (await req.store.read()).contacts.find((c) => c.id === id);
    if (!found) throw fail(404, 'Contact not found');
    return found;
  };
  const syncSaved = async (req, contactId) => {
    try {
      return await req.agent.sync(contactId);
    } catch (error) {
      const reason = error instanceof CloudError ? error.message : 'Retry from Settings.';
      return {
        provider: 'pending',
        warning: `Your record is saved but not yet in Hindsight memory. ${reason}`,
      };
    }
  };
  app.get('/api/workspace', async (req, res) => {
    const state = await req.store.read();
    const pending = state.contacts.reduce(
      (sum, c) =>
        sum +
        memoryDocuments(state, c.id).filter(
          (d) => state.sync[req.agent.bank(c.id)]?.[d.id] !== d.hash,
        ).length,
      0,
    );
    res.json({
      ...state,
      sync: undefined,
      integration: {
        provider: req.agent.provider,
        pending,
        error: req.agent.lastError,
        configured: req.agent.configured,
      },
      stats: {
        meetings: state.meetings.filter((m) => m.status === 'scheduled').length,
        memories: state.notes.length,
        openActions: state.actions.filter((a) => a.status === 'open').length,
        overdue: state.actions.filter((a) => isOverdue(a)).length,
      },
    });
  });
  app.post('/api/contacts', async (req, res) => {
    const parsed = contact.parse(req.body);
    const palette = ['purple', 'blue', 'peach', 'green'];
    const item = await req.store.update((s) => {
      // Rotate avatar colours so neighbouring people are easy to tell apart.
      const created = {
        ...parsed,
        color: parsed.color || palette[s.contacts.length % palette.length],
        id: randomUUID(),
      };
      s.contacts.push(created);
      return created;
    });
    res.status(201).json(item);
  });
  // Remove a person and everything recorded about them, including their
  // Hindsight memory bank. Memory is erased first: if Hindsight cannot be
  // reached, nothing is deleted, so no memories are left behind without a record.
  app.delete('/api/contacts/:id', async (req, res) => {
    const contact = await requireContact(req, req.params.id);
    const memory = await req.agent.forget(contact.id);
    const removed = await req.store.update((s) => {
      const count = (list) => list.filter((x) => x.contactId === contact.id).length;
      const summary = {
        meetings: count(s.meetings),
        notes: count(s.notes),
        actions: count(s.actions),
      };
      for (const key of ['meetings', 'notes', 'actions', 'feedback', 'briefs'])
        s[key] = s[key].filter((x) => x.contactId !== contact.id);
      s.contacts = s.contacts.filter((c) => c.id !== contact.id);
      delete s.sync[memory.bank];
      return summary;
    });
    res.json({ ok: true, removed, memoryDeleted: memory.deleted });
  });
  app.post('/api/meetings', async (req, res) => {
    const parsed = meeting.parse(req.body);
    await requireContact(req, parsed.contactId);
    const item = {
      ...parsed,
      date: new Date(parsed.date).toISOString(),
      id: randomUUID(),
      status: 'scheduled',
    };
    await req.store.update((s) => s.meetings.push(item));
    res.status(201).json(item);
  });
  app.post('/api/notes', async (req, res) => {
    const parsed = note.parse(req.body);
    await requireContact(req, parsed.contactId);
    if (
      parsed.meetingId &&
      !(await req.store.read()).meetings.some(
        (m) => m.id === parsed.meetingId && m.contactId === parsed.contactId,
      )
    )
      throw fail(400, 'The meeting does not belong to this contact');
    const item = {
      id: randomUUID(),
      contactId: parsed.contactId,
      title: parsed.title,
      date: new Date(parsed.date).toISOString(),
      content: parsed.content,
      kind: 'meeting',
    };
    await req.store.update((s) => {
      s.notes.push(item);
      for (const a of parsed.actions)
        s.actions.push({
          ...a,
          id: randomUUID(),
          contactId: item.contactId,
          noteId: item.id,
          status: 'open',
        });
      if (parsed.meetingId) s.meetings.find((m) => m.id === parsed.meetingId).status = 'completed';
    });
    res.status(201).json({ ...item, sync: await syncSaved(req, item.contactId) });
  });
  app.patch('/api/actions/:id', async (req, res) => {
    const { status } = z.object({ status: z.enum(['open', 'done']) }).parse(req.body);
    const current = (await req.store.read()).actions.find((a) => a.id === req.params.id);
    if (!current) throw fail(404, 'Commitment not found');
    await req.store.update((s) => {
      const a = s.actions.find((a) => a.id === current.id);
      a.status = status;
      a.completedAt = status === 'done' ? new Date().toISOString() : null;
    });
    res.json({ ok: true, sync: await syncSaved(req, current.contactId) });
  });
  app.put('/api/preferences', async (req, res) => {
    const parsed = preferences.parse(req.body);
    await req.store.update((s) => {
      s.preferences = parsed;
    });
    res.json(parsed);
  });
  app.post('/api/briefs', limitAI, async (req, res) => {
    const { meetingId, useMemory } = z
      .object({ meetingId: text(), useMemory: z.boolean().default(true) })
      .parse(req.body);
    const m = (await req.store.read()).meetings.find((m) => m.id === meetingId);
    if (!m) throw fail(404, 'Meeting not found');
    const result = {
      ...(await req.agent.prepare(m, useMemory)),
      id: randomUUID(),
      meetingId,
      contactId: m.contactId,
      createdAt: new Date().toISOString(),
    };
    await req.store.update((s) => {
      s.briefs.push(result);
      s.briefs = s.briefs.slice(-100);
    });
    res.json(result);
  });
  app.post('/api/feedback', async (req, res) => {
    const parsed = z
      .object({ briefId: text(), style: z.enum(['concise', 'detailed']), comment: text(1000) })
      .parse(req.body);
    const b = (await req.store.read()).briefs.find((b) => b.id === parsed.briefId);
    if (!b) throw fail(404, 'Brief not found');
    const feedback = {
      ...parsed,
      id: randomUUID(),
      contactId: b.contactId,
      date: new Date().toISOString(),
    };
    await req.store.update((s) => {
      s.feedback.push(feedback);
      s.preferences.style = parsed.style;
      s.preferences.instructions = parsed.comment;
    });
    res.status(201).json({ ...feedback, sync: await syncSaved(req, b.contactId) });
  });
  app.post('/api/ask', limitAI, async (req, res) => {
    const { contactId, question } = z
      .object({ contactId: text(), question: text(1500) })
      .parse(req.body);
    await requireContact(req, contactId);
    res.json(await req.agent.ask(contactId, question));
  });
  app.post('/api/sync', limitAI, async (req, res) => {
    req.agent.requireClient();
    const results = [];
    for (const c of (await req.store.read()).contacts) results.push(await syncSaved(req, c.id));
    res.json({ results, ok: results.every((r) => !r.warning) });
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found' }));
  app.use((err, _req, res, _next) => {
    if (err instanceof z.ZodError)
      return res
        .status(400)
        .json({ error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
    const status = err.status || 500;
    res.status(status).json({
      error: status === 500 ? 'The request could not be completed. Please try again.' : err.message,
    });
  });
  return app;
}
