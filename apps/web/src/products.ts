import type { Product } from '@shop/shared';
import { useEffect, useState } from 'react';
import { api } from './api';

export function useProducts() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    api.products()
      .then((p) => !off && setProducts(p))
      .catch((e: Error) => !off && setError(e.message))
      .finally(() => !off && setLoading(false));
    return () => { off = true; };
  }, []);
  return { products, loading, error };
}
