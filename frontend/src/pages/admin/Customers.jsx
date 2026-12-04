import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icons';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, PageLoader, Pagination } from '../../components/ui';
import { useAuth } from '../../context/Auth';
import { useToast } from '../../context/Toast';
import { api } from '../../lib/api';
import { formatDate, money } from '../../lib/format';
import { useAsync, useDebounced, useTitle } from '../../lib/hooks';
import AdminLayout from './AdminLayout';

export default function Customers() {
  useTitle('Customers · Admin');
  const toast = useToast();
  const { user: me } = useAuth();
  const [filters, setFilters] = useState({ q: '', role: '' });
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState(null); // { user, changes, title, message }
  const q = useDebounced(filters.q);
  const { data, loading, error, reload } = useAsync((signal) => api.get('/admin/users', { q, role: filters.role, page, per_page: 12 }, { signal }), [q, filters.role, page]);
  useEffect(() => setPage(1), [q, filters.role]);

  const apply = async () => {
    try { await api.put(`/admin/users/${pending.user.id}`, pending.changes); toast.success('User updated'); reload(); }
    catch (e) { toast.error(e.message); }
    setPending(null);
  };

  return (
    <AdminLayout title="Customers">
      <div className="toolbar">
        <div className="search-inline"><Icon name="search" size={16} /><input type="search" placeholder="Search name or email…" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} aria-label="Search customers" /></div>
        <select value={filters.role} onChange={(e) => setFilters({ ...filters, role: e.target.value })} aria-label="Filter by role">
          <option value="">All users</option><option value="customer">Customers</option><option value="admin">Administrators</option>
        </select>
      </div>
      {loading && !data ? <PageLoader /> : error ? <ErrorState error={error} onRetry={reload} /> : data.items.length === 0 ? <EmptyState icon="users" title="No users found" /> : (
        <div className="panel flush">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>User</th><th>Role</th><th className="num">Orders</th><th className="num">Spent</th><th>Joined</th><th>Status</th><th className="actions">Actions</th></tr></thead>
              <tbody>
                {data.items.map((u) => {
                  const self = u.id === me.id;
                  return (
                    <tr key={u.id}>
                      <td><div className="cell-product"><span className="avatar">{u.name.charAt(0).toUpperCase()}</span><div><strong>{u.name}{self && <small className="muted"> (you)</small>}</strong><small className="muted block">{u.email}</small></div></div></td>
                      <td><Badge tone={u.role === 'admin' ? 'brand' : 'neutral'}>{u.role === 'admin' ? 'Admin' : 'Customer'}</Badge></td>
                      <td className="num">{u.orders_count}</td><td className="num">{money(u.total_spent)}</td><td>{formatDate(u.created_at)}</td>
                      <td><Badge tone={u.is_active ? 'success' : 'danger'}>{u.is_active ? 'Active' : 'Disabled'}</Badge></td>
                      <td className="actions">
                        <Button size="sm" variant="ghost" disabled={self} onClick={() => setPending({ user: u, changes: { is_active: !u.is_active }, title: u.is_active ? 'Disable account?' : 'Enable account?', message: u.is_active ? `${u.name} will no longer be able to sign in.` : `${u.name} will be able to sign in again.` })}>{u.is_active ? 'Disable' : 'Enable'}</Button>
                        <Button size="sm" variant="ghost" disabled={self} onClick={() => setPending({ user: u, changes: { role: u.role === 'admin' ? 'customer' : 'admin' }, title: u.role === 'admin' ? 'Remove admin access?' : 'Make administrator?', message: u.role === 'admin' ? `${u.name} will lose access to the admin area.` : `${u.name} will get full access to manage products, orders and customers.` })}>{u.role === 'admin' ? 'Make customer' : 'Make admin'}</Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-foot"><small className="muted">{data.total} users</small><Pagination page={data.page} pages={data.pages} onChange={setPage} /></div>
        </div>
      )}
      {pending && <ConfirmDialog title={pending.title} message={pending.message} confirmLabel="Confirm" onConfirm={apply} onCancel={() => setPending(null)} />}
    </AdminLayout>
  );
}
