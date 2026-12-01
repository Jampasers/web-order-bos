import { env } from '@shop/core';
import { defineMiddleware } from 'astro:middleware';

export const onRequest = defineMiddleware(async (ctx, next) => {
  const cors = {
    'access-control-allow-origin': env.ALLOWED_ORIGIN,
    'access-control-allow-headers': 'content-type,x-admin-key',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
  };
  if (ctx.request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const res = await next();
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  return res;
});
