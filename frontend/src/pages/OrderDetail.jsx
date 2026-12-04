import { useState } from 'react';
import { Icon } from '../components/Icons';
import { Button, ConfirmDialog, ErrorState, PageLoader, PaymentBadge, ProductImage, StatusBadge } from '../components/ui';
import { useAuth } from '../context/Auth';
import { useConfig } from '../context/Config';
import { useToast } from '../context/Toast';
import { api } from '../lib/api';
import { METHOD_LABELS, ORDER_FLOW, STATUS_LABELS, formatDateTime, money } from '../lib/format';
import { useAsync, useTitle } from '../lib/hooks';
import { Link, useNavigate, useParams, useSearchParams } from '../lib/router';

export function Timeline({ order }) {
  const cancelled = order.status === 'cancelled';
  const firstSeen = {};
  order.events.forEach((e) => { if (!firstSeen[e.status]) firstSeen[e.status] = e; });
  const reached = cancelled ? ORDER_FLOW.filter((s) => firstSeen[s]) : ORDER_FLOW.slice(0, ORDER_FLOW.indexOf(order.status) + 1);
  const steps = cancelled ? [...reached, 'cancelled'] : ORDER_FLOW;
  return (
    <ol className="timeline">
      {steps.map((step) => {
        const done = reached.includes(step) || step === 'cancelled';
        const event = firstSeen[step];
        return (
          <li key={step} className={`${done ? 'done' : ''}${step === 'cancelled' ? ' cancelled' : ''}${step === order.status ? ' current' : ''}`}>
            <span className="dot">{done && <Icon name={step === 'cancelled' ? 'close' : 'check'} size={12} strokeWidth={3} />}</span>
            <div><strong>{STATUS_LABELS[step]}</strong>{event && <small>{formatDateTime(event.created_at)}</small>}{event?.note && <small className="note">{event.note}</small>}</div>
          </li>
        );
      })}
    </ol>
  );
}

