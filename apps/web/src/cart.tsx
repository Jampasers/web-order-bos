import { createContext, useContext, useEffect, useMemo, useReducer, type Dispatch, type ReactNode } from 'react';

type Items = Record<string, number>;
type Action = { type: 'add' | 'dec' | 'remove'; id: string } | { type: 'clear' };

function reducer(s: Items, a: Action): Items {
  switch (a.type) {
    case 'add': return { ...s, [a.id]: (s[a.id] ?? 0) + 1 };
    case 'dec': {
      const { [a.id]: cur = 0, ...rest } = s;
      return cur > 1 ? { ...rest, [a.id]: cur - 1 } : rest;
    }
    case 'remove': {
      const { [a.id]: _removed, ...rest } = s;
      return rest;
    }
    case 'clear': return {};
  }
}

const KEY = 'cart:v1';
const load = (): Items => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; }
};

const Ctx = createContext<{ items: Items; count: number; dispatch: Dispatch<Action> } | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, dispatch] = useReducer(reducer, undefined, load);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* abaikan */ } }, [items]);
  const value = useMemo(
    () => ({ items, dispatch, count: Object.values(items).reduce((a, b) => a + b, 0) }),
    [items],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCart harus di dalam CartProvider');
  return c;
}
