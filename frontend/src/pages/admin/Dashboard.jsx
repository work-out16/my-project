import { useState } from 'react';
import { Icon } from '../../components/Icons';
import { Badge, Button, ErrorState, PageLoader, PaymentBadge, StatusBadge } from '../../components/ui';
import { useToast } from '../../context/Toast';
import { api } from '../../lib/api';
import { STATUS_LABELS, formatDate, money } from '../../lib/format';
import { useAsync, useTitle } from '../../lib/hooks';
import { Link, useNavigate } from '../../lib/router';
import AdminLayout from './AdminLayout';

function StatCard({ icon, label, value, sub, tone = 'brand', to }) {
  const body = (
    <>
      <span className={`stat-icon tone-${tone}`}><Icon name={icon} size={22} /></span>
      <div><small>{label}</small><strong>{value}</strong>{sub && <em>{sub}</em>}</div>
    </>
  );
  return to ? <Link to={to} className="stat-card">{body}</Link> : <div className="stat-card">{body}</div>;
}

function RevenueChart({ series }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...series.map((d) => d.revenue));
  const nice = (() => { const p = 10 ** Math.floor(Math.log10(max)); return Math.ceil(max / p) * p; })();
  const W = 720, H = 220, L = 54, B = 26, T = 10, R = 8;
  const bw = (W - L - R) / series.length;
  const y = (v) => T + (H - T - B) * (1 - v / nice);
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Revenue per day over the last 30 days" onMouseLeave={() => setHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}><line x1={L} x2={W - R} y1={y(nice * t)} y2={y(nice * t)} className="grid" /><text x={L - 8} y={y(nice * t) + 4} textAnchor="end" className="axis">{nice * t >= 1000 ? `${Math.round((nice * t) / 100) / 10}k` : Math.round(nice * t)}</text></g>
        ))}
        {series.map((d, i) => (
          <g key={d.date} onMouseEnter={() => setHover(i)}>
            <rect x={L + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" />
            <rect x={L + i * bw + bw * 0.18} y={y(d.revenue)} width={bw * 0.64} height={Math.max(0, H - B - y(d.revenue))} rx="3" className={`bar${hover === i ? ' hot' : ''}`} />
            {i % 5 === 0 && <text x={L + i * bw + bw / 2} y={H - 8} textAnchor="middle" className="axis">{formatDate(d.date).slice(0, 6)}</text>}
          </g>
        ))}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: `${((L + hover * bw + bw / 2) / W) * 100}%` }}>
          <strong>{formatDate(series[hover].date)}</strong>
          <span>{money(series[hover].revenue)}</span>
          <small>{series[hover].orders} orders placed</small>
        </div>
      )}
    </div>
  );
}


function PaymentsPanel() {
  const toast = useToast();
  const { data, loading } = useAsync(() => api.get('/admin/payments/status'), []);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  if (loading || !data) return null;
  const c = data.chapa;

  const test = async () => {
    setChecking(true);
    try { const r = await api.post('/admin/payments/chapa/check'); setResult(r); (r.ok ? toast.success : toast.error)(r.message); }
    catch (e) { toast.error(e.message); }
    setChecking(false);
  };
  const copy = (text) => navigator.clipboard?.writeText(text).then(() => toast.success('Copied to clipboard'));

  return (
    <section className="panel span-2">
      <div className="panel-head">
        <h2>Online payments - Chapa</h2>
        <div className="order-badges">
          <Badge tone={c.configured ? 'success' : 'warn'}>{c.configured ? 'Connected' : 'Not configured'}</Badge>
          {c.mode && <Badge tone={c.mode === 'live' ? 'brand' : 'accent'}>{c.mode === 'live' ? 'Live mode' : 'Test mode'}</Badge>}
        </div>
      </div>
      {c.mode === 'test' && <p className="muted small">Test mode: payments are simulated by Chapa and no real money moves. Switch to your live secret key when you are ready to sell.</p>}
      {c.warnings.map((w) => <div key={w} className="alert alert-warn"><Icon name="alert" size={18} /><span>{w}</span></div>)}
      {c.configured && (
        <dl className="kv-list">
          <div><dt>Return page</dt><dd><code>{c.return_url}</code></dd></div>
          <div><dt>Callback URL</dt><dd>{c.callback_url ? <><code>{c.callback_url}</code> <button type="button" className="link-btn" onClick={() => copy(c.callback_url)}>Copy</button></> : <span className="muted">Set PUBLIC_API_URL</span>}</dd></div>
          <div><dt>Webhook URL</dt><dd>{c.webhook_url ? <><code>{c.webhook_url}</code> <button type="button" className="link-btn" onClick={() => copy(c.webhook_url)}>Copy</button></> : <span className="muted">Set PUBLIC_API_URL</span>}</dd></div>
          <div><dt>Webhook secret</dt><dd>{c.webhook_secret_set ? 'Set' : <span className="muted">Not set</span>}</dd></div>
        </dl>
      )}
      <div className="inline-actions">
        <Button variant="secondary" size="sm" icon="shield" loading={checking} onClick={test} disabled={!c.configured}>Test connection</Button>
        {result && <span className={result.ok ? 'free' : 'error-text'}>{result.message}</span>}
      </div>
    </section>
  );
}

