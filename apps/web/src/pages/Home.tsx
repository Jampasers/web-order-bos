import { useCart } from '../cart';
import { rupiah } from '../format';
import { useProducts } from '../products';

export default function Home() {
  const { products, loading, error } = useProducts();
  const { items, dispatch } = useCart();
  if (loading) return <p className="muted">Memuat produk…</p>;
  if (error) return <p className="error">{error}</p>;

  return (
    <section>
      <h1>Pilih produk, bayar, langsung terkirim.</h1>
      <p className="lead">Pesanan diproses otomatis begitu pembayaran masuk, tanpa menunggu admin.</p>
      <ul className="rows">
        {products.map((p) => {
          const qty = items[p.id] ?? 0;
          return (
            <li key={p.id} className="row">
              <div>
                <h2>{p.name}</h2>
                <p className="muted">{p.description}</p>
                <p className="stock">{p.stock > 0 ? `Stok ${p.stock}` : 'Habis'}</p>
              </div>
              <div className="buy">
                <strong>{rupiah(p.price)}</strong>
                {qty > 0 ? (
                  <div className="stepper">
                    <button onClick={() => dispatch({ type: 'dec', id: p.id })} aria-label="Kurangi">−</button>
                    <span>{qty}</span>
                    <button disabled={qty >= p.stock} onClick={() => dispatch({ type: 'add', id: p.id })} aria-label="Tambah">+</button>
                  </div>
                ) : (
                  <button className="btn" disabled={p.stock <= 0} onClick={() => dispatch({ type: 'add', id: p.id })}>Tambah</button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
