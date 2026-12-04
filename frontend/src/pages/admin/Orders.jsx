import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icons';
import { Button, EmptyState, ErrorState, Field, Modal, PageLoader, Pagination, PaymentBadge, ProductImage, StatusBadge } from '../../components/ui';
import { useToast } from '../../context/Toast';
import { api } from '../../lib/api';
import { METHOD_LABELS, STATUS_LABELS, formatDate, money } from '../../lib/format';
import { useAsync, useDebounced, useTitle } from '../../lib/hooks';
import { Link, useSearchParams } from '../../lib/router';
import { Timeline } from '../OrderDetail';
import AdminLayout from './AdminLayout';

const NEXT = {
  pending: [['approved', 'Approve order', 'primary']],
  approved: [['processing', 'Start processing', 'primary']],
  processing: [['shipped', 'Mark as shipped', 'primary']],
  shipped: [['delivered', 'Mark as delivered', 'primary']],
};
const canCancel = (s) => ['pending', 'approved', 'processing'].includes(s);

function OrderModal({ orderId, onClose, onChanged }) {
  const toast = useToast();
  const { data, loading, error, setData } = useAsync(() => api.get(`/orders/${orderId}`), [orderId]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const order = data?.order;

  const act = async (key, request, message) => {
    setBusy(key);
    try { const res = await request(); setData({ order: res.order }); toast.success(message); setNote(''); onChanged(); }
    catch (e) { toast.error(e.message); }
    setBusy('');
  };
  const setStatus = (status) => act(status, () => api.put(`/admin/orders/${orderId}/status`, { status, note: note || undefined }), `Order marked ${STATUS_LABELS[status].toLowerCase()}`);
  const setPayment = (payment_status) => act(payment_status, () => api.put(`/admin/orders/${orderId}/payment`, { payment_status }), `Payment marked ${payment_status}`);

  return (
    <Modal title={order ? `Order ${order.order_number}` : 'Order'} size="lg" onClose={onClose}>
      {loading && !order ? <PageLoader /> : error ? <ErrorState error={error} /> : (
        <div className="order-modal">
          <div className="row-between wrap">
            <div className="order-badges"><StatusBadge status={order.status} /><PaymentBadge status={order.payment_status} /><span className="muted small">{METHOD_LABELS[order.payment_method]}</span></div>
            <Link to={`/orders/${order.id}`} className="more" onClick={onClose}>Open customer view <Icon name="right" size={14} /></Link>
          </div>
          <div className="modal-cols">
            <div>
              <h3>Items</h3>
              <ul className="order-items compact">
                {order.items.map((i) => <li key={i.id}><span className="thumb"><ProductImage product={i} /></span><div><span className="name">{i.product_name}</span><small className="muted">{money(i.unit_price)} × {i.quantity}</small></div><strong>{money(i.line_total)}</strong></li>)}
              </ul>
              <dl className="summary-lines">
                <div><dt>Subtotal</dt><dd>{money(order.subtotal)}</dd></div>{order.bundle_discount > 0 && <div><dt>Bundle savings</dt><dd className="free">-{money(order.bundle_discount)}</dd></div>}<div><dt>Delivery</dt><dd>{money(order.shipping_fee)}</dd></div><div className="total"><dt>Total</dt><dd>{money(order.total)}</dd></div>
              </dl>
              <h3>Customer & delivery</h3>
              <address><strong>{order.shipping.name}</strong><br />{order.shipping.address}, {order.shipping.city}<br />{order.shipping.phone} · {order.shipping.email}</address>
              {order.notes && <p className="note"><Icon name="info" size={15} /> {order.notes}</p>}
            </div>
            <div>
              <h3>Progress</h3>
              <Timeline order={order} />
            </div>
          </div>

          {(NEXT[order.status] || canCancel(order.status) || order.payment_status !== 'refunded') && (
            <div className="order-actions">
              <h3>Actions</h3>
              {(NEXT[order.status] || canCancel(order.status)) && <Field label="Note for the history (optional)"><input value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Courier: Zemen Express, tracking 12345" /></Field>}
              <div className="inline-actions wrap">
                {(NEXT[order.status] || []).map(([status, label]) => <Button key={status} loading={busy === status} onClick={() => setStatus(status)}>{label}</Button>)}
                {order.payment_status === 'unpaid' && order.status !== 'cancelled' && <Button variant="secondary" loading={busy === 'paid'} onClick={() => setPayment('paid')}>Mark as paid</Button>}
                {order.payment_status === 'paid' && order.status === 'cancelled' && <Button variant="secondary" loading={busy === 'refunded'} onClick={() => setPayment('refunded')}>Mark as refunded</Button>}
                {canCancel(order.status) && <Button variant="danger" loading={busy === 'cancelled'} onClick={() => setStatus('cancelled')}>Cancel order</Button>}
              </div>
              {order.status === 'cancelled' && order.payment_status === 'paid' && <p className="alert alert-warn"><Icon name="alert" size={18} /> This order was paid but cancelled. Refund the customer, then mark the payment as refunded.</p>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export default function Orders() {
  useTitle('Orders · Admin');
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState({ q: '', status: params.get('status') || '', payment_status: '' });
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const q = useDebounced(filters.q);
  const openId = params.get('open');
  const { data, loading, error, reload } = useAsync(() => api.get('/admin/orders', { q, status: filters.status, payment_status: filters.payment_status, page, per_page: 12 }), [q, filters.status, filters.payment_status, page]);
  useEffect(() => setPage(1), [q, filters.status, filters.payment_status]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await api.blob('/admin/orders/export.csv', { q, status: filters.status, payment_status: filters.payment_status });
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement('a'), { href: url, download: `orders-${new Date().toISOString().slice(0, 10)}.csv` });
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    } catch (e) { toast.error(e.message); }
    setExporting(false);
  };

  return (
    <AdminLayout title="Orders" actions={<Button size="sm" variant="secondary" icon="download" loading={exporting} onClick={exportCsv}>Export CSV</Button>}>
      <div className="tabs" role="tablist" aria-label="Filter by status">
        {['', 'pending', 'approved', 'processing', 'shipped', 'delivered', 'cancelled'].map((s) => (
          <button key={s || 'all'} role="tab" aria-selected={filters.status === s} className={filters.status === s ? 'active' : ''} onClick={() => setFilters({ ...filters, status: s })}>{s ? STATUS_LABELS[s] : 'All orders'}</button>
        ))}
      </div>
      <div className="toolbar">
        <div className="search-inline"><Icon name="search" size={16} /><input type="search" placeholder="Search order number, customer or email…" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} aria-label="Search orders" /></div>
        <select value={filters.payment_status} onChange={(e) => setFilters({ ...filters, payment_status: e.target.value })} aria-label="Filter by payment">
          <option value="">Any payment</option><option value="unpaid">Unpaid</option><option value="paid">Paid</option><option value="refunded">Refunded</option>
        </select>
      </div>
      {loading && !data ? <PageLoader /> : error ? <ErrorState error={error} onRetry={reload} /> : data.items.length === 0 ? (
        <EmptyState icon="clipboard" title="No orders found" text="Orders placed by customers will appear here." />
      ) : (
        <div className="panel flush">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Items</th><th>Status</th><th>Payment</th><th className="num">Total</th></tr></thead>
              <tbody>
                {data.items.map((o) => (
                  <tr key={o.id} className="clickable" tabIndex={0} onClick={() => setParams({ open: o.id })} onKeyDown={(e) => e.key === 'Enter' && setParams({ open: o.id })}>
                    <td><strong>{o.order_number}</strong></td>
                    <td>{o.customer?.name}<small className="muted block">{o.customer?.email}</small></td>
                    <td>{formatDate(o.created_at)}</td><td>{o.item_count}</td>
                    <td><StatusBadge status={o.status} /></td>
                    <td><PaymentBadge status={o.payment_status} /><small className="muted block">{METHOD_LABELS[o.payment_method]}</small></td>
                    <td className="num">{money(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-foot"><small className="muted">{data.total} orders</small><Pagination page={data.page} pages={data.pages} onChange={setPage} /></div>
        </div>
      )}
      {openId && <OrderModal orderId={openId} onClose={() => setParams({ open: '' })} onChanged={reload} />}
    </AdminLayout>
  );
}
