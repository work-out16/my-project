import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/Auth';
import { useCart } from '../context/Cart';
import { useConfig } from '../context/Config';
import { useTheme } from '../context/Theme';
import { useWishlist } from '../context/Wishlist';
import { money } from '../lib/format';
import { assetUrl, api } from '../lib/api';
import { Link, NavLink, scrollHomeToTop, useLocation, useNavigate, useSearchParams } from '../lib/router';
import { Icon, categoryIcon } from './Icons';
import { Button, Price, ProductImage, QtyStepper } from './ui';

function SearchBox({ onDone }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const [value, setValue] = useState(params.get('q') || '');

  useEffect(() => {
    if (pathname !== '/shop') setValue('');
    else setValue(params.get('q') || '');
  }, [pathname, params]);

  const submit = (event) => {
    event.preventDefault();
    const q = value.trim();
    navigate(q ? `/shop?q=${encodeURIComponent(q)}` : '/shop');
    onDone?.();
  };
  return (
    <form className="search-box" role="search" onSubmit={submit}>
      <input type="search" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Search products…" aria-label="Search products" />
      <button type="submit" aria-label="Search"><Icon name="search" size={18} /></button>
    </form>
  );
}

function AccountMenu() {
  const { user, logout, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, []);

  if (!user) {
    return (
      <Link to="/login" className="header-action">
        <Icon name="user" /><span className="label">Sign in</span>
      </Link>
    );
  }
  return (
    <div className="menu-wrap" ref={ref}>
      <button type="button" className="header-action" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="account-menu">
        <span className="avatar">{user.avatar_url
          ? <img className="avatar-photo" src={assetUrl(user.avatar_url)} alt="" />
          : user.name.charAt(0).toUpperCase()}
        </span>
        <span className="label">{user.name.split(' ')[0]}</span>
        <Icon name="down" size={14} />
      </button>
      {open && (
        <div className="menu" id="account-menu">
          <div className="menu-head"><strong>{user.name}</strong><small>{user.email}</small></div>
          {isAdmin && <Link to="/admin"><Icon name="grid" size={16} /> Admin dashboard</Link>}
          <Link to="/account/orders"><Icon name="clipboard" size={16} /> My orders</Link>
          <Link to="/wishlist"><Icon name="heart" size={16} /> Wishlist</Link>
          <Link to="/account"><Icon name="user" size={16} /> Profile & security</Link>
          <button type="button" onClick={() => { logout(); navigate('/'); }}><Icon name="logout" size={16} /> Sign out</button>
        </div>
      )}
    </div>
  );
}

