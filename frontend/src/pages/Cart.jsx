import { Icon } from '../components/Icons';
import { Button, EmptyState, Price, ProductImage, QtyStepper } from '../components/ui';
import { useCart } from '../context/Cart';
import { useConfig } from '../context/Config';
import { money } from '../lib/format';
import { useTitle } from '../lib/hooks';
import { Link, useNavigate } from '../lib/router';

export function OrderSummary({ cart, children }) {
  const { config } = useConfig();
  return (
    <aside className="summary-card">
      <h2>Order summary</h2>
      <dl className="summary-lines">
        <div><dt>Subtotal ({cart.count} {cart.count === 1 ? 'item' : 'items'})</dt><dd>{money(cart.subtotal)}</dd></div>
        {cart.bundleDiscount > 0 && <div><dt>Bundle savings</dt><dd className="free">-{money(cart.bundleDiscount)}</dd></div>}
        <div><dt>Delivery</dt><dd>{cart.shipping === 0 ? <span className="free">Free</span> : money(cart.shipping)}</dd></div>
        <div className="total"><dt>Total</dt><dd>{money(cart.total)}</dd></div>
      </dl>
      {cart.quoteLoading && <p className="note">Refreshing current prices and bundle savings…</p>}
      {cart.quoteError && <p className="error-text">Cart totals could not be verified. <button type="button" className="link-btn" onClick={cart.retryQuote}>Try again</button></p>}
      {cart.freeShippingRemaining > 0 && <p className="note"><Icon name="truck" size={15} /> Add {money(cart.freeShippingRemaining)} more for free delivery.</p>}
      {!cart.freeShippingRemaining && config.free_shipping_threshold > 0 && cart.subtotal > 0 && <p className="note ok"><Icon name="check" size={15} /> Free delivery applied.</p>}
      {children}
    </aside>
  );
}

export default function Cart() {
  useTitle('Shopping cart');
  const cart = useCart();
  const navigate = useNavigate();
  const { config } = useConfig();
  const { items } = cart;
  const signature = items.map((i) => `${i.id}:${i.quantity}`).join(',');

  if (!items.length) {
    return <div className="container page"><EmptyState icon="cart" title="Your cart is empty" text="Looks like you haven't added anything yet." action={<Button onClick={() => navigate('/shop')}>Continue shopping</Button>} /></div>;
  }
  const blocked = items.some((i) => i.stock < 1);

  return (
    <div className="container page">
      <h1 className="page-title">Shopping cart</h1>
      <div className="cart-layout" data-sig={signature}>
        <div className="cart-items">
          {blocked && <div className="alert alert-warn"><Icon name="alert" size={18} /> Some items are out of stock. Remove them to continue to checkout.</div>}
          <ul>
            {items.map((item) => (
              <li key={item.id} className={item.stock < 1 ? 'is-out' : ''}>
                <Link to={`/products/${item.id}`} className="thumb"><ProductImage product={item} /></Link>
                <div className="info">
                  <Link to={`/products/${item.id}`} className="name">{item.name}</Link>
                  <small className="muted">{item.category}</small>
                  {item.stock < 1 ? <span className="error-text">Out of stock</span> : item.stock <= 5 ? <span className="low-text">Only {item.stock} left</span> : null}
                  <button type="button" className="link-btn danger" onClick={() => cart.remove(item.id)}><Icon name="trash" size={14} /> Remove</button>
                </div>
                <div className="unit"><Price price={item.price} /></div>
                <QtyStepper value={item.quantity} max={Math.max(1, Math.min(item.stock, config.max_line_quantity))} onChange={(q) => cart.setQuantity(item.id, q)} label={`Quantity of ${item.name}`} />
                <strong className="line-total">{money(item.price * item.quantity)}</strong>
              </li>
            ))}
          </ul>
          <div className="row-between cart-actions">
            <Button variant="ghost" icon="left" onClick={() => navigate('/shop')}>Continue shopping</Button>
            <Button variant="ghost" icon="trash" onClick={cart.clear}>Clear cart</Button>
          </div>
        </div>
        <OrderSummary cart={cart}>
          <Button block size="lg" onClick={() => navigate('/checkout')} disabled={blocked || cart.count === 0 || cart.quoteLoading}>Proceed to checkout</Button>
        </OrderSummary>
      </div>
    </div>
  );
}
