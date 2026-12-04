import { Button, EmptyState, ErrorState, PageLoader, Pagination, PaymentBadge, ProductImage, StatusBadge } from '../components/ui';
import { api } from '../lib/api';
import { STATUS_LABELS, formatDate, money, plural } from '../lib/format';
import { useAsync, useTitle } from '../lib/hooks';
import { Link, useNavigate, useSearchParams } from '../lib/router';

export default function Orders() {
  useTitle('My orders');
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const page = Number(params.get('page')) || 1;
  const { data, loading, error, reload } = useAsync((signal) => api.get('/orders', { status, page, per_page: 8 }, { signal }), [status, page]);

  return (
    <div className="container page">
      <h1 className="page-title">My orders</h1>
      <div className="tabs" role="tablist" aria-label="Filter by status">
        {['', 'pending', 'approved', 'processing', 'shipped', 'delivered', 'cancelled'].map((s) => (
          <button key={s || 'all'} role="tab" aria-selected={status === s} className={status === s ? 'active' : ''} onClick={() => setParams({ status: s, page: '' }, { replace: false })}>
            {s ? STATUS_LABELS[s] : 'All'}
          </button>
        ))}
      </div>
      {loading && !data ? <PageLoader /> : error ? <ErrorState error={error} onRetry={reload} /> : data.items.length === 0 ? (
        <EmptyState icon="clipboard" title="No orders here yet" text={status ? 'No orders with this status.' : 'When you place an order it will show up here.'} action={<Button onClick={() => navigate('/shop')}>Start shopping</Button>} />
      ) : (
        <>
          <ul className="order-cards">
            {data.items.map((order) => (
              <li key={order.id} className="order-card">
                <div className="order-card-head">
                  <div><Link to={`/orders/${order.id}`} className="order-no">{order.order_number}</Link><small className="muted">{formatDate(order.created_at)} · {plural(order.item_count, 'item')}</small></div>
                  <div className="order-badges"><StatusBadge status={order.status} /><PaymentBadge status={order.payment_status} /></div>
                </div>
                <div className="order-card-body">
                  <div className="thumbs">{order.items.slice(0, 4).map((i) => <span key={i.id} className="thumb"><ProductImage product={i} /></span>)}{order.items.length > 4 && <span className="more-thumbs">+{order.items.length - 4}</span>}</div>
                  <div className="order-card-total"><small className="muted">Total</small><strong>{money(order.total)}</strong></div>
                  <Button variant="secondary" size="sm" onClick={() => navigate(`/orders/${order.id}`)}>View details</Button>
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} pages={data.pages} onChange={(n) => setParams({ page: n > 1 ? n : '' }, { replace: false })} />
        </>
      )}
    </div>
  );
}
