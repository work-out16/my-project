import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, onUnauthorized, tokenStore } from '../lib/api';
import { useToast } from './Toast';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const toast = useToast();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));

  useEffect(() => {
    if (!tokenStore.get()) return;
    api
      .get('/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false));
  }, []);

  useEffect(
    () =>
      onUnauthorized(() => {
        setUser(null);
        toast.info('Your session has ended. Please sign in again.');
      }),
    [toast],
  );

  const authenticate = useCallback(async (path, body) => {
    const data = await api.post(path, body);
    tokenStore.set(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      isAdmin: user?.role === 'admin',
      login: (email, password) => authenticate('/auth/login', { email, password }),
      register: (payload) => authenticate('/auth/register', payload),
      logout() {
        tokenStore.clear();
        setUser(null);
      },
      async updateProfile(payload) {
        const data = await api.put('/auth/me', payload);
        setUser(data.user);
        return data.user;
      },
      async updateAvatar(file) {
        const data = await api.upload('/auth/avatar', file);
        setUser(data.user);
        return data.user;
      },
      async removeAvatar() {
        const data = await api.delete('/auth/avatar');
        setUser(data.user);
        return data.user;
      },
    }),
    [user, loading, authenticate],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
