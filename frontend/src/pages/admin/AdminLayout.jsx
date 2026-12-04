import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icons';
import { Avatar } from '../../components/ui';
import { useAuth } from '../../context/Auth';
import { useTheme } from '../../context/Theme';
import { Link, NavLink, scrollHomeToTop, useLocation, useNavigate } from '../../lib/router';

const LINKS = [
  ['/admin', 'Dashboard', 'grid', true],
  ['/admin/products', 'Products', 'package'],
  ['/admin/categories', 'Categories', 'tag'],
  ['/admin/orders', 'Orders', 'clipboard'],
  ['/admin/customers', 'Customers', 'users'],
];

export default function AdminLayout({ title, actions, children }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar${open ? ' open' : ''}`}>
        <Link to="/" className="admin-brand" aria-label="EtechStar storefront home" onClick={scrollHomeToTop}><img src="/etechstar-logo.svg" alt="EtechStar" /><span>Admin</span></Link>
        <nav aria-label="Admin">
          {LINKS.map(([to, label, icon, end]) => <NavLink key={to} to={to} end={end} className="admin-link"><Icon name={icon} size={19} /> {label}</NavLink>)}
        </nav>
        <div className="admin-side-foot">
          <Link to="/" className="admin-link"><Icon name="store" size={19} /> View store</Link>
          <button type="button" className="admin-link" onClick={() => { logout(); navigate('/'); }}><Icon name="logout" size={19} /> Sign out</button>
        </div>
      </aside>
      {open && <div className="admin-scrim" onClick={() => setOpen(false)} />}
      <div className="admin-main">
        <header className="admin-top">
          <button type="button" className="icon-btn admin-menu-btn" onClick={() => setOpen(true)} aria-label="Open admin menu"><Icon name="menu" size={24} /></button>
          <h1>{title}</h1>
          <div className="admin-top-actions">{actions}</div>
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <span className="admin-user"><Avatar user={user} /><span className="label">{user.name}</span></span>
        </header>
        <div className="admin-content">{children}</div>
      </div>
    </div>
  );
}
