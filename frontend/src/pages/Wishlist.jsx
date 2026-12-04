import { ProductCard, ProductGridSkeleton } from '../components/ProductCard';
import { Button, EmptyState, ErrorState } from '../components/ui';
import { useWishlist } from '../context/Wishlist';
import { api } from '../lib/api';
import { useAsync, useTitle } from '../lib/hooks';
import { useNavigate } from '../lib/router';

export default function Wishlist() {
  useTitle('Wishlist');
  const navigate = useNavigate();
  const { ids } = useWishlist();
  const { data, loading, error, reload } = useAsync((signal) => api.get('/wishlist', undefined, { signal }), []);
  const products = (data?.products || []).filter((p) => ids.includes(p.id));

  return (
    <div className="container page">
      <h1 className="page-title">My wishlist</h1>
      {loading && !data ? <ProductGridSkeleton count={4} /> : error ? <ErrorState error={error} onRetry={reload} /> : products.length === 0 ? (
        <EmptyState icon="heart" title="Your wishlist is empty" text="Tap the heart on any product to save it for later." action={<Button onClick={() => navigate('/shop')}>Discover products</Button>} />
      ) : (
        <div className="product-grid">{products.map((p) => <ProductCard key={p.id} product={p} />)}</div>
      )}
    </div>
  );
}
