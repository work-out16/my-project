import { CategoryTile } from '../components/Layout';
import { Icon } from '../components/Icons';
import { ProductCard, ProductGridSkeleton } from '../components/ProductCard';
import HeroProductScene from '../components/HeroProductScene';
import ShowcaseScene from '../components/ShowcaseScene';
import HeroBrandScene from '../components/HeroBrandScene';
import HeroVideoBackdrop from '../components/HeroVideoBackdrop';
import { Button, ErrorState } from '../components/ui';
import { useConfig } from '../context/Config';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { useAsync, useTitle } from '../lib/hooks';
import { Link, useNavigate } from '../lib/router';

const PERKS = [
  { icon: 'truck', title: 'Fast delivery', text: 'Delivered in 2-4 days' },
  { icon: 'shield', title: 'Secure payment', text: 'Chapa, cash or bank transfer' },
  { icon: 'refresh', title: 'Easy returns', text: '7-day return guarantee' },
  { icon: 'headphones', title: 'Friendly support', text: 'Real people, quick answers' },
];

export default function Home() {
  useTitle('');
  const navigate = useNavigate();
  const { config, categories } = useConfig();
  const featured = useAsync((signal) => api.get('/products', { featured: 1, per_page: 8, sort: 'rating' }, { signal }), []);
  const newest = useAsync((signal) => api.get('/products', { per_page: 8, sort: 'newest' }, { signal }), []);
  const sale = useAsync((signal) => api.get('/products', { on_sale: 1, per_page: 4 }, { signal }), []);
  const featuredProducts = featured.data?.items || [];
  const heroSpeaker = featuredProducts.find((product) => product.name.toLowerCase() === 'bluetooth speaker');
  const heroProducts = [
    ...(heroSpeaker ? [heroSpeaker] : []),
    ...featuredProducts.filter((product) => product.id !== heroSpeaker?.id),
  ].slice(0, 3);

  return (
    <>
      <section className="hero">
        <HeroVideoBackdrop />
        <div className="container hero-inner">
          <div className="hero-copy">
            <span className="eyebrow">Technology for everyday life</span>
            <h1>Shop smarter with EtechStar.</h1>
            <p>Phones, laptops, audio, furniture and more - carefully selected, fairly priced and delivered to your door.</p>
            <div className="hero-cta">
              <Button size="lg" onClick={() => navigate('/shop')}>Shop all products</Button>
              {sale.data?.total > 0 && <Button size="lg" variant="outline" onClick={() => navigate('/shop?on_sale=1')}>See offers</Button>}
            </div>
            <ul className="hero-points">
              <li><Icon name="check" size={16} /> Free delivery over {money(config.free_shipping_threshold)}</li>
              <li><Icon name="check" size={16} /> Pay online or on delivery</li>
            </ul>
          </div>
          <div className="hero-brand-center"><HeroBrandScene /></div>
          <HeroProductScene products={heroProducts} initialProductId={heroSpeaker?.id} initialPhotoIndex={1} />
        </div>
      </section>

      <ShowcaseScene products={featured.data?.items || []} freeShipping={config.free_shipping_threshold} />

      <section className="perks">
        <div className="container perks-grid">
          {PERKS.map((p) => (
            <div key={p.title} className="perk">
              <span className="perk-icon"><Icon name={p.icon} size={22} /></span>
              <div><strong>{p.title}</strong><small>{p.text}</small></div>
            </div>
          ))}
        </div>
      </section>

      {categories.length > 0 && (
        <section className="section">
          <div className="container">
            <div className="section-head"><h2>Shop by category</h2><Link to="/shop" className="more">All products <Icon name="right" size={16} /></Link></div>
            <div className="category-grid">{categories.map((c) => <CategoryTile key={c.id} category={c} />)}</div>
          </div>
        </section>
      )}

      <section className="section">
        <div className="container">
          <div className="section-head"><h2>Featured products</h2><Link to="/shop?sort=rating" className="more">View more <Icon name="right" size={16} /></Link></div>
          {featured.loading ? <ProductGridSkeleton /> : featured.error ? <ErrorState error={featured.error} onRetry={featured.reload} /> : (
            <div className="product-grid">{featured.data.items.map((p) => <ProductCard key={p.id} product={p} />)}</div>
          )}
        </div>
      </section>

      {(sale.loading || sale.data?.total > 0) && (
        <section className="section section-deals">
          <div className="container">
            <div className="section-head">
              <div><span className="eyebrow small">Limited-time savings</span><h2>Special offers</h2></div>
              <Link to="/shop?on_sale=1" className="more">Shop all offers <Icon name="right" size={16} /></Link>
            </div>
            {sale.loading ? <ProductGridSkeleton count={4} /> : sale.error ? <ErrorState error={sale.error} onRetry={sale.reload} /> : (
              <div className="product-grid">{sale.data.items.map((p) => <ProductCard key={p.id} product={p} />)}</div>
            )}
          </div>
        </section>
      )}

      <section className="promo">
        <div className="container promo-inner">
          <div>
            <span className="eyebrow light">Pay your way</span>
            <h2>Telebirr, CBE Birr, M-Pesa, cards - or cash on delivery.</h2>
            <p>Secure online payments through Chapa, or simply pay when your order arrives.</p>
          </div>
          <Button size="lg" variant="accent" onClick={() => navigate('/shop')}>Start shopping</Button>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head"><h2>New arrivals</h2><Link to="/shop?sort=newest" className="more">View more <Icon name="right" size={16} /></Link></div>
          {newest.loading ? <ProductGridSkeleton /> : newest.error ? <ErrorState error={newest.error} onRetry={newest.reload} /> : (
            <div className="product-grid">{newest.data.items.map((p) => <ProductCard key={p.id} product={p} />)}</div>
          )}
        </div>
      </section>
    </>
  );
}
