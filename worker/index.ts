import type { ExecutionContext } from 'hono';
import { apiApp } from '../lib/hono/app';
import type { AssetsFetcherLike, HonoBindings } from '../lib/types';

const DEMO_CHECKOUT_PATH = '/pay/inv_demo_bkash_01';

function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

function hasFileExtension(pathname: string): boolean {
  const lastSegment = pathname.split('/').pop() ?? '';
  return lastSegment.includes('.');
}

async function fetchAssetPath(
  request: Request,
  assets: AssetsFetcherLike,
  targetPathname: string
): Promise<Response> {
  const targetUrl = new URL(request.url);
  targetUrl.pathname = targetPathname;
  targetUrl.search = '';

  const init: RequestInit = {
    method: request.method,
    headers: request.headers,
  };

  let response = await assets.fetch(new Request(targetUrl.toString(), init));

  // Follow one internal asset redirect (e.g. HTML trailing-slash normalization) to preserve the browser URL
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('location');
    if (location) {
      const redirectUrl = new URL(location, targetUrl);
      if (redirectUrl.origin === targetUrl.origin) {
        response = await assets.fetch(new Request(redirectUrl.toString(), init));
      }
    }
  }

  return response;
}

async function serveFrontendAsset(request: Request, env: HonoBindings): Promise<Response> {
  const assets = env.ASSETS;
  if (!assets) {
    return new Response('Frontend assets binding (ASSETS) is not configured.', { status: 404 });
  }

  // 1. Direct lookup in Cloudflare static assets
  const directResponse = await assets.fetch(request);
  if (directResponse.status !== 404) {
    return directResponse;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return directResponse;
  }

  const url = new URL(request.url);
  const pathname = url.pathname;

  // 2. Dynamic hosted checkout links: /pay/<invoice_id> and Next.js RSC payload /pay/<invoice_id>.txt
  if (pathname.startsWith('/pay/')) {
    const isRscPayload = pathname.endsWith('.txt');
    if (isRscPayload || !hasFileExtension(pathname)) {
      const checkoutRes = await fetchAssetPath(
        request,
        assets,
        isRscPayload ? `${DEMO_CHECKOUT_PATH}.txt` : DEMO_CHECKOUT_PATH
      );
      if (checkoutRes.status !== 404) {
        return checkoutRes;
      }
    }
  }

  // 3. Clean URL fallbacks for non-file routes
  if (!hasFileExtension(pathname)) {
    const trimmed = pathname.replace(/\/+$/, '');
    if (trimmed) {
      const cleanRes = await fetchAssetPath(request, assets, trimmed);
      if (cleanRes.status !== 404) {
        return cleanRes;
      }
    }

    const notFoundRes = await fetchAssetPath(request, assets, '/404');
    if (notFoundRes.status !== 404) {
      return new Response(notFoundRes.body, {
        status: 404,
        headers: notFoundRes.headers,
      });
    }

    const indexRes = await fetchAssetPath(request, assets, '/');
    if (indexRes.status !== 404) {
      return indexRes;
    }
  }

  return directResponse;
}

export default {
  async fetch(
    request: Request,
    env: HonoBindings,
    ctx: ExecutionContext
  ): Promise<Response> {
    const url = new URL(request.url);

    // Keep all /api/* routes handled by Hono
    if (isApiPath(url.pathname)) {
      return apiApp.fetch(request, env, ctx);
    }

    // Serve frontend pages and static assets via Cloudflare ASSETS binding
    return serveFrontendAsset(request, env);
  },
};
