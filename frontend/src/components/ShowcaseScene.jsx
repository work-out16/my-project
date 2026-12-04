import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icons';
import { Button } from './ui';
import { money } from '../lib/format';
import { Link, useNavigate } from '../lib/router';

const WORDS = ['dream setup', 'study corner', 'game room', 'workspace', 'everyday'];

/** Emotional 3D showcase strip: drifting product bubbles + tilting stage + orbiting rings. */
export default function ShowcaseScene({ products = [], freeShipping = null }) {
  const navigate = useNavigate();
  const wrapRef = useRef(null);
  const [wordIndex, setWordIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (reduced) return undefined;
    const timer = window.setInterval(() => setWordIndex((i) => (i + 1) % WORDS.length), 2400);
    return () => window.clearInterval(timer);
  }, [reduced]);

  // Pointer-tilt: the whole stage leans toward the cursor for a tactile 3D feel.
  useEffect(() => {
    if (reduced || !wrapRef.current) return undefined;
    const el = wrapRef.current;
    const move = (e) => {
      const rect = el.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width - 0.5;
      const y = (e.clientY - rect.top) / rect.height - 0.5;
      el.style.setProperty('--tilt-x', `${(-y * 5).toFixed(2)}deg`);
      el.style.setProperty('--tilt-y', `${(x * 7).toFixed(2)}deg`);
    };
    const reset = () => {
      el.style.setProperty('--tilt-x', '0deg');
      el.style.setProperty('--tilt-y', '0deg');
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', reset);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', reset); };
  }, [reduced]);

  const slides = products.slice(0, 8);
  const bubbles = slides.map((product, i) => ({
    product,
    size: 96 + ((i * 37) % 64),
    left: 3 + ((i * 61) % 90),
    top: 6 + ((i * 43) % 60),
    duration: 13 + ((i * 7) % 11),
    delay: -(i * 2.3),
  }));

  return (
    <section className={`scene3d${paused ? ' is-paused' : ''}`} aria-label="Made for moments that matter">
      <div className="scene3d-stage" ref={wrapRef}>
        <div className="scene3d-stars" aria-hidden="true">
          {Array.from({ length: 26 }, (_, i) => (
            <span key={i} className="scene3d-star" style={{
              left: `${(i * 137) % 100}%`, top: `${(i * 53) % 100}%`,
              animationDelay: `${-(i * 0.7)}s`, animationDuration: `${3 + (i % 4)}s`,
            }} />
          ))}
        </div>

        {bubbles.map(({ product, size, left, top, duration, delay }) => (
          <Link key={product.id} to={`/products/${product.id}`} className="scene3d-bubble" tabIndex={-1} aria-hidden="true"
            style={{ width: size, height: size, left: `${left}%`, top: `${top}%`, '--dur': `${duration}s`, '--delay': `${delay}s` }}>
            <img src={product.image} alt="" loading="lazy" onError={(e) => { e.currentTarget.parentElement.style.opacity = '0'; }} />
          </Link>
        ))}

        <div className="scene3d-heart">
          <span className="scene3d-eyebrow">Made for moments that matter</span>
          <h2>
            Build the <span className="scene3d-word"><span key={wordIndex}>{WORDS[wordIndex]}</span></span> you&apos;ll love.
          </h2>
          <p>Every order arrives gift-ready, sealed with care — because the little things are the big things.</p>
          <div className="scene3d-cta">
            <Button size="lg" onClick={() => navigate('/shop')}>Find something you love</Button>
            {freeShipping != null && (
              <span className="scene3d-shipping"><Icon name="truck" size={17} /> Free delivery over {money(freeShipping)}</span>
            )}
          </div>
          {!reduced && (
            <button type="button" className="scene3d-pause" onClick={() => setPaused((v) => !v)} aria-pressed={paused}>
              {paused ? 'Play motion' : 'Calm motion'}
            </button>
          )}
        </div>

        <span className="scene3d-orbit scene3d-orbit-a" aria-hidden="true" />
        <span className="scene3d-orbit scene3d-orbit-b" aria-hidden="true" />
      </div>
    </section>
  );
}
