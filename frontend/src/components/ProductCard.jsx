import { useCart } from '../context/Cart';
import { useWishlist } from '../context/Wishlist';
import { Link } from '../lib/router';
import { Icon } from './Icons';
import { Button, Price, ProductImage, Stars } from './ui';

export function ProductCard({ product }) {
  const cart = useCart();
  const wishlist = useWishlist();
  const saved = wishlist.has(product.id);
  const out = product.stock < 1;
  const low = !out && product.stock <= 5;

  return (
    <article className="product-card">
      <div className="product-media">
        <Link to={`/products/${product.id}`} aria-label={product.name}>
          <ProductImage product={product} />
        </Link>
        <div className="product-badges">
          {product.discount_percent > 0 && <span className="tag tag-sale">-{product.discount_percent}%</span>}
          {out && <span className="tag tag-out">Out of stock</span>}
          {low && <span className="tag tag-low">Only {product.stock} left</span>}
        </div>
        <button
          type="button" className={`wish-btn${saved ? ' on' : ''}`} onClick={() => wishlist.toggle(product)}
          aria-pressed={saved} aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
        >
          <Icon name="heart" size={18} fill={saved} />
        </button>
      </div>
      <div className="product-body">
        <span className="product-cat">{product.category}</span>
        <h3 className="product-name"><Link to={`/products/${product.id}`}>{product.name}</Link></h3>
        {product.rating_count > 0 ? <Stars value={product.rating_avg} count={product.rating_count} size={14} /> : <span className="muted small">No reviews yet</span>}
        <div className="product-foot">
          <Price price={product.price} compare={product.compare_at_price} />
          <Button size="sm" onClick={() => cart.add(product)} disabled={out} icon="cart" aria-label={`Add ${product.name} to cart`}>
            {out ? 'Sold out' : 'Add'}
          </Button>
        </div>
      </div>
    </article>
  );
}

export function ProductGridSkeleton({ count = 8 }) {
  return (
    <div className="product-grid" aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="product-card skeleton-card">
          <span className="skeleton" style={{ aspectRatio: '1 / 1', width: '100%', borderRadius: 0 }} />
          <div className="product-body">
            <span className="skeleton" style={{ height: 12, width: '40%' }} />
            <span className="skeleton" style={{ height: 18, width: '85%' }} />
            <span className="skeleton" style={{ height: 14, width: '55%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}
