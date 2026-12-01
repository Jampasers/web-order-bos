import { AppError } from '@shop/core';
import type { APIContext, APIRoute } from 'astro';
import { ZodError } from 'zod';

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

export function handle(fn: (ctx: APIContext) => Promise<Response> | Response): APIRoute {
  return async (ctx) => {
    try { return await fn(ctx); }
    catch (e) {
      if (e instanceof AppError) return json({ error: e.message }, e.status);
      if (e instanceof ZodError) return json({ error: e.issues[0]?.message ?? 'Data tidak valid' }, 400);
      console.error(e);
      return json({ error: 'Terjadi kesalahan di server' }, 500);
    }
  };
}