export default function Dashboard() {
  useTitle('Admin dashboard');
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsync(() => api.get('/admin/stats'), []);

  return (
    <AdminLayout title="Dashboard" actions={<Button variant="secondary" size="sm" icon="refresh" onClick={reload}>Refresh</Button>}>
      {loading && !data ? <PageLoader /> : error ? <ErrorState error={error} onRetry={reload} /> : (() => {
        const t = data.totals;
        const statusMax = Math.max(1, ...Object.values(data.orders_by_status));
        return (
          <>
            <div className="stat-grid">
              <StatCard icon="dollar" label="Total revenue" value={money(t.revenue)} sub={`${money(t.revenue_30d)} in last 30 days`} tone="success" />
              <StatCard icon="clipboard" label="Orders" value={t.orders} sub={`${t.pending_orders} pending`} tone="brand" to="/admin/orders" />
              <StatCard icon="users" label="Customers" value={t.customers} sub={`+${t.new_customers_30d} in last 30 days`} tone="accent" to="/admin/customers" />
              <StatCard icon="package" label="Active products" value={t.products} sub={`${data.low_stock.length} need restocking`} tone="info" to="/admin/products" />
            </div>

            <div className="admin-grid">
              <section className="panel span-2">
                <div className="panel-head"><h2>Revenue - last 30 days</h2><small className="muted">Paid orders, by payment date</small></div>
                <RevenueChart series={data.series} />
              </section>
              <section className="panel">
                <div className="panel-head"><h2>Orders by status</h2></div>
                <ul className="status-bars">
                  {Object.entries(data.orders_by_status).map(([status, count]) => (
                    <li key={status}><span>{STATUS_LABELS[status]}</span><div className="bar"><span className={`s-${status}`} style={{ width: `${(count / statusMax) * 100}%` }} /></div><strong>{count}</strong></li>
                  ))}
                </ul>
              </section>

              <section className="panel">
                <div className="panel-head"><h2>Best sellers</h2></div>
                {data.top_products.length === 0 ? <p className="muted">No sales yet.</p> : (
                  <ol className="rank-list">
                    {data.top_products.map((p, i) => <li key={p.name}><span className="rank">{i + 1}</span><div><strong>{p.name}</strong><small className="muted">{p.quantity} sold</small></div><span>{money(p.revenue)}</span></li>)}
                  </ol>
                )}
              </section>
              <section className="panel">
                <div className="panel-head"><h2>Low stock</h2><Link to="/admin/products" className="more">Manage</Link></div>
                {data.low_stock.length === 0 ? <p className="muted">All products are well stocked.</p> : (
                  <ul className="rank-list">
                    {data.low_stock.map((p) => <li key={p.id}><Icon name="alert" size={18} className={p.stock === 0 ? 'text-danger' : 'text-warn'} /><div><strong>{p.name}</strong></div><span className={p.stock === 0 ? 'text-danger' : 'text-warn'}>{p.stock === 0 ? 'Out of stock' : `${p.stock} left`}</span></li>)}
                  </ul>
                )}
              </section>
              <PaymentsPanel />
              <section className="panel span-2">
                <div className="panel-head"><h2>Recent orders</h2><Link to="/admin/orders" className="more">View all</Link></div>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Status</th><th>Payment</th><th className="num">Total</th></tr></thead>
                    <tbody>
                      {data.recent_orders.map((o) => (
                        <tr key={o.id} className="clickable" onClick={() => navigate(`/admin/orders?open=${o.id}`)}>
                          <td><strong>{o.order_number}</strong></td><td>{o.customer?.name}</td><td>{formatDate(o.created_at)}</td>
                          <td><StatusBadge status={o.status} /></td><td><PaymentBadge status={o.payment_status} /></td><td className="num">{money(o.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </>
        );
      })()}
    </AdminLayout>
  );
}
