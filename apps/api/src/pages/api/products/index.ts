import { listProducts } from '@shop/core';
import { handle, json } from '../../../lib/http';

export const GET = handle(async () => json(await listProducts()));
