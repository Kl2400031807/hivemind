import { createClient, sdk } from '@vectorize-io/hindsight-client';

export function cloudConfig(env = process.env) {
  const baseUrl = (env.HINDSIGHT_API_URL || 'https://api.hindsight.ai').trim().replace(/\/$/, '');
  const apiKey = (env.HINDSIGHT_API_KEY || '').trim();
  let validUrl = false;
  try {
    const url = new URL(baseUrl);
    validUrl =
      url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    /* Report configuration without exposing secrets. */
  }
  return {
    baseUrl,
    apiKey,
    configured: validUrl && !!apiKey,
    prefix: env.HINDSIGHT_BANK_PREFIX || 'hivemind-hwh4',
  };
}

export class CloudError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

export function safeCloudError(error) {
  if (error instanceof CloudError) return error;
  return new CloudError(
    'Hindsight Cloud could not complete the request. Check the connection and retry. No local answer was substituted.',
  );
}

// The generated official SDK exposes response_schema, which the installed
// high-level reflect wrapper does not forward. All transport stays server-side.
export function createHindsightClient({ baseUrl, apiKey, timeoutMs = 90000 }) {
  const client = createClient({
    baseUrl,
    headers: { Authorization: `Bearer ${apiKey}` },
    fetch: (request, init) =>
      fetch(request, {
        ...init,
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]),
      }),
  });
  async function call(method, options = {}, { allowMissing = false } = {}) {
    try {
      const result = await method({ client, ...options });
      if (allowMissing && result.response?.status === 404) return null;
      if (result.error || !result.response.ok) {
        const status = result.response.status;
        if (status === 401 || status === 403)
          throw new CloudError(
            'Hindsight Cloud rejected the API key or bank permissions. Check the key in .env and restart the server.',
          );
        if (status === 429)
          throw new CloudError(
            'Hindsight Cloud rate or credit limit reached. Check your account and retry.',
          );
        throw new CloudError(
          `Hindsight Cloud returned HTTP ${status}. Check the service and retry.`,
        );
      }
      return result.data;
    } catch (error) {
      throw safeCloudError(error);
    }
  }
  return {
    check: () => call(sdk.listBanks),
    createBank: (bankId, options) =>
      call(sdk.createOrUpdateBank, {
        path: { bank_id: bankId },
        body: { name: options.name, reflect_mission: options.reflectMission },
      }),
    // Permanently removes a bank and every memory in it. A missing bank is fine.
    deleteBank: (bankId) =>
      call(sdk.deleteBank, { path: { bank_id: bankId } }, { allowMissing: true }),
    retainBatch: (bankId, items) =>
      call(sdk.retainMemories, {
        path: { bank_id: bankId },
        body: {
          items: items.map((i) => ({
            ...i,
            timestamp: i.timestamp instanceof Date ? i.timestamp.toISOString() : i.timestamp,
          })),
          async: false,
        },
      }),
    recall: (bankId, query, options = {}) =>
      call(sdk.recallMemories, {
        path: { bank_id: bankId },
        body: { query, budget: 'mid', max_tokens: options.maxTokens || 3500 },
      }),
    reflect: (bankId, query, options = {}) =>
      call(sdk.reflect, {
        path: { bank_id: bankId },
        body: {
          query,
          context: options.context,
          budget: 'mid',
          response_schema: options.responseSchema,
        },
      }),
  };
}
