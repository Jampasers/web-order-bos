import { getOrderView } from '@shop/core';
import { handle, json } from '../../../lib/http';

export const GET = handle(async ({ params }) => json(await getOrderView(params.id!)));