export function Header() {
  const { config, categories } = useConfig();
  const { theme, toggleTheme } = useTheme();
  const cart = useCart();
  const wishlist = useWishlist();
  const [navOpen, setNavOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setNavOpen(false), [pathname]);

  return (
    <header className="site-header">
      <div className="topbar">
        <div className="container topbar-inner">
          <span><Icon name="truck" size={15} /> {config.free_shipping_threshold ? `Free delivery on orders over ${money(config.free_shipping_threshold)}` : 'Fast delivery nationwide'}</span>
          {config.store.phone && <a href={`tel:${config.store.phone.replace(/\s/g, '')}`}><Icon name="phone" size={14} /> {config.store.phone}</a>}
        </div>
      </div>
      <div className="container header-main">
        <button type="button" className="icon-btn nav-toggle" onClick={() => setNavOpen((o) => !o)} aria-label={navOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={navOpen} aria-controls="main-navigation">
          <Icon name={navOpen ? 'close' : 'menu'} size={24} />
        </button>
        <Link to="/" className="brand" aria-label="EtechStar IT Solutions - home" onClick={scrollHomeToTop}>
          <img src="/etechstar-logo.svg" alt="EtechStar IT Solutions" />
        </Link>
        <div className="header-search"><SearchBox /></div>
        <div className="header-actions">
          <button type="button" className="header-action theme-toggle" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <AccountMenu />
          <Link to="/wishlist" className="header-action" aria-label={`Wishlist, ${wishlist.count} items`}>
            <Icon name="heart" />
            {wishlist.count > 0 && <span className="count">{wishlist.count}</span>}
            <span className="label">Wishlist</span>
          </Link>
          <button type="button" className="header-action" onClick={cart.openDrawer} aria-label={`Open cart, ${cart.count} items`}>
            <Icon name="cart" />
            {cart.count > 0 && <span className="count">{cart.count}</span>}
            <span className="label">Cart</span>
          </button>
        </div>
      </div>
      <nav id="main-navigation" className={`main-nav${navOpen ? ' open' : ''}`} aria-label="Main">
        <div className="container nav-inner">
          <div className="mobile-search"><SearchBox onDone={() => setNavOpen(false)} /></div>
          <NavLink to="/" end>Home</NavLink>
          <NavLink to="/shop" end>All products</NavLink>
          <NavLink to="/bundles">Bundle deals</NavLink>
          {categories.slice(0, 6).map((c) => (
            <Link key={c.id} to={`/shop?category=${c.slug}`}>{c.name}</Link>
          ))}
          <NavLink to="/about" className="push">About</NavLink>
          <NavLink to="/contact">Contact</NavLink>
        </div>
      </nav>
    </header>
  );
}

export function Footer() {
  const { config, categories } = useConfig();
  const { isAdmin } = useAuth();
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div>
          <Link to="/" aria-label="EtechStar IT Solutions - home" onClick={scrollHomeToTop}>
            <img src="/etechstar-logo.svg" alt="EtechStar IT Solutions" className="footer-logo" />
          </Link>
          <p>Technology and everyday essentials from {config.store.name}, delivered to your door with secure checkout.</p>
          <div className="pay-chips" aria-label="Available payment methods">
            {config.payment_methods.filter((method) => method.enabled).map((method) => (
              <Link key={method.id} to="/checkout" title={`Pay with ${method.label}`}>{method.label}</Link>
            ))}
          </div>
        </div>
        <div>
          <h4>Shop</h4>
          <ul>
            <li><Link to="/shop">All products</Link></li>
            <li><Link to="/bundles">Bundle deals</Link></li>
            {categories.slice(0, 5).map((c) => <li key={c.id}><Link to={`/shop?category=${c.slug}`}>{c.name}</Link></li>)}
          </ul>
        </div>
        <div>
          <h4>My account</h4>
          <ul>
            <li><Link to="/account">Profile</Link></li>
            <li><Link to="/account/orders">Order history</Link></li>
            <li><Link to="/wishlist">Wishlist</Link></li>
            <li><Link to="/cart">Shopping cart</Link></li>
            {isAdmin && <li><Link to="/admin">Admin dashboard</Link></li>}
          </ul>
        </div>
        <div>
          <h4>Contact us</h4>
          <ul className="contact-list">
            {config.store.address && <li><Icon name="pin" size={16} /> {config.store.address}</li>}
            {config.store.phone && <li><Icon name="phone" size={16} /> {config.store.phone}</li>}
            {config.store.email && <li><Icon name="mail" size={16} /> <a href={`mailto:${config.store.email}`}>{config.store.email}</a></li>}
            <li><Link to="/contact">Delivery, returns & FAQ</Link></li>
          </ul>
        </div>
      </div>
      <div className="footer-bottom">
        <div className="container" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>© {new Date().getFullYear()} {config.store.name}. All rights reserved.</span>
          <span style={{ opacity: 0.9, fontSize: '0.85rem', letterSpacing: '0.02em', marginRight: '60px', fontWeight: 700, fontStyle: 'italic' }}>Developed By: Workayehu Melese   © 2026</span>
        </div>
      </div>
    </footer>
  );
}

