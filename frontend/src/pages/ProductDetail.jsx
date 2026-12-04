import { useEffect, useState } from 'react';
import { Icon } from '../components/Icons';
import { ProductCard } from '../components/ProductCard';
import { Button, ErrorState, Field, PageLoader, Price, ProductImage, QtyStepper, StarInput, Stars, Badge } from '../components/ui';
import { useAuth } from '../context/Auth';
import { useCart } from '../context/Cart';
import { useConfig } from '../context/Config';
import { useToast } from '../context/Toast';
import { useWishlist } from '../context/Wishlist';
import { api } from '../lib/api';
import { formatDate, money } from '../lib/format';
import { useAsync, useTitle } from '../lib/hooks';
import { Link, useNavigate, useParams } from '../lib/router';

function Reviews({ product, breakdown, onChanged }) {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [reviews, setReviews] = useState([]);
  const [meta, setMeta] = useState({ pages: 1, total: 0, mine: null });
  const [form, setForm] = useState({ rating: 0, title: '', comment: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  const load = (nextPage = 1, replace = true) =>
    api.get(`/products/${product.id}/reviews`, { page: nextPage }).then((d) => {
      setReviews((list) => (replace ? d.items : [...list, ...d.items]));
      setMeta({ pages: d.pages, total: d.total, mine: d.mine });
      setPage(nextPage);
    }).catch(() => {});

  useEffect(() => { load(1, true); }, [product.id, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const startEdit = () => {
    setForm({ rating: meta.mine.rating, title: meta.mine.title || '', comment: meta.mine.comment || '' });
    setEditing(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.rating) { setErrors({ rating: 'Choose a star rating' }); return; }
    setBusy(true); setErrors({});
    try {
      await api.post(`/products/${product.id}/reviews`, form);
      toast.success(meta.mine ? 'Review updated' : 'Thanks for your review!');
      setEditing(false); setForm({ rating: 0, title: '', comment: '' });
      await load(1, true);
      onChanged();
    } catch (error) {
      setErrors(error.details || {});
      toast.error(error.message);
    } finally { setBusy(false); }
  };

  const remove = async () => {
    try {
      await api.delete(`/reviews/${meta.mine.id}`);
      toast.success('Review deleted');
      await load(1, true);
      onChanged();
    } catch (error) { toast.error(error.message); }
  };

  const total = product.rating_count;
  return (
    <section className="reviews" id="reviews" aria-labelledby="reviews-title">
      <h2 id="reviews-title">Customer reviews</h2>
      <div className="reviews-layout">
        <div className="reviews-summary">
          <div className="big-rating">
            <strong>{product.rating_avg ? product.rating_avg.toFixed(1) : '-'}</strong>
            <Stars value={product.rating_avg} size={20} showCount={false} />
            <small>{total} {total === 1 ? 'review' : 'reviews'}</small>
          </div>
          <ul className="breakdown">
            {[5, 4, 3, 2, 1].map((star) => (
              <li key={star}>
                <span>{star} <Icon name="star" size={12} fill /></span>
                <div className="bar"><span style={{ width: total ? `${((breakdown[star] || 0) / total) * 100}%` : 0 }} /></div>
                <small>{breakdown[star] || 0}</small>
              </li>
            ))}
          </ul>
        </div>

        <div className="reviews-main">
          {!user ? (
            <div className="review-cta"><p>Bought this product? Share your experience.</p><Button variant="secondary" onClick={() => navigate(`/login?next=${encodeURIComponent(window.location.pathname)}`)}>Sign in to write a review</Button></div>
          ) : meta.mine && !editing ? (
            <div className="review-cta">
              <p><strong>Your review:</strong> {meta.mine.rating}/5 {meta.mine.title && `- ${meta.mine.title}`}</p>
              <div className="inline-actions"><Button size="sm" variant="secondary" onClick={startEdit}>Edit</Button><Button size="sm" variant="ghost" onClick={remove}>Delete</Button></div>
            </div>
          ) : (
            <form className="review-form" onSubmit={submit} noValidate>
              <h3>{meta.mine ? 'Edit your review' : 'Write a review'}</h3>
              <Field label="Your rating" error={errors.rating}><div><StarInput value={form.rating} onChange={(rating) => setForm({ ...form, rating })} /></div></Field>
              <Field label="Title (optional)" error={errors.title}><input value={form.title} maxLength={120} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Sum it up in a few words" /></Field>
              <Field label="Review (optional)" error={errors.comment}><textarea rows={4} value={form.comment} maxLength={2000} onChange={(e) => setForm({ ...form, comment: e.target.value })} placeholder="What did you like or dislike?" /></Field>
              <div className="inline-actions">
                <Button type="submit" loading={busy}>{meta.mine ? 'Update review' : 'Submit review'}</Button>
                {editing && <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
              </div>
            </form>
          )}

          {reviews.length === 0 ? <p className="muted">No reviews yet - be the first to review this product.</p> : (
            <ul className="review-list">
              {reviews.map((r) => (
                <li key={r.id}>
                  <div className="row-between"><Stars value={r.rating} size={15} showCount={false} /><small className="muted">{formatDate(r.created_at)}</small></div>
                  {r.title && <h4>{r.title}</h4>}
                  {r.comment && <p>{r.comment}</p>}
                  <small className="muted">{r.author} {r.verified_purchase && <Badge tone="success">Verified purchase</Badge>}</small>
                </li>
              ))}
            </ul>
          )}
          {page < meta.pages && <Button variant="secondary" onClick={() => load(page + 1, false)}>Show more reviews</Button>}
        </div>
      </div>
    </section>
  );
}

function ProductGallery({ product }) {
  const images = product.images?.length ? product.images : product.image ? [product.image] : [];
  const [active, setActive] = useState(0);
  useEffect(() => setActive(0), [product.id]);
  const show = (index) => setActive((index + images.length) % images.length);

  return (
    <div className="product-gallery">
      <div className="detail-media">
        <ProductImage product={{ ...product, image: images[active] || '' }} eager />
        {product.discount_percent > 0 && <span className="tag tag-sale">-{product.discount_percent}%</span>}
        {images.length > 1 && <>
          <button type="button" className="gallery-arrow gallery-prev" onClick={() => show(active - 1)} aria-label="Show previous product photo"><Icon name="left" /></button>
          <button type="button" className="gallery-arrow gallery-next" onClick={() => show(active + 1)} aria-label="Show next product photo"><Icon name="right" /></button>
          <span className="gallery-count">{active + 1} / {images.length}</span>
        </>}
      </div>
      {images.length > 1 && (
        <div className="gallery-thumbnails" role="group" aria-label="Choose product photo">
          {images.map((image, index) => (
            <button key={`${image}-${index}`} type="button" className={`gallery-thumb${active === index ? ' active' : ''}`}
              onClick={() => setActive(index)} aria-label={`Show product photo ${index + 1}`} aria-pressed={active === index}>
              <ProductImage product={{ ...product, image }} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const cart = useCart();
  const wishlist = useWishlist();
  const { config } = useConfig();
  const [qty, setQty] = useState(1);
  const detail = useAsync((signal) => api.get(`/products/${id}`, undefined, { signal }), [id]);
  const related = useAsync((signal) => api.get(`/products/${id}/related`, undefined, { signal }), [id]);
  const product = detail.data?.product;
  useTitle(product?.name || 'Product', product ? {
    description: product.description || `${product.name} available from EtechStar Shop in Ethiopia. Check product details, pricing, and delivery options.`,
    image: product.image,
    type: 'product',
  } : {});
  useEffect(() => setQty(1), [id]);

  if (detail.loading && !detail.data) return <PageLoader />;
  if (detail.error) {
    return (
      <div className="container page">
        <ErrorState error={detail.error.status === 404 ? new Error('This product is no longer available.') : detail.error} onRetry={detail.error.status === 404 ? undefined : detail.reload} />
        {detail.error.status === 404 && <p className="center"><Button onClick={() => navigate('/shop')}>Browse products</Button></p>}
      </div>
    );
  }

  const out = product.stock < 1;
  const maxQty = Math.min(product.stock, config.max_line_quantity);
  const saved = wishlist.has(product.id);

  return (
    <div className="container page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/">Home</Link><Icon name="right" size={14} />
        <Link to="/shop">Shop</Link><Icon name="right" size={14} />
        <Link to={`/shop?category=${product.category_slug}`}>{product.category}</Link><Icon name="right" size={14} />
        <span>{product.name}</span>
      </nav>

      <div className="product-detail">
        <ProductGallery product={product} />
        <div className="detail-info">
          <Link to={`/shop?category=${product.category_slug}`} className="product-cat">{product.category}</Link>
          <h1>{product.name}</h1>
          <a href="#reviews" className="rating-link">
            {product.rating_count ? <Stars value={product.rating_avg} count={product.rating_count} size={18} /> : <span className="muted small">No reviews yet</span>}
          </a>
          <Price price={product.price} compare={product.compare_at_price} size="xl" />
          {product.discount_percent > 0 && <p className="save-note">You save {money(product.compare_at_price - product.price)}</p>}

          <p className={`stock-line ${out ? 'out' : product.stock <= 5 ? 'low' : 'in'}`}>
            <Icon name={out ? 'close' : 'check'} size={16} />
            {out ? 'Out of stock' : product.stock <= 5 ? `Only ${product.stock} left in stock` : 'In stock'}
          </p>
          <p className="detail-desc">{product.description}</p>

          <div className="buy-row">
            {!out && <QtyStepper value={qty} max={maxQty} onChange={(n) => setQty(Math.max(1, Math.min(maxQty, n)))} />}
            <Button size="lg" icon="cart" disabled={out} onClick={() => cart.add(product, qty)}>{out ? 'Sold out' : 'Add to cart'}</Button>
            <Button size="lg" variant="secondary" disabled={out} onClick={() => { cart.add(product, qty, { openDrawer: false }); navigate('/checkout'); }}>Buy now</Button>
            <button type="button" className={`wish-btn inline${saved ? ' on' : ''}`} aria-pressed={saved} aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'} onClick={() => wishlist.toggle(product)}><Icon name="heart" size={22} fill={saved} /></button>
          </div>

          <ul className="assurances">
            <li><Icon name="truck" size={18} /> {config.free_shipping_threshold ? `Free delivery over ${money(config.free_shipping_threshold)}` : 'Fast delivery'} - arrives in 2-4 days</li>
            <li><Icon name="refresh" size={18} /> 7-day returns on unused items</li>
            <li><Icon name="shield" size={18} /> Secure checkout with Chapa, cash or bank transfer</li>
          </ul>
        </div>
      </div>

      <Reviews product={product} breakdown={detail.data.rating_breakdown} onChanged={detail.reload} />

      {related.data?.products?.length > 0 && (
        <section className="section tight">
          <div className="section-head"><h2>You may also like</h2></div>
          <div className="product-grid">{related.data.products.map((p) => <ProductCard key={p.id} product={p} />)}</div>
        </section>
      )}
    </div>
  );
}
