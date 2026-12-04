import { Component } from 'react';
import { CartDrawer, Footer, Header } from './components/Layout';
import { Button, PageLoader } from './components/ui';
import { AuthProvider, useAuth } from './context/Auth';
import { CartProvider } from './context/Cart';
import { ConfigProvider, useConfig } from './context/Config';
import { ThemeProvider } from './context/Theme';
import { ToastProvider } from './context/Toast';
import { WishlistProvider } from './context/Wishlist';
import { Navigate, Router, Routes, useLocation } from './lib/router';
import Account from './pages/Account';
import { Login, Register } from './pages/Auth';
import Cart from './pages/Cart';
import Bundles from './pages/Bundles';
import Checkout from './pages/Checkout';
import Home from './pages/Home';
import { About, Contact, NotFound } from './pages/Info';
import OrderDetail from './pages/OrderDetail';
import Orders from './pages/Orders';
import PaymentReturn from './pages/PaymentReturn';
import ProductDetail from './pages/ProductDetail';
import Shop from './pages/Shop';
import Wishlist from './pages/Wishlist';
import AdminCategories from './pages/admin/Categories';
import AdminCustomers from './pages/admin/Customers';
import AdminDashboard from './pages/admin/Dashboard';
import AdminOrders from './pages/admin/Orders';
import AdminProducts from './pages/admin/Products';

class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.error('UI error:', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="fatal">
        <h1>Something went wrong</h1>
        <p>The page hit an unexpected problem. Reloading usually fixes it.</p>
        <Button onClick={() => window.location.assign('/')}>Reload the shop</Button>
      </div>
    );
  }
}

function Shell({ children }) {
  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <Header />
      <main id="main">{children}</main>
      <Footer />
      <CartDrawer />
    </>
  );
}

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const { pathname, search } = useLocation();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} />;
  return children;
}

function RequireAdmin({ children }) {
  const { user, loading, isAdmin } = useAuth();
  const { pathname, search } = useLocation();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} />;
  if (!isAdmin) {
    return <Shell><NotFound title="Access denied" text="You need an administrator account to view this page." /></Shell>;
  }
  return children;
}

const shop = (page) => <Shell>{page}</Shell>;
const member = (page) => <Shell><RequireAuth>{page}</RequireAuth></Shell>;
const admin = (page) => <RequireAdmin>{page}</RequireAdmin>;

const ROUTES = [
  { path: '/', element: shop(<Home />) },
  { path: '/shop', element: shop(<Shop />) },
  { path: '/bundles', element: shop(<Bundles />) },
  { path: '/products/:id', element: shop(<ProductDetail />) },
  { path: '/cart', element: shop(<Cart />) },
  { path: '/checkout', element: member(<Checkout />) },
  { path: '/payment/return', element: member(<PaymentReturn />) },
  { path: '/orders/:id', element: member(<OrderDetail />) },
  { path: '/account', element: member(<Account />) },
  { path: '/account/orders', element: member(<Orders />) },
  { path: '/wishlist', element: member(<Wishlist />) },
  { path: '/login', element: shop(<Login />) },
  { path: '/register', element: shop(<Register />) },
  { path: '/about', element: shop(<About />) },
  { path: '/contact', element: shop(<Contact />) },
  { path: '/admin', element: admin(<AdminDashboard />) },
  { path: '/admin/products', element: admin(<AdminProducts />) },
  { path: '/admin/categories', element: admin(<AdminCategories />) },
  { path: '/admin/orders', element: admin(<AdminOrders />) },
  { path: '/admin/customers', element: admin(<AdminCustomers />) },
];

function AppRoutes() {
  const { ready, offline } = useConfig();
  if (!ready) return <PageLoader label="Loading the shop…" />;
  if (offline) {
    return (
      <div className="fatal">
        <h1>We can't reach the shop right now</h1>
        <p>The server did not respond. Check your connection or make sure the API is running, then try again.</p>
        {import.meta.env.DEV && (
          <p className="muted small">Development tip: start the back end first - open a second terminal, run <code>cd backend</code> then <code>python run.py</code>, and refresh this page.</p>
        )}
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </div>
    );
  }
  return <Routes routes={ROUTES} fallback={shop(<NotFound />)} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <Router>
          <ToastProvider>
            <ConfigProvider>
              <AuthProvider>
                <WishlistProvider>
                  <CartProvider>
                    <AppRoutes />
                  </CartProvider>
                </WishlistProvider>
              </AuthProvider>
            </ConfigProvider>
          </ToastProvider>
        </Router>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
