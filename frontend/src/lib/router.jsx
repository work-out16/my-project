// A tiny History-API router (path params, query helpers, links) so the app has no routing dependency.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const RouterContext = createContext(null);
const ParamsContext = createContext({});

const read = () => ({ pathname: window.location.pathname, search: window.location.search });

export function Router({ children }) {
  const [location, setLocation] = useState(read);

  useEffect(() => {
    const onPop = () => setLocation(read());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to, { replace = false } = {}) => {
    const url = new URL(to, window.location.origin);
    const target = url.pathname + url.search + url.hash;
    window.history[replace ? 'replaceState' : 'pushState']({}, '', target);
    setLocation({ pathname: url.pathname, search: url.search });
  }, []);

  const value = useMemo(() => ({ location, navigate }), [location, navigate]);
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export const useRouter = () => useContext(RouterContext);
export const useNavigate = () => useContext(RouterContext).navigate;
export const useLocation = () => useContext(RouterContext).location;
export const useParams = () => useContext(ParamsContext);

export function scrollHomeToTop() {
  if (window.location.pathname === '/') window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function useSearchParams() {
  const { location, navigate } = useRouter();
  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const setParams = useCallback(
    (updates, { replace = true } = {}) => {
      const next = new URLSearchParams(window.location.search);
      Object.entries(updates).forEach(([key, value]) => {
        if (value === undefined || value === null || value === '' || value === false) next.delete(key);
        else next.set(key, String(value));
      });
      const search = next.toString();
      navigate(window.location.pathname + (search ? `?${search}` : ''), { replace });
    },
    [navigate],
  );
  return [params, setParams];
}

export function matchPath(pattern, pathname) {
  const patternParts = pattern.split('/').filter(Boolean);
  const pathParts = pathname.split('/').filter(Boolean);
  const params = {};
  for (let i = 0; i < patternParts.length; i += 1) {
    const part = patternParts[i];
    if (part === '*') return params;
    if (i >= pathParts.length) return null;
    if (part.startsWith(':')) params[part.slice(1)] = decodeURIComponent(pathParts[i]);
    else if (part !== pathParts[i]) return null;
  }
  return patternParts.length === pathParts.length ? params : null;
}

export function Routes({ routes, fallback }) {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  for (const route of routes) {
    const params = matchPath(route.path, pathname);
    if (params) return <ParamsContext.Provider value={params}>{route.element}</ParamsContext.Provider>;
  }
  return fallback;
}

export function Link({ to, replace, onClick, children, ...rest }) {
  const navigate = useNavigate();
  const handleClick = (event) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (rest.target && rest.target !== '_self') return;
    event.preventDefault();
    navigate(to, { replace });
  };
  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}

export function NavLink({ to, end = false, className = '', children, ...rest }) {
  const { pathname } = useLocation();
  const active = pathname === to || (!end && to !== '/' && pathname.startsWith(`${to}/`));
  return (
    <Link to={to} className={`${className}${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined} {...rest}>
      {children}
    </Link>
  );
}

export function Navigate({ to, replace = true }) {
  const navigate = useNavigate();
  useEffect(() => {
    navigate(to, { replace });
  }, [to, replace, navigate]);
  return null;
}
