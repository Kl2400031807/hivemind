export const SERVER_WAKING =
  'The HiveMind server is not responding yet. If it was asleep it can take up to a minute to start; please try again shortly.';

// fetch with a time limit, so the page never waits forever on a server that
// is asleep, restarting or unreachable.
export async function fetchWithTimeout(url, options = {}, ms = 15000) {
  try {
    return await fetch(url, { ...options, signal: AbortSignal.timeout(ms) });
  } catch (error) {
    throw new Error(
      error?.name === 'TimeoutError'
        ? SERVER_WAKING
        : 'Cannot reach the HiveMind server. Check your internet connection and try again.',
    );
  }
}

// Reads an API reply. If the server sent something other than JSON (for
// example a hosting provider's "page not found" page), explain it in plain
// words instead of surfacing a JSON parse error.
export async function readJson(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    const reason = [502, 503, 504].includes(res.status)
      ? SERVER_WAKING
      : res.status === 404
        ? 'The HiveMind server could not be reached (the API route was not found). If this is a new deployment, check that the API function is deployed.'
        : res.status >= 500
          ? 'The HiveMind server had a problem. Please try again in a moment.'
          : `The server sent an unexpected reply (HTTP ${res.status}). Please try again.`;
    return { error: reason };
  }
}
