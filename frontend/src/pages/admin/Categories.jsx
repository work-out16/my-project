import { useState } from 'react';
import { Icon } from '../../components/Icons';
import { Button, ConfirmDialog, EmptyState, Field, Modal } from '../../components/ui';
import { useConfig } from '../../context/Config';
import { useToast } from '../../context/Toast';
import { api } from '../../lib/api';
import { useTitle } from '../../lib/hooks';
import AdminLayout from './AdminLayout';

function CategoryForm({ category, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: category?.name || '', description: category?.description || '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErrors({});
    try {
      if (category) await api.put(`/admin/categories/${category.id}`, form); else await api.post('/admin/categories', form);
      toast.success(category ? 'Category updated' : 'Category created');
      onSaved();
    } catch (error) { setErrors(error.details || {}); toast.error(error.message); setBusy(false); }
  };
  return (
    <Modal title={category ? 'Edit category' : 'Add category'} size="sm" onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button type="submit" form="category-form" loading={busy}>Save</Button></>}>
      <form id="category-form" onSubmit={submit} noValidate>
        <Field label="Name" error={errors.name} required><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} /></Field>
        <Field label="Description" error={errors.description}><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={255} /></Field>
      </form>
    </Modal>
  );
}

export default function Categories() {
  useTitle('Categories · Admin');
  const toast = useToast();
  const { categories, refreshCategories } = useConfig();
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const remove = async () => {
    try { await api.delete(`/admin/categories/${deleting.id}`); toast.success('Category deleted'); refreshCategories(); }
    catch (e) { toast.error(e.message); }
    setDeleting(null);
  };

  return (
    <AdminLayout title="Categories" actions={<Button size="sm" icon="plus" onClick={() => setEditing('new')}>Add category</Button>}>
      {categories.length === 0 ? <EmptyState icon="tag" title="No categories yet" text="Create a category before adding products." action={<Button icon="plus" onClick={() => setEditing('new')}>Add category</Button>} /> : (
        <div className="panel flush">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th><th>Description</th><th>Link</th><th className="num">Products</th><th className="actions">Actions</th></tr></thead>
              <tbody>
                {categories.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.name}</strong></td><td className="muted">{c.description || '-'}</td><td><code>/shop?category={c.slug}</code></td><td className="num">{c.product_count}</td>
                    <td className="actions">
                      <button type="button" className="icon-btn" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}><Icon name="edit" size={18} /></button>
                      <button type="button" className="icon-btn danger" aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)}><Icon name="trash" size={18} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {editing && <CategoryForm category={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refreshCategories(); }} />}
      {deleting && <ConfirmDialog title="Delete category?" danger confirmLabel="Delete" message={`Delete “${deleting.name}”? Categories that still contain products can't be deleted.`} onConfirm={remove} onCancel={() => setDeleting(null)} />}
    </AdminLayout>
  );
}
