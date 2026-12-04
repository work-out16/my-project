import { useEffect, useState } from 'react';
import { Link } from '../lib/router';
import { Icon } from './Icons';
import { Price, ProductImage } from './ui';

const ROTATE_MS = 3000;

/** Accessible, auto-advancing showcase using the catalog's real gallery images. */
export default function HeroProductScene({ products = [], initialProductId, initialPhotoIndex = 0 }) {
  const slides = products.flatMap((product) => {
    const images = [...new Set([product.image, ...(product.images || [])].filter(Boolean))].slice(0, 4);
    return (images.length ? images : ['']).map((image, photoIndex) => ({ product, image, photoIndex, photoCount: images.length }));
  });
  const preferredIndex = slides.findIndex((item) => item.product.id === initialProductId && item.photoIndex === initialPhotoIndex);
  const [activeIndex, setActiveIndex] = useState(0);
  const [initialized, setInitialized] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (slides.length < 2 || paused || hovered || focused || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = window.setInterval(() => setActiveIndex((index) => (index + 1) % slides.length), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [slides.length, paused, hovered, focused]);

  useEffect(() => {
    if (initialized || !slides.length) return;
    setActiveIndex(preferredIndex >= 0 ? preferredIndex : 0);
    setInitialized(true);
  }, [initialized, preferredIndex, slides.length]);

  useEffect(() => {
    if (activeIndex >= slides.length) setActiveIndex(0);
  }, [activeIndex, slides.length]);

  if (!slides.length) return null;

  const slide = slides[activeIndex] || slides[0];
  const step = (direction) => setActiveIndex((index) => (index + direction + slides.length) % slides.length);
  const selectProduct = (productId) => {
    const index = slides.findIndex((item) => item.product.id === productId);
    if (index >= 0) setActiveIndex(index);
  };

  return (
    <div className="hero-showcase" aria-label="Featured product photo gallery"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)} onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}>
      <div className="hero-scene">
        <div className="hero-scene-glow" aria-hidden="true" />
        <div className="hero-scene-halo" aria-hidden="true" />
        <div className="hero-gallery-card" key={`${slide.product.id}-${slide.photoIndex}`}>
          <Link to={`/products/${slide.product.id}`} className="hero-gallery-photo" aria-label={`View ${slide.product.name}`}>
            <ProductImage product={{ ...slide.product, image: slide.image }} eager />
            {slide.product.discount_percent > 0 && <span className="hero-gallery-sale">Save {slide.product.discount_percent}%</span>}
            {slide.photoCount > 1 && <span className="hero-gallery-photo-count">Photo {slide.photoIndex + 1} of {slide.photoCount}</span>}
          </Link>
          <div className="hero-gallery-info">
            <div className="hero-gallery-copy">
              <span>{slide.product.category || 'Featured'}</span>
              <Link to={`/products/${slide.product.id}`} className="hero-gallery-name">{slide.product.name}</Link>
              <Price price={slide.product.price} compare={slide.product.compare_at_price} />
            </div>
            <Link to={`/products/${slide.product.id}`} className="hero-gallery-link" aria-label={`Shop ${slide.product.name}`}>
              <Icon name="right" size={20} />
            </Link>
          </div>
        </div>

        <div className="scene-float scene-float-delivery" aria-hidden="true">
          <span><Icon name="truck" size={19} /></span><div><strong>Fast delivery</strong><small>Across Ethiopia</small></div>
        </div>
        <div className="scene-float scene-float-secure" aria-hidden="true">
          <span><Icon name="shield" size={19} /></span><div><strong>Safe checkout</strong><small>Verified payments</small></div>
        </div>
        <span className="scene-spark scene-spark-one" aria-hidden="true" />
        <span className="scene-spark scene-spark-two" aria-hidden="true" />
      </div>

      <div className="hero-gallery-controls" aria-label="Product gallery controls">
        <div className="hero-gallery-product-dots" aria-label="Choose featured product">
          {[...new Map(slides.map((item) => [item.product.id, item.product])).values()].map((product) => (
            <button key={product.id} type="button" className={product.id === slide.product.id ? 'active' : ''}
              onClick={() => selectProduct(product.id)} aria-label={`Show ${product.name}`} aria-pressed={product.id === slide.product.id} />
          ))}
        </div>
        <span className="hero-gallery-count">{String(activeIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}</span>
        <button type="button" className="hero-gallery-control" onClick={() => step(-1)} aria-label="Previous product photo"><Icon name="left" size={17} /></button>
        <button type="button" className="hero-gallery-control" onClick={() => step(1)} aria-label="Next product photo"><Icon name="right" size={17} /></button>
        <button type="button" className="hero-gallery-pause" onClick={() => setPaused((value) => !value)} aria-pressed={paused}>
          {paused ? 'Play gallery' : 'Pause gallery'}
        </button>
      </div>
      <p className="hero-scene-caption">A closer look at products selected for everyday life</p>
    </div>
  );
}
