// Thin client for the imagedimensions.com scan API.
// Server-side scan (Puppeteer) runs on imagedimensions.com — no local Chrome needed.

const DEFAULT_BASE = process.env.IMAGEDIMENSIONS_API_BASE || 'https://imagedimensions.com';

export async function scanUrl(url, { base = DEFAULT_BASE, timeoutMs = 120_000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/api/scrape`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal: controller.signal,
    });

    if (res.status === 429 || res.status === 503) {
      const retry = res.headers.get('retry-after') || '20';
      throw new Error(`Scanner busy (HTTP ${res.status}). Retry after ${retry}s.`);
    }
    if (!res.ok) {
      let detail = '';
      try {
        detail = (await res.json())?.message || '';
      } catch {
        /* ignore */
      }
      throw new Error(`Scan request failed (HTTP ${res.status}). ${detail}`.trim());
    }

    const { scanId } = await res.json();
    if (!scanId) throw new Error('Scan API did not return a scanId.');

    const resultRes = await fetch(`${base}/api/scan/${scanId}`, {
      signal: controller.signal,
    });
    if (!resultRes.ok) {
      throw new Error(`Could not retrieve scan results (HTTP ${resultRes.status}).`);
    }
    const result = await resultRes.json();
    return {
      scanId,
      url: result?.scan?.url || url,
      reportUrl: `${base}/results?scanId=${scanId}`,
      images: Array.isArray(result?.images) ? result.images : [],
    };
  } finally {
    clearTimeout(timer);
  }
}
