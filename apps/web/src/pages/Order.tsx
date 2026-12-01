import { ORDER_STEPS, type Order } from '@shop/shared';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api';
import { rupiah } from '../format';

const FINAL = ['fulfilled', 'cancelled', 'expired'];

export default function OrderPage() {
  const { id } = useParams();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!id) return;
    let off = false;
    let timer: number | undefined;
    const tick = async () => {
      try {
        const o = await api.order(id);
        if (off) return;
        setOrder(o);
        if (!FINAL.includes(o.status)) timer = window.setTimeout(tick, 2500);
      } catch (e) { if (!off) setError((e as Error).message); }
    };
    tick();
    return () => { off = true; window.clearTimeout(timer); };
  }, [id, nonce]);

  if (error) return <p className="error">{error}</p>;
  if (!order) return <p className="muted">Memuat pesanan…</p>;

  const current = ORDER_STEPS.findIndex((s) => s.status === order.status);
  const dead = order.status === 'cancelled' || order.status === 'expired';

  return (
    <section>
      <h1>Pesanan {order.id}</h1>
      <p className="lead">{rupiah(order.subtotal)} · {order.lines.map((l) => `${l.name} ×${l.qty}`).join(', ')}</p>

      {dead ? (
        <p className="error">Pesanan {order.status === 'expired' ? 'kedaluwarsa karena belum dibayar' : 'dibatalkan'}. Stok sudah dikembalikan.</p>
      ) : (
        <ol className="timeline">
          {ORDER_STEPS.map((s, i) => {
            const state = order.status === 'fulfilled' || i < current ? 'done' : i === current ? 'now' : 'todo';
            return <li key={s.status} className={state}>{s.label}</li>;
          })}
        </ol>
      )}

      {order.status === 'pending_payment' && (
        <div className="notice pay">
          <p>Bayar <strong>tepat {rupiah(order.payment.totalAmount)}</strong> (harga {rupiah(order.payment.baseAmount)} + kode unik {order.payment.uniqueCode}). Nominal harus sama persis agar terdeteksi otomatis.</p>
          {order.payment.qrisDataUri && <img className="qris" src={order.payment.qrisDataUri} alt={`QRIS ${rupiah(order.payment.totalAmount)}`} />}
          <p className="muted">Bayar sebelum {new Date(order.expiresAt).toLocaleTimeString('id-ID')}.</p>
          {order.payment.mode === 'mock' && (
            <button className="btn" onClick={async () => { await api.simulatePay(order.id); setNonce((n) => n + 1); }}>
              Simulasi bayar (dev)
            </button>
          )}
        </div>
      )}

      {order.status === 'fulfilled' && (
        <div className="notice ok">
          <h2>Pesanan terkirim</h2>
          <ul className="codes">{order.deliveries.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
        </div>
      )}
    </section>
  );
}
