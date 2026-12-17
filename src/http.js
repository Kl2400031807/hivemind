// Reads an API reply. If the server sent something other than JSON (for
// example a hosting provider's "page not found" page), explain it in plain
// words instead of surfacing a JSON parse error.
export async function readJson(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    const reason =
      res.status === 404
        ? 'The HiveMind server could not be reached (the API route was not found). If this is a new deployment, check that the API function is deployed.'
        : res.status >= 500
          ? 'The HiveMind server had a problem. Please try again in a moment.'
          : `The server sent an unexpected reply (HTTP ${res.status}). Please try again.`;
    return { error: reason };
  }
}
