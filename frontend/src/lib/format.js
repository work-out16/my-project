let currency = 'ETB';
export const setCurrency = (code) => {
  currency = code || 'ETB';
};

export function money(value) {
  const amount = Number(value || 0);
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })
      .format(amount)
      .replace(/\u00a0/g, ' ');
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export const formatDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

export const formatDateTime = (iso) =>
  iso
    ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';

export const STATUS_LABELS = {
  pending: 'Pending',
  approved: 'Approved',
  processing: 'Processing',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const PAYMENT_LABELS = { unpaid: 'Unpaid', paid: 'Paid', refunded: 'Refunded' };
export const METHOD_LABELS = { chapa: 'Chapa (online)', cod: 'Cash on delivery', bank: 'Bank transfer' };
export const ORDER_FLOW = ['pending', 'approved', 'processing', 'shipped', 'delivered'];

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
