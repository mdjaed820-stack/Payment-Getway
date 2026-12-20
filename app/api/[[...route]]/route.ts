import { apiApp } from '@/lib/hono/app';

export const dynamic = 'force-dynamic';

const handler = (request: Request): Response | Promise<Response> => apiApp.fetch(request);

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
