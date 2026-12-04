import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icons';
import { Button, PageLoader } from '../components/ui';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { useTitle } from '../lib/hooks';
import { Link, useNavigate, useSearchParams } from '../lib/router';

export default function PaymentReturn() {
  useTitle('Payment status');
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const txRef = params.get('tx_ref') || params.get('trx_ref') || '';
  const [state, setState] = useState({ phase: 'checking', order: null, outcome: null, error: null });
  const [busy, setBusy] = useState(false);
  const attempts = useRef(0);

  const check = async () => {
    setState((s) => ({ ...s, phase: 'checking' }));
    try {
      const data = await api.post('/payments/chapa/verify', { tx_ref: txRef });
      setState({ phase: 'done', order: data.order, outcome: data.outcome, error: null });
      return data.outcome;
    } catch (error) {
      setState({ phase: 'error', order: null, outcome: null, error });
      return error.status === 0 || error.status === 502 ? 'network' : 'error';
    }
  };

  useEffect(() => {
    if (!txRef) { setState({ phase: 'error', order: null, outcome: null, error: new Error('Missing payment reference.') }); return undefined; }
    let timer;
    let cancelled = false;
    const run = async () => {
      const outcome = await check();
      // Chapa can take a few seconds to confirm: retry a couple of times automatically.
      if (!cancelled && (outcome === 'pending' || outcome === 'network') && attempts.current < 3) { attempts.current += 1; timer = setTimeout(run, 3000); }
    };
    run();
    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txRef]);

  const payAgain = async () => {
    setBusy(true);
    try {
      const data = await api.post(`/orders/${state.order.id}/pay`, { return_origin: window.location.origin });
      window.location.assign(data.payment.checkout_url);
    } catch (error) { setState((s) => ({ ...s, error })); setBusy(false); }
  };

  if (state.phase === 'checking') return <PageLoader label="Confirming your payment with Chapa…" />;
  const { order, outcome, error } = state;
  const paid = outcome === 'paid';

  return (
    <div className="container page narrow">
      <div className="result-card">
        <span className={`result-icon ${paid ? 'ok' : outcome === 'pending' ? 'warn' : 'bad'}`}><Icon name={paid ? 'check' : outcome === 'pending' ? 'clock' : 'alert'} size={34} /></span>
        {paid ? (
          <>
            <h1>Payment successful</h1>
            <p>Thank you! We received {money(order.total)} for order <strong>{order.order_number}</strong>. We'll start preparing it right away.</p>
          </>
        ) : outcome === 'pending' ? (
          <>
            <h1>Payment not confirmed yet</h1>
            <p>We haven't received confirmation from Chapa yet. If you already paid, wait a moment and check again - your order is safe.</p>
          </>
        ) : (
          <>
            <h1>{outcome === 'failed' ? 'Payment was not completed' : 'We could not confirm the payment'}</h1>
            <p>{error?.message || 'No money was taken for this attempt. You can try again from your order page.'}</p>
            {error && <p className="small muted">If money left your account, <strong>please do not pay again</strong>. Press “Check again”, or open <em>My orders</em> and use “Check payment status” on the order.</p>}
          </>
        )}
        <div className="result-actions">
          {order && <Button onClick={() => navigate(`/orders/${order.id}`)}>View order</Button>}
          {(outcome === 'pending' || (error && !order)) && <Button variant="secondary" icon="refresh" onClick={() => { attempts.current = 0; check(); }}>Check again</Button>}
          {order && !paid && order.status === 'pending' && <Button variant="secondary" onClick={payAgain} loading={busy}>Pay again</Button>}
          {!order && <Button onClick={() => navigate('/account/orders')}>My orders</Button>}
          <Link to="/shop" className="btn btn-ghost">Continue shopping</Link>
        </div>
      </div>
    </div>
  );
}