export function CartDrawer() {
  const cart = useCart();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { config } = useConfig();

  useEffect(() => { cart.closeDrawer(); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!cart.drawerOpen) return undefined;
    const esc = (e) => e.key === 'Escape' && cart.closeDrawer();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [cart.drawerOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!cart.drawerOpen) return null;
  const threshold = config.free_shipping_threshold;
  const progress = threshold ? Math.min(100, ((cart.subtotal - cart.bundleDiscount) / threshold) * 100) : 100;

  return (
    <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && cart.closeDrawer()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Shopping cart">
        <div className="drawer-head">
          <h2>Your cart <span className="muted">({cart.count})</span></h2>
          <button type="button" className="icon-btn" onClick={cart.closeDrawer} aria-label="Close cart"><Icon name="close" /></button>
        </div>
        {cart.items.length === 0 ? (
          <div className="drawer-empty">
            <Icon name="cart" size={40} strokeWidth={1.3} />
            <p>Your cart is empty.</p>
            <Button onClick={() => { cart.closeDrawer(); navigate('/shop'); }}>Start shopping</Button>
          </div>
        ) : (
          <>
            {threshold > 0 && (
              <div className="ship-progress">
                <p>{cart.freeShippingRemaining > 0 ? <>Add <strong>{money(cart.freeShippingRemaining)}</strong> more for free delivery</> : <><Icon name="check" size={14} /> You've unlocked free delivery</>}</p>
                <div className="bar"><span style={{ width: `${progress}%` }} /></div>
              </div>
            )}
            <ul className="drawer-items">
              {cart.items.map((item) => (
                <li key={item.id}>
                  <Link to={`/products/${item.id}`} className="thumb"><ProductImage product={item} /></Link>
                  <div className="info">
                    <Link to={`/products/${item.id}`} className="name">{item.name}</Link>
                    {item.stock < 1 ? <span className="error-text">Out of stock</span> : <Price price={item.price} />}
                    <div className="row-between">
                      <QtyStepper value={item.quantity} max={Math.min(item.stock, config.max_line_quantity)} onChange={(q) => cart.setQuantity(item.id, q)} label={`Quantity of ${item.name}`} />
                      <button type="button" className="link-btn danger" onClick={() => cart.remove(item.id)}>Remove</button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="drawer-foot">
              <div className="row-between"><span>Subtotal</span><strong>{money(cart.subtotal)}</strong></div>
              {cart.bundleDiscount > 0 && <div className="row-between"><span>Bundle savings</span><strong className="free">-{money(cart.bundleDiscount)}</strong></div>}
              {cart.quoteError && <small className="error-text">Cart totals could not be verified. <button type="button" className="link-btn" onClick={cart.retryQuote}>Try again</button></small>}
              <small className="muted">Delivery and total are calculated at checkout.</small>
              <Button block onClick={() => navigate('/checkout')} disabled={cart.count === 0 || cart.quoteLoading}>Checkout</Button>
              <Button block variant="secondary" onClick={() => navigate('/cart')}>View full cart</Button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

export function CategoryTile({ category }) {
  const photos = (category.images || []).slice(0, 3);
  const galleryProduct = (image) => ({
    id: category.id, name: category.name, category: category.name,
    category_id: category.id, image,
  });
  return (
    <Link to={`/shop?category=${category.slug}`} className="category-tile" aria-label={`Shop ${category.name}, ${category.product_count} products`}>
      <span className={`category-tile-gallery${photos.length ? '' : ' is-empty'}`} aria-hidden="true">
        {photos.length ? photos.map((image, index) => (
          <span className={`category-gallery-photo photo-${index + 1}`} key={`${image}-${index}`}>
            <ProductImage product={galleryProduct(image)} />
          </span>
        )) : <span className="cat-icon"><Icon name={categoryIcon(category.name)} size={32} /></span>}
        {photos.length > 0 && <span className="category-gallery-icon"><Icon name={categoryIcon(category.name)} size={17} /></span>}
      </span>
      <span className="category-tile-details">
        <span><strong>{category.name}</strong><small>{category.product_count} {category.product_count === 1 ? 'product' : 'products'}</small></span>
        <span className="category-tile-arrow"><Icon name="right" size={18} /></span>
      </span>
    </Link>
  );
}
