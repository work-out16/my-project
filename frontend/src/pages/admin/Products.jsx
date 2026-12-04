import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icons';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageLoader, Pagination, ProductImage } from '../../components/ui';
import { useConfig } from '../../context/Config';
import { useToast } from '../../context/Toast';
import { api } from '../../lib/api';
import { money } from '../../lib/format';
import { useAsync, useDebounced, useTitle } from '../../lib/hooks';
import AdminLayout from './AdminLayout';

const EMPTY = { name: '', description: '', price: '', compare_at_price: '', category_id: '', stock: '', image: '', is_active: true, is_featured: false };

function ProductForm({ product, categories, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(product ? {
    ...EMPTY, ...product, compare_at_price: product.compare_at_price ?? '', image: product.image || '', category_id: String(product.category_id),
  } : { ...EMPTY, category_id: categories[0] ? String(categories[0].id) : '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  const set = (key) => (e) => { setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }); setErrors({ ...errors, [key]: undefined }); };

  const imageUrls = [...new Set([form.image, ...(form.images || [])].map((url) => url?.trim()).filter(Boolean))];
  const upload = async (files) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const uploaded = await Promise.all(Array.from(files).map((file) => api.upload('/admin/uploads', file)));
      const urls = uploaded.map((result) => result.url);
      setForm((f) => ({ ...f, image: f.image || urls[0], images: [...new Set([...(f.images || []), ...urls])] }));
      setErrors((er) => ({ ...er, image: undefined, images: undefined }));
    } catch (error) { setErrors((er) => ({ ...er, image: error.message })); }
    setUploading(false);
  };

  const setCover = (image) => setForm((f) => ({ ...f, image }));
  const removePhoto = (image) => setForm((f) => {
    const images = (f.images || []).filter((url) => url !== image);
    return { ...f, images, image: f.image === image ? (images[0] || '') : f.image };
  });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErrors({});
    const images = [...new Set([form.image, ...(form.images || [])].map((url) => url?.trim()).filter(Boolean))];
    const body = { ...form, images, price: form.price, compare_at_price: form.compare_at_price === '' ? null : form.compare_at_price, category_id: Number(form.category_id), stock: form.stock };
    try {
      if (product) await api.put(`/admin/products/${product.id}`, body); else await api.post('/admin/products', body);
      toast.success(product ? 'Product updated' : 'Product created');
      onSaved();
    } catch (error) { setErrors(error.details || {}); toast.error(error.message); setBusy(false); }
  };

  return (
    <Modal title={product ? 'Edit product' : 'Add product'} size="lg" onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button type="submit" form="product-form" loading={busy}>{product ? 'Save changes' : 'Create product'}</Button></>}>
      <form id="product-form" onSubmit={submit} noValidate className="product-form">
        <div className="form-grid">
          <div className="span-2"><Field label="Name" error={errors.name} required><input value={form.name} onChange={set('name')} maxLength={200} /></Field></div>
          <Field label="Category" error={errors.category_id} required>
            <select value={form.category_id} onChange={set('category_id')}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </Field>
          <Field label="Stock" error={errors.stock} required><input type="number" min="0" step="1" value={form.stock} onChange={set('stock')} /></Field>
          <Field label="Price" error={errors.price} required><input type="number" min="0" step="0.01" value={form.price} onChange={set('price')} /></Field>
          <Field label="Compare-at price" error={errors.compare_at_price} hint="Optional. Shows a discount when higher than the price."><input type="number" min="0" step="0.01" value={form.compare_at_price} onChange={set('compare_at_price')} /></Field>
          <div className="span-2"><Field label="Description" error={errors.description} required><textarea rows={4} value={form.description} onChange={set('description')} maxLength={5000} /></Field></div>
          <div className="span-2">
            <Field label="Cover photo" error={errors.image} hint="Choose the main product photo shown on cards, or paste a photo link.">
              <input value={form.image} onChange={set('image')} placeholder="https://… or /uploads/…" />
            </Field>
            <div className="image-tools">
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
              <Button type="button" variant="secondary" size="sm" icon="upload" loading={uploading} onClick={() => fileRef.current.click()}>Add gallery photos</Button>
            </div>
            {errors.images && <span className="error-text">{errors.images}</span>}
            {imageUrls.length > 0 && <div className="admin-photo-gallery" aria-label="Product photos">
              {imageUrls.map((url, index) => (
                <div className="admin-photo-item" key={`${url}-${index}`}>
                  <img src={url} alt={`${form.name || 'Product'} photo ${index + 1}`} />
                  <div><small>{url === form.image ? 'Cover photo' : `Photo ${index + 1}`}</small>
                    {url !== form.image && <button type="button" className="link-btn" onClick={() => setCover(url)}>Set cover</button>}
                    <button type="button" className="link-btn danger" onClick={() => removePhoto(url)}>Remove</button>
                  </div>
                </div>
              ))}
            </div>}
          </div>
          <label className="check"><input type="checkbox" checked={form.is_active} onChange={set('is_active')} /> Visible in the store</label>
          <label className="check"><input type="checkbox" checked={form.is_featured} onChange={set('is_featured')} /> Featured product</label>
        </div>
      </form>
    </Modal>
  );
}

