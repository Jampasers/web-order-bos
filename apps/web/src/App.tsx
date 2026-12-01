import { Link, Route, Routes } from 'react-router-dom';
import { useCart } from './cart';
import Cart from './pages/Cart';
import Home from './pages/Home';
import OrderPage from './pages/Order';

export default function App() {
  const { count } = useCart();
  return (
    <>
      <header className="bar">
        <Link to="/" className="brand">Lapak Kilat</Link>
        <Link to="/cart" className="cartlink">Keranjang{count > 0 && <span className="badge">{count}</span>}</Link>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/order/:id" element={<OrderPage />} />
          <Route path="*" element={<p>Halaman tidak ditemukan.</p>} />
        </Routes>
      </main>
    </>
  );
}
