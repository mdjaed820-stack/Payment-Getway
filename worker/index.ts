import type { ExecutionContext } from 'hono';
import { apiApp } from '../lib/hono/app';
import type { HonoBindings } from '../lib/types';

export default {
  async fetch(
    request: Request,
    env: HonoBindings,
    ctx: ExecutionContext
  ): Promise<Response> {
    return apiApp.fetch(request, env, ctx);
  },
};
