import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useCart } from '../cart';
import { rupiah } from '../format';
import { useProducts } from '../products';

export default function Cart() {
  const { items, dispatch } = useCart();
  const { products } = useProducts();
  const nav = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lines = products.filter((p) => items[p.id]).map((p) => ({ p, qty: items[p.id] ?? 0 }));
  const total = lines.reduce((s, l) => s + l.p.price * l.qty, 0);

  if (Object.keys(items).length === 0) {
    return (<section><h1>Keranjang kosong</h1><p className="lead">Pilih produk dulu di <Link to="/">katalog</Link>.</p></section>);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const order = await api.createOrder({ customer: form, items: lines.map((l) => ({ productId: l.p.id, qty: l.qty })) });
      dispatch({ type: 'clear' });
      nav(`/order/${order.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(false); }
  }

  const field = (k: keyof typeof form, label: string, type = 'text') => (
    <label>{label}
      <input required type={type} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
    </label>
  );

  return (
    <section>
      <h1>Keranjang</h1>
      <ul className="rows">
        {lines.map(({ p, qty }) => (
          <li key={p.id} className="row">
            <div><h2>{p.name}</h2><p className="muted">{qty} × {rupiah(p.price)}</p></div>
            <div className="buy"><strong>{rupiah(p.price * qty)}</strong>
              <button className="link" onClick={() => dispatch({ type: 'remove', id: p.id })}>Hapus</button></div>
          </li>
        ))}
      </ul>
      <p className="total">Total <strong>{rupiah(total)}</strong></p>
      <form onSubmit={submit} className="form">
        <h2>Data pemesan</h2>
        {field('name', 'Nama')}{field('email', 'Email', 'email')}{field('phone', 'Nomor HP', 'tel')}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn big" disabled={busy}>{busy ? 'Membuat pesanan…' : 'Buat pesanan'}</button>
      </form>
    </section>
  );
}
