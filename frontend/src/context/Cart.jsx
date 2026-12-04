import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useConfig } from './Config';
import { useToast } from './Toast';
import { api } from '../lib/api';

const CartContext = createContext(null);
export const useCart = () => useContext(CartContext);
const KEY = 'es_cart_v1';

const load = () => {
  try {
    const items = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(items) ? items.filter((i) => i && i.id && i.quantity > 0) : [];
  } catch {
    return [];
  }
};

export function CartProvider({ children }) {
  const { config } = useConfig();
  const toast = useToast();
  const [items, setItems] = useState(load);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState(null);
  const [quoteRetry, setQuoteRetry] = useState(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const signature = items.map((item) => `${item.id}:${item.quantity}`).join(',');

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(items));
  }, [items]);

  useEffect(() => {
    if (!items.length) {
      setQuote(null);
      setQuoteError(null);
      return undefined;
    }
    let active = true;
    setQuoteError(null);
    api.post('/cart/validate', {
      items: itemsRef.current.map((item) => ({ product_id: item.id, quantity: item.quantity })),
    }).then((data) => {
      if (!active) return;
      setQuote({ signature, data });
      setQuoteError(null);
      setItems((list) => list.flatMap((item) => {
        const fresh = data.items.find((candidate) => candidate.product_id === item.id);
        if (!fresh || fresh.name === undefined) return [];
        if (fresh.stock < 1) return [{ ...item, price: fresh.price, stock: 0, image: fresh.image }];
        return [{
          ...item,
          name: fresh.name,
          price: fresh.price,
          image: fresh.image,
          stock: fresh.stock,
          quantity: Math.min(item.quantity, fresh.stock),
        }];
      }));
    }).catch((error) => {
      if (active) {
        setQuoteError(error);
        toast.error(`Could not refresh your cart prices: ${error.message}`);
      }
    });
    return () => { active = false; };
  }, [signature, quoteRetry, toast]);

  const maxFor = useCallback((stock) => Math.max(0, Math.min(stock, config.max_line_quantity || 20)), [config.max_line_quantity]);

  const add = useCallback(
    (product, quantity = 1, { openDrawer = true, showToast = true } = {}) => {
      if (product.stock < 1) {
        if (showToast) toast.error(`${product.name} is out of stock`);
        return false;
      }
      const limit = maxFor(product.stock);
      const list = itemsRef.current;
      const existing = list.find((i) => i.id === product.id);
      if (existing && existing.quantity >= limit) {
        if (showToast) toast.info(`You already have the maximum available of ${product.name}`);
        return false;
      }
      const snapshot = { id: product.id, name: product.name, price: product.price, image: product.image, stock: product.stock, category: product.category };
      const next = existing
        ? list.map((i) => (i.id === product.id ? { ...i, ...snapshot, quantity: Math.min(limit, i.quantity + quantity) } : i))
        : [...list, { ...snapshot, quantity: Math.min(limit, quantity) }];
      itemsRef.current = next;
      setItems(next);
      if (showToast) toast.success(`${product.name} added to cart`);
      if (openDrawer) setDrawerOpen(true);
      return true;
    },
    [maxFor, toast],
  );

  const setQuantity = useCallback(
    (id, quantity) =>
      setItems((list) =>
        list.flatMap((i) => {
          if (i.id !== id) return [i];
          const next = Math.min(quantity, maxFor(i.stock));
          return next < 1 ? [] : [{ ...i, quantity: next }];
        }),
      ),
    [maxFor],
  );

  const remove = useCallback((id) => setItems((list) => list.filter((i) => i.id !== id)), []);
  const clear = useCallback(() => setItems([]), []);

  const value = useMemo(() => {
    const buyable = items.filter((i) => i.stock > 0);
    const localSubtotal = buyable.reduce((sum, i) => sum + i.price * i.quantity, 0);
    const currentQuote = quote?.signature === signature ? quote.data : null;
    const subtotal = currentQuote?.subtotal ?? localSubtotal;
    const bundleDiscount = currentQuote?.bundle_discount ?? 0;
    const discountedSubtotal = Math.max(0, subtotal - bundleDiscount);
    const threshold = config.free_shipping_threshold;
    const shipping = currentQuote?.shipping_fee ?? (discountedSubtotal === 0 ? 0 : threshold && discountedSubtotal >= threshold ? 0 : config.shipping_fee);
    return {
      items, count: buyable.reduce((n, i) => n + i.quantity, 0), subtotal, bundleDiscount,
      bundles: currentQuote?.bundles || [], shipping, total: currentQuote?.total ?? discountedSubtotal + shipping,
      quoteLoading: items.length > 0 && !currentQuote,
      quoteError, retryQuote: () => setQuoteRetry((retry) => retry + 1),
      freeShippingRemaining: currentQuote?.free_shipping_remaining ?? (shipping > 0 && threshold ? Math.max(0, threshold - discountedSubtotal) : 0),
      add, setQuantity, remove, clear, drawerOpen,
      openDrawer: () => setDrawerOpen(true), closeDrawer: () => setDrawerOpen(false),
    };
  }, [items, signature, quote, quoteError, config, add, setQuantity, remove, clear, drawerOpen]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
