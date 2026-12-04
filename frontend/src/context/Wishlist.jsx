import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { useNavigate } from '../lib/router';
import { useAuth } from './Auth';
import { useToast } from './Toast';

const WishlistContext = createContext(null);
export const useWishlist = () => useContext(WishlistContext);

export function WishlistProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [ids, setIds] = useState([]);

  useEffect(() => {
    if (!user) {
      setIds([]);
      return;
    }
    api.get('/wishlist').then((d) => setIds(d.ids)).catch(() => {});
  }, [user]);

  const toggle = useCallback(
    async (product) => {
      if (!user) {
        toast.info('Sign in to save products to your wishlist');
        navigate(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      const has = ids.includes(product.id);
      setIds((list) => (has ? list.filter((i) => i !== product.id) : [...list, product.id]));
      try {
        if (has) await api.delete(`/wishlist/${product.id}`);
        else await api.post(`/wishlist/${product.id}`);
        toast.success(has ? 'Removed from wishlist' : 'Saved to wishlist');
      } catch (error) {
        setIds((list) => (has ? [...list, product.id] : list.filter((i) => i !== product.id)));
        toast.error(error.message);
      }
    },
    [user, ids, toast, navigate],
  );

  const value = useMemo(() => ({ ids, count: ids.length, has: (id) => ids.includes(id), toggle }), [ids, toggle]);
  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}
