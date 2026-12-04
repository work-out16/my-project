import { useEffect, useState } from 'react';
import { Icon } from '../components/Icons';
import { Button, EmptyState, Field, ProductImage } from '../components/ui';
import { useAuth } from '../context/Auth';
import { useCart } from '../context/Cart';
import { useConfig } from '../context/Config';
import { useToast } from '../context/Toast';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { useTitle } from '../lib/hooks';
import { useNavigate } from '../lib/router';
import { OrderSummary } from './Cart';

const SAVED_KEY = 'es_shipping_v1';
const METHOD_ICONS = { chapa: 'card', cod: 'dollar', bank: 'store' };

export default function Checkout() {
  useTitle('Checkout');
  const { user } = useAuth();
  const cart = useCart();
  const { config } = useConfig();
  const toast = useToast();
  const navigate = useNavigate();
  const methods = config.payment_methods;
  const [method, setMethod] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [notes, setNotes] = useState('');
  const [shipping, setShipping] = useState(() => {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(SAVED_KEY) || '{}'); } catch { /* ignore */ }
    return { name: user.name, phone: user.phone || '', address: '', city: '', ...saved, email: user.email };
  });

  useEffect(() => {
    if (!method && methods.length) setMethod(methods.find((m) => m.enabled)?.id || '');
  }, [methods, method]);

  const { items } = cart;

  if (!items.length) {
    return <div className="container page"><EmptyState icon="cart" title="Your cart is empty" text="Add some products before checking out." action={<Button onClick={() => navigate('/shop')}>Browse products</Button>} /></div>;
  }
  const blocked = items.some((i) => i.stock < 1);
  const set = (key) => (e) => { setShipping({ ...shipping, [key]: e.target.value }); setErrors({ ...errors, [`shipping.${key}`]: undefined }); };
  const err = (key) => errors[`shipping.${key}`];

  const submit = async (event) => {
    event.preventDefault();
    if (blocked) { toast.error('Remove out-of-stock items from your cart first.'); return; }
    setBusy(true); setErrors({});
    try {
      const data = await api.post('/orders', {
        items: items.map((i) => ({ product_id: i.id, quantity: i.quantity })),
        shipping, payment_method: method, notes, return_origin: window.location.origin,
      });
      localStorage.setItem(SAVED_KEY, JSON.stringify({ name: shipping.name, phone: shipping.phone, address: shipping.address, city: shipping.city }));
      cart.clear();
      if (data.payment?.checkout_url) {
        window.location.assign(data.payment.checkout_url);
        return;
      }
      const flag = data.payment?.error ? '&payment_error=1' : '';
      navigate(`/orders/${data.order.id}?placed=1${flag}`, { replace: true });
    } catch (error) {
      setErrors(error.details || {});
      if (error.status === 409) {
        toast.error(error.message);
        navigate('/cart');
      } else toast.error(error.message);
      setBusy(false);
    }
  };

  return (
    <div className="container page">
      <h1 className="page-title">Checkout</h1>
      <form className="checkout-layout" onSubmit={submit} noValidate>
        <div className="checkout-main">
          <section className="card">
            <h2><span className="step">1</span> Delivery details</h2>
            <div className="form-grid">
              <Field label="Full name" error={err('name')} required><input value={shipping.name} onChange={set('name')} autoComplete="name" required /></Field>
              <Field label="Phone number" error={err('phone')} required><input value={shipping.phone} onChange={set('phone')} autoComplete="tel" inputMode="tel" placeholder="09 12 34 56 78" required /></Field>
              <Field label="Email" error={err('email')} hint="Order updates are linked to your account email." required><input type="email" value={shipping.email} readOnly autoComplete="email" /></Field>
              <Field label="City" error={err('city')} required><input value={shipping.city} onChange={set('city')} autoComplete="address-level2" placeholder="Addis Ababa" required /></Field>
              <div className="span-2"><Field label="Street address" error={err('address')} required><input value={shipping.address} onChange={set('address')} autoComplete="street-address" placeholder="Sub-city, street, house number or landmark" required /></Field></div>
              <div className="span-2"><Field label="Order notes (optional)" error={errors.notes}><textarea rows={2} value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} placeholder="Delivery instructions, preferred time…" /></Field></div>
            </div>
          </section>

          <section className="card">
            <h2><span className="step">2</span> Payment method</h2>
            {errors.payment_method && <p className="error-text">{errors.payment_method}</p>}
            <div className="method-list" role="radiogroup" aria-label="Payment method">
              {methods.map((m) => (
                <label key={m.id} className={`method${method === m.id ? ' selected' : ''}${!m.enabled ? ' disabled' : ''}`}>
                  <input type="radio" name="payment" value={m.id} checked={method === m.id} disabled={!m.enabled} onChange={() => setMethod(m.id)} />
                  <span className="method-icon"><Icon name={METHOD_ICONS[m.id]} size={22} /></span>
                  <span className="method-text"><strong>{m.label}</strong><small>{m.enabled ? m.description : 'Currently unavailable - not configured by the store.'}</small></span>
                  {method === m.id && <Icon name="check" size={20} className="method-check" />}
                </label>
              ))}
            </div>
          </section>

          <section className="card">
            <h2><span className="step">3</span> Review items</h2>
            <ul className="review-items">
              {items.map((i) => (
                <li key={i.id}>
                  <span className="thumb"><ProductImage product={i} /></span>
                  <span className="name">{i.name}<small className="muted"> × {i.quantity}</small>{i.stock < 1 && <span className="error-text"> Out of stock</span>}</span>
                  <strong>{money(i.price * i.quantity)}</strong>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <OrderSummary cart={cart}>
          <Button type="submit" block size="lg" loading={busy} disabled={blocked || !method || cart.quoteLoading}>
            {method === 'chapa' ? `Pay ${money(cart.total)} with Chapa` : `Place order · ${money(cart.total)}`}
          </Button>
          <p className="secure-note"><Icon name="lock" size={14} /> {method === 'chapa' ? 'You will be redirected to Chapa to complete your payment securely.' : 'Your order is confirmed instantly. Totals are verified on the server.'}</p>
        </OrderSummary>
      </form>
    </div>
  );
}
