import { Button, ErrorState, PageLoader, ProductImage } from '../components/ui';
import { useCart } from '../context/Cart';
import { useConfig } from '../context/Config';
import { useToast } from '../context/Toast';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { useAsync, useTitle } from '../lib/hooks';
import { Link } from '../lib/router';

export default function Bundles() {
  useTitle('Bundle deals');
  const cart = useCart();
  const { config } = useConfig();
  const toast = useToast();
  const { data, loading, error, reload } = useAsync((signal) => api.get('/bundles', undefined, { signal }), []);

  const addBundle = (bundle) => {
    const canAdd = bundle.products.every((product) => {
      const current = cart.items.find((item) => item.id === product.id);
      return product.stock > 0 && (!current || current.quantity < Math.min(product.stock, config.max_line_quantity));
    });
    if (!canAdd) {
      toast.error('There is not enough stock to add this bundle to your cart.');
      return;
    }
    bundle.products.forEach((product) => cart.add(product, 1, { openDrawer: false, showToast: false }));
    toast.success(`${bundle.name} added. Bundle savings are included in your cart.`);
    cart.openDrawer();
  };

  return (
    <div className="container page">
      <div className="section-head">
        <div>
          <h1>Bundle deals</h1>
          <p className="muted">Pick a set and its savings are applied automatically in your cart and at checkout.</p>
        </div>
      </div>
      {loading && !data ? <PageLoader /> : error ? <ErrorState error={error} onRetry={reload} /> : data.bundles.length === 0 ? (
        <p className="muted">No bundle deals are available right now.</p>
      ) : (
        <div className="bundle-grid">
          {data.bundles.map((bundle) => (
            <article key={bundle.id} className="bundle-card card">
              <div>
                <h2>{bundle.name}</h2>
                <p className="muted">{bundle.description}</p>
              </div>
              <div className="bundle-products">
                {bundle.products.map((product) => (
                  <Link key={product.id} to={`/products/${product.id}`} className="bundle-product">
                    <ProductImage product={product} className="bundle-image" />
                    <span>{product.name}</span>
                    <small>{money(product.price)}</small>
                  </Link>
                ))}
              </div>
              <div className="bundle-price">
                <strong>{money(bundle.price)}</strong>
                <span>Save {money(bundle.saving)} when all items are in your cart.</span>
              </div>
              {!bundle.available && <p className="error-text">One or more items are currently out of stock.</p>}
              <Button block disabled={!bundle.available} onClick={() => addBundle(bundle)}>Add bundle to cart</Button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