export default function Products() {
  useTitle('Products · Admin');
  const toast = useToast();
  const { categories, refreshCategories } = useConfig();
  const [filters, setFilters] = useState({ q: '', category: '', state: '' });
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null); // null | 'new' | product
  const [deleting, setDeleting] = useState(null);
  const q = useDebounced(filters.q);
  const { data, loading, error, reload } = useAsync(() => api.get('/admin/products', { q, category: filters.category, state: filters.state, page, per_page: 10 }), [q, filters.category, filters.state, page]);
  useEffect(() => setPage(1), [q, filters.category, filters.state]);

  const toggle = async (product, key) => {
    try { await api.put(`/admin/products/${product.id}`, { [key]: !product[key] }); reload(); refreshCategories(); }
    catch (e) { toast.error(e.message); }
  };
  const remove = async () => {
    try { const res = await api.delete(`/admin/products/${deleting.id}`); toast.success(res.message); reload(); refreshCategories(); }
    catch (e) { toast.error(e.message); }
    setDeleting(null);
  };

  return (
    <AdminLayout title="Products" actions={<Button size="sm" icon="plus" onClick={() => setEditing('new')}>Add product</Button>}>
      <div className="toolbar">
        <div className="search-inline"><Icon name="search" size={16} /><input type="search" placeholder="Search products…" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} aria-label="Search products" /></div>
        <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} aria-label="Filter by category">
          <option value="">All categories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={filters.state} onChange={(e) => setFilters({ ...filters, state: e.target.value })} aria-label="Filter by state">
          <option value="">Any status</option><option value="active">Visible</option><option value="hidden">Hidden</option><option value="low">Low stock</option><option value="out">Out of stock</option>
        </select>
      </div>

      {loading && !data ? <PageLoader /> : error ? <ErrorState error={error} onRetry={reload} /> : data.items.length === 0 ? (
        <EmptyState icon="package" title="No products found" text="Adjust the filters or add a new product." action={<Button onClick={() => setEditing('new')} icon="plus">Add product</Button>} />
      ) : (
        <div className="panel flush">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Product</th><th>Category</th><th className="num">Price</th><th className="num">Stock</th><th>Status</th><th className="actions">Actions</th></tr></thead>
              <tbody>
                {data.items.map((p) => (
                  <tr key={p.id}>
                    <td><div className="cell-product"><span className="thumb"><ProductImage product={p} /></span><div><strong>{p.name}</strong>{p.is_featured && <Badge tone="accent">Featured</Badge>}</div></div></td>
                    <td>{p.category}</td>
                    <td className="num">{money(p.price)}{p.compare_at_price && <small className="muted strike"> {money(p.compare_at_price)}</small>}</td>
                    <td className="num">{p.stock === 0 ? <Badge tone="danger">Out</Badge> : p.stock <= 5 ? <Badge tone="warn">{p.stock} low</Badge> : p.stock}</td>
                    <td><Badge tone={p.is_active ? 'success' : 'neutral'}>{p.is_active ? 'Visible' : 'Hidden'}</Badge></td>
                    <td className="actions">
                      <button type="button" className="icon-btn" title={p.is_active ? 'Hide from store' : 'Show in store'} aria-label={p.is_active ? `Hide ${p.name}` : `Show ${p.name}`} onClick={() => toggle(p, 'is_active')}><Icon name={p.is_active ? 'eyeOff' : 'eye'} size={18} /></button>
                      <button type="button" className="icon-btn" title="Edit" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}><Icon name="edit" size={18} /></button>
                      <button type="button" className="icon-btn danger" title="Delete" aria-label={`Delete ${p.name}`} onClick={() => setDeleting(p)}><Icon name="trash" size={18} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-foot"><small className="muted">{data.total} products</small><Pagination page={data.page} pages={data.pages} onChange={setPage} /></div>
        </div>
      )}

      {editing && <ProductForm product={editing === 'new' ? null : editing} categories={categories} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); refreshCategories(); }} />}
      {deleting && <ConfirmDialog title="Delete product?" danger confirmLabel="Delete" onConfirm={remove} onCancel={() => setDeleting(null)}
        message={`“${deleting.name}” will be removed. If it appears in past orders it is hidden instead, so order history stays intact.`} />}
    </AdminLayout>
  );
}
