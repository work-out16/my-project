import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { setCurrency } from '../lib/format';

const ConfigContext = createContext(null);
export const useConfig = () => useContext(ConfigContext);

const FALLBACK = {
  store: { name: 'EtechStar IT Solutions P.LC', email: '', phone: '', address: '' },
  currency: 'ETB', shipping_fee: 0, free_shipping_threshold: 0, max_line_quantity: 20,
  low_stock_threshold: 5, demo_mode: false, payment_methods: [],
};

export function ConfigProvider({ children }) {
  const [config, setConfig] = useState(FALLBACK);
  const [categories, setCategories] = useState([]);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);

  const refreshCategories = useCallback(
    () => api.get('/categories').then((d) => setCategories(d.categories)).catch(() => {}),
    [],
  );

  useEffect(() => {
    Promise.all([api.get('/config'), api.get('/categories')])
      .then(([cfg, cats]) => {
        setCurrency(cfg.currency);
        setConfig(cfg);
        setCategories(cats.categories);
      })
      .catch(() => setOffline(true))
      .finally(() => setReady(true));
  }, []);

  const value = useMemo(() => ({ config, categories, ready, offline, refreshCategories }), [config, categories, ready, offline, refreshCategories]);
  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
}
