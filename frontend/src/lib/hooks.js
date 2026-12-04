import { useCallback, useEffect, useRef, useState } from 'react';

const DEFAULT_DESCRIPTION = 'Shop technology and everyday essentials from EtechStar IT Solutions in Ethiopia, with secure checkout and delivery.';

function upsertMeta(selector, attribute, value) {
  let element = document.head.querySelector(selector);
  if (!element) {
    element = document.createElement('meta');
    const [key, content] = attribute;
    element.setAttribute(key, content);
    document.head.appendChild(element);
  }
  element.setAttribute('content', value);
}

export function useTitle(title, options = {}) {
  const description = (options.description || DEFAULT_DESCRIPTION).replace(/\s+/g, ' ').trim().slice(0, 180);
  const image = options.image || '';
  const type = options.type || 'website';
  const robots = options.robots || 'index,follow';

  useEffect(() => {
    const pageTitle = title ? `${title} | EtechStar Shop` : 'EtechStar Shop | Online Shopping';
    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    document.title = pageTitle;
    upsertMeta('meta[name="description"]', ['name', 'description'], description);
    upsertMeta('meta[name="robots"]', ['name', 'robots'], robots);
    upsertMeta('meta[property="og:title"]', ['property', 'og:title'], pageTitle);
    upsertMeta('meta[property="og:description"]', ['property', 'og:description'], description);
    upsertMeta('meta[property="og:type"]', ['property', 'og:type'], type);
    upsertMeta('meta[property="og:url"]', ['property', 'og:url'], canonicalUrl);
    upsertMeta('meta[name="twitter:card"]', ['name', 'twitter:card'], image ? 'summary_large_image' : 'summary');
    if (image) {
      const absoluteImage = new URL(image, window.location.origin).href;
      upsertMeta('meta[property="og:image"]', ['property', 'og:image'], absoluteImage);
      upsertMeta('meta[name="twitter:image"]', ['name', 'twitter:image'], absoluteImage);
    }

    let canonical = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;
  }, [title, description, image, type, robots]);
}

export function useDebounced(value, delay = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

/** Runs an async loader whenever `deps` change; exposes {data, error, loading, reload, setData}. */
export function useAsync(loader, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    Promise.resolve()
      .then(() => loaderRef.current(controller.signal))
      .then((data) => !cancelled && setState({ data, error: null, loading: false }))
      .catch((error) => {
        if (!cancelled && error?.name !== 'AbortError') setState((s) => ({ ...s, error, loading: false }));
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const setData = useCallback((updater) => setState((s) => ({ ...s, data: typeof updater === 'function' ? updater(s.data) : updater })), []);
  return { ...state, reload, setData };
}

export function useLockBodyScroll(locked) {
  useEffect(() => {
    if (!locked) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [locked]);
}
