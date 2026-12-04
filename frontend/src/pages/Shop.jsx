import { useEffect, useState } from 'react';
import { Icon } from '../components/Icons';
import { ProductCard, ProductGridSkeleton } from '../components/ProductCard';
import { Button, EmptyState, ErrorState, Pagination } from '../components/ui';
import { useConfig } from '../context/Config';
import { api } from '../lib/api';
import { money } from '../lib/format';
import { useAsync, useTitle } from '../lib/hooks';
import { Link, useSearchParams } from '../lib/router';

const SORTS = [
  ['newest', 'Newest'], ['popular', 'Most reviewed'], ['rating', 'Top rated'],
  ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['name', 'Name A-Z'],
];

export default function Shop() {
  const { categories, config } = useConfig();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const category = params.get('category') || '';
  const sort = params.get('sort') || 'newest';
  const page = Number(params.get('page')) || 1;
  const minPrice = params.get('min_price') || '';
  const maxPrice = params.get('max_price') || '';
  const inStock = params.get('in_stock') === '1';
  const onSale = params.get('on_sale') === '1';
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [price, setPrice] = useState({ min: minPrice, max: maxPrice });

  useEffect(() => setPrice({ min: minPrice, max: maxPrice }), [minPrice, maxPrice]);

  const activeCategory = categories.find((c) => c.slug === category);
  useTitle(q ? `Search: ${q}` : activeCategory ? activeCategory.name : 'All products');

  const { data, loading, error, reload } = useAsync(
    (signal) => api.get('/products', { q, category, sort, page, per_page: 12, min_price: minPrice, max_price: maxPrice, in_stock: inStock ? 1 : '', on_sale: onSale ? 1 : '' }, { signal }),
    [q, category, sort, page, minPrice, maxPrice, inStock, onSale],
  );

  const update = (changes) => setParams({ page: '', ...changes }, { replace: false });
  const applyPrice = (e) => { e.preventDefault(); update({ min_price: price.min, max_price: price.max }); };
  const hasFilters = q || category || minPrice || maxPrice || inStock || onSale;
  const clearAll = () => setParams({ q: '', category: '', min_price: '', max_price: '', in_stock: '', on_sale: '', sort: '', page: '' }, { replace: false });

  const filters = (
    <div className="filters">
      <div className="filter-group">
        <h3>Categories</h3>
        <ul className="filter-list">
          <li><button type="button" className={!category ? 'active' : ''} onClick={() => update({ category: '' })}>All products</button></li>
          {categories.map((c) => (
            <li key={c.id}>
              <button type="button" className={category === c.slug ? 'active' : ''} onClick={() => update({ category: c.slug })}>
                <span>{c.name}</span><small>{c.product_count}</small>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <form className="filter-group" onSubmit={applyPrice}>
        <h3>Price ({config.currency})</h3>
        <div className="price-range">
          <input type="number" min="0" inputMode="numeric" placeholder="Min" aria-label="Minimum price" value={price.min} onChange={(e) => setPrice({ ...price, min: e.target.value })} />
          <span>-</span>
          <input type="number" min="0" inputMode="numeric" placeholder="Max" aria-label="Maximum price" value={price.max} onChange={(e) => setPrice({ ...price, max: e.target.value })} />
        </div>
        <Button type="submit" size="sm" variant="secondary" block>Apply</Button>
      </form>
      <div className="filter-group">
        <h3>Availability</h3>
        <label className="check"><input type="checkbox" checked={inStock} onChange={(e) => update({ in_stock: e.target.checked ? 1 : '' })} /> In stock only</label>
        <label className="check"><input type="checkbox" checked={onSale} onChange={(e) => update({ on_sale: e.target.checked ? 1 : '' })} /> On sale</label>
      </div>
      {hasFilters && <Button variant="ghost" size="sm" onClick={clearAll} icon="close">Clear all filters</Button>}
    </div>
  );

  return (
    <div className="container page">
      <nav className="breadcrumb" aria-label="Breadcrumb"><Link to="/">Home</Link><Icon name="right" size={14} /><span>{activeCategory ? activeCategory.name : 'All products'}</span></nav>
      <div className="shop-layout">
        <aside className={`shop-filters${filtersOpen ? ' open' : ''}`}>{filters}</aside>
        <div className="shop-results">
          <div className="shop-toolbar">
            <div>
              <h1>{q ? `Results for “${q}”` : activeCategory ? activeCategory.name : 'All products'}</h1>
              <p className="muted">{loading ? 'Loading…' : `${data?.total ?? 0} products`}</p>
            </div>
            <div className="toolbar-controls">
              <Button variant="secondary" size="sm" icon="filter" className="filter-toggle" onClick={() => setFiltersOpen((o) => !o)} aria-expanded={filtersOpen}>Filters</Button>
              <label className="sort">
                <span className="sr-only">Sort by</span>
                <select value={sort} onChange={(e) => update({ sort: e.target.value === 'newest' ? '' : e.target.value })} aria-label="Sort products">
                  {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>
          </div>

          {hasFilters && (
            <div className="chips">
              {q && <button type="button" className="chip" onClick={() => update({ q: '' })}>“{q}” <Icon name="close" size={12} /></button>}
              {activeCategory && <button type="button" className="chip" onClick={() => update({ category: '' })}>{activeCategory.name} <Icon name="close" size={12} /></button>}
              {(minPrice || maxPrice) && <button type="button" className="chip" onClick={() => update({ min_price: '', max_price: '' })}>{minPrice ? money(minPrice) : 'Any'} - {maxPrice ? money(maxPrice) : 'Any'} <Icon name="close" size={12} /></button>}
              {inStock && <button type="button" className="chip" onClick={() => update({ in_stock: '' })}>In stock <Icon name="close" size={12} /></button>}
              {onSale && <button type="button" className="chip" onClick={() => update({ on_sale: '' })}>On sale <Icon name="close" size={12} /></button>}
            </div>
          )}

          {loading && !data ? <ProductGridSkeleton count={6} /> : error ? <ErrorState error={error} onRetry={reload} /> : data.items.length === 0 ? (
            <EmptyState icon="search" title="No products found" text="Try a different search or remove some filters." action={hasFilters && <Button variant="secondary" onClick={clearAll}>Clear filters</Button>} />
          ) : (
            <>
              <div className={`product-grid${loading ? ' is-loading' : ''}`}>{data.items.map((p) => <ProductCard key={p.id} product={p} />)}</div>
              <Pagination page={data.page} pages={data.pages} onChange={(n) => { setParams({ page: n > 1 ? n : '' }, { replace: false }); window.scrollTo({ top: 0 }); }} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