export default function OrderDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { isAdmin } = useAuth();
  const { config } = useConfig();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [paying, setPaying] = useState(false);
  const [checking, setChecking] = useState(false);
  const { data, loading, error, reload, setData } = useAsync((signal) => api.get(`/orders/${id}`, undefined, { signal }), [id]);
  const order = data?.order;
  useTitle(order ? `Order ${order.order_number}` : 'Order');

  if (loading && !data) return <PageLoader />;
  if (error) {
    return (
      <div className="container page">
        <ErrorState error={error.status === 404 ? new Error('We could not find this order.') : error} onRetry={error.status === 404 ? undefined : reload} />
        <p className="center"><Button variant="secondary" onClick={() => navigate('/account/orders')}>Back to my orders</Button></p>
      </div>
    );
  }

  const placed = params.get('placed') === '1';
  const canPay = order.payment_method === 'chapa' && order.payment_status === 'unpaid' && order.status === 'pending';
  const canCancel = order.status === 'pending' && order.payment_status !== 'paid' && !isAdmin;
  const bank = config.payment_methods.find((m) => m.id === 'bank');

  const pay = async () => {
    setPaying(true);
    try {
      const res = await api.post(`/orders/${order.id}/pay`, { return_origin: window.location.origin });
      window.location.assign(res.payment.checkout_url);
    } catch (e) { toast.error(e.message); setPaying(false); }
  };
  const checkPayment = async () => {
    setChecking(true);
    try {
      const res = await api.post(`/orders/${order.id}/check-payment`);
      setData({ order: res.order });
      if (res.paid) toast.success('Payment confirmed - thank you!');
      else toast.info('Chapa has not confirmed a payment for this order yet.');
    } catch (e) { toast.error(e.message); }
    setChecking(false);
  };
  const cancel = async () => {
    try {
      const res = await api.post(`/orders/${order.id}/cancel`);
      setData({ order: res.order });
      toast.success('Order cancelled');
    } catch (e) { toast.error(e.message); }
    setConfirmCancel(false);
  };

  return (
    <div className="container page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to={isAdmin ? '/admin/orders' : '/account/orders'}>{isAdmin ? 'Orders' : 'My orders'}</Link><Icon name="right" size={14} /><span>{order.order_number}</span>
      </nav>

      {placed && (
        <div className={`alert ${params.get('payment_error') ? 'alert-warn' : 'alert-success'}`} role="status">
          <Icon name={params.get('payment_error') ? 'alert' : 'check'} size={20} />
          <div>
            {params.get('payment_error') ? (
              <><strong>Order {order.order_number} was created, but online payment could not be started.</strong><p>Use “Pay now” below to try again. Unpaid online orders are released automatically after a while.</p></>
            ) : (
              <><strong>Thank you! Your order {order.order_number} has been placed.</strong>
                <p>{order.payment_method === 'cod' ? 'Please have the exact amount ready when your order arrives.' : order.payment_method === 'bank' ? bank?.description : 'A confirmation has been recorded on your account.'}</p></>
            )}
          </div>
        </div>
      )}

      <div className="order-head">
        <div>
          <h1>Order {order.order_number}</h1>
          <p className="muted">Placed on {formatDateTime(order.created_at)}{order.customer && ` by ${order.customer.name}`}</p>
        </div>
        <div className="order-badges"><StatusBadge status={order.status} /><PaymentBadge status={order.payment_status} /></div>
      </div>

      <div className="order-layout">
        <div className="order-main">
          <section className="card">
            <h2>Items</h2>
            <ul className="order-items">
              {order.items.map((item) => (
                <li key={item.id}>
                  <span className="thumb"><ProductImage product={item} /></span>
                  <div>
                    {item.product_id ? <Link to={`/products/${item.product_id}`} className="name">{item.product_name}</Link> : <span className="name">{item.product_name}</span>}
                    <small className="muted">{money(item.unit_price)} × {item.quantity}</small>
                  </div>
                  <strong>{money(item.line_total)}</strong>
                </li>
              ))}
            </ul>
          </section>
          <section className="card">
            <h2>Order progress</h2>
            <Timeline order={order} />
          </section>
        </div>

        <aside className="order-side">
          <section className="card">
            <h2>Summary</h2>
            <dl className="summary-lines">
              <div><dt>Subtotal</dt><dd>{money(order.subtotal)}</dd></div>
              {order.bundle_discount > 0 && <div><dt>Bundle savings</dt><dd className="free">-{money(order.bundle_discount)}</dd></div>}
              <div><dt>Delivery</dt><dd>{order.shipping_fee ? money(order.shipping_fee) : <span className="free">Free</span>}</dd></div>
              <div className="total"><dt>Total</dt><dd>{money(order.total)}</dd></div>
            </dl>
            <p className="muted small">Payment: {METHOD_LABELS[order.payment_method]}{order.paid_at && ` · paid ${formatDateTime(order.paid_at)}`}</p>
            {canPay && <Button block loading={paying} onClick={pay} icon="card">Pay now with Chapa</Button>}
            {canPay && <Button block variant="secondary" loading={checking} onClick={checkPayment} icon="refresh">Already paid? Check payment status</Button>}
            {order.payment_method === 'bank' && order.payment_status === 'unpaid' && order.status !== 'cancelled' && bank && <p className="note"><Icon name="info" size={15} /> {bank.description}</p>}
            <div className="stack-sm">
              <Button block variant="secondary" icon="print" onClick={() => window.print()}>Print invoice</Button>
              {canCancel && <Button block variant="ghost" onClick={() => setConfirmCancel(true)}>Cancel order</Button>}
            </div>
          </section>
          <section className="card">
            <h2>Delivery address</h2>
            <address>
              <strong>{order.shipping.name}</strong><br />{order.shipping.address}<br />{order.shipping.city}<br />
              {order.shipping.phone}<br />{order.shipping.email}
            </address>
            {order.notes && <p className="muted small">Note: {order.notes}</p>}
          </section>
          <p className="muted small">Questions about this order? <Link to="/contact">Contact support</Link> and quote {order.order_number}.</p>
        </aside>
      </div>

      {confirmCancel && <ConfirmDialog title="Cancel this order?" message="The items will be returned to stock and this cannot be undone." confirmLabel="Yes, cancel order" danger onConfirm={cancel} onCancel={() => setConfirmCancel(false)} />}
    </div>
  );
}
