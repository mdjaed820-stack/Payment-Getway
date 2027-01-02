export async function readApiJson<T extends { ok?: boolean; error?: string }>(
  res: Response
): Promise<{ data: T | null; errorText: string }> {
  const rawText = await res.text();
  if (!rawText) {
    return {
      data: null,
      errorText: `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}`.trim(),
    };
  }
  try {
    const parsed = JSON.parse(rawText) as T;
    return {
      data: parsed,
      errorText:
        typeof parsed?.error === 'string' && parsed.error.trim()
          ? parsed.error
          : !res.ok
            ? `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}`
            : '',
    };
  } catch {
    const cleanSnippet = rawText
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);
    return {
      data: null,
      errorText: cleanSnippet
        ? `HTTP ${res.status}: ${cleanSnippet}`
        : `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}`,
    };
  }
}

export function formatClientFetchError(err: unknown, context = 'request'): string {
  const detail = err instanceof Error && err.message ? err.message.trim() : '';
  return detail
    ? `Unable to complete ${context} (${detail}).`
    : `Unable to complete ${context}. Check your connection and try again.`;
}
