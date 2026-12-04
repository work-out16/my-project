import { useEffect, useRef, useState } from "react";

// Royalty-free clips (Pexels license). Alternative sources can be dropped in
// without touching the component — just edit this list.
const CLIPS = [
  {
    src: "https://videos.pexels.com/video-files/852421/852421-hd_1920_1080_30fps.mp4",
    alt: "Person shopping online with a credit card",
  },
  {
    src: "https://videos.pexels.com/video-files/3195394/3195394-uhd_2560_1440_25fps.mp4",
    alt: "Unboxing gadgets and tech products",
  },
  {
    src: "https://videos.pexels.com/video-files/4065388/4065388-uhd_2560_1440_30fps.mp4",
    alt: "Exploring technology close-up",
  },
];

const CODE_COLUMNS = [
  `const catalog = await storefront.load();
const featured = catalog.filter((item) => item.active);

function addToCart(product) {
  if (!product.inStock) return showUnavailable();
  return cart.add(product.id, 1);
}

const total = cart.items.reduce(
  (sum, item) => sum + item.price * item.quantity,
  0,
);

checkout.open({ items: cart.items, total });`,
  `export async function discoverProducts(query) {
  const results = await search.index({
    query,
    category: "technology",
    sort: "rating",
  });

  return results.map((product) => ({
    ...product,
    priceLabel: formatCurrency(product.price),
  }));
}

const recommendations = discoverProducts("audio");`,
  `const delivery = {
  estimate: "2-4 days",
  tracking: true,
};

async function placeOrder(cart, address) {
  const quote = await checkout.quote(cart);
  return orders.create({
    items: cart.items,
    total: quote.total,
    address,
  });
}

storefront.ready = true;`,
];

const CROSSFADE_MS = 9000; // each clip plays ~9s before the next fades in

/**
 * Auto-crossfading video gallery that plays behind the whole hero section.
 * Muted + looped (browser autoplay policy safe), preloads lazily, pauses when
 * the tab is hidden, honors prefers-reduced-motion with a static code backdrop,
 * and falls back to that backdrop if video can't load.
 */
export default function HeroVideoBackdrop() {
  const [active, setActive] = useState(0);
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  const refs = useRef([]);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!query) return undefined;
    const update = () => setReduced(query.matches || Boolean(navigator.connection?.saveData));
    query.addEventListener?.('change', update);
    update();
    return () => query.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    const target = refs.current[0]?.parentElement?.parentElement;
    if (!target || !('IntersectionObserver' in window)) return undefined;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (reduced || failed || paused || !inView) return undefined;
    const timer = window.setInterval(
      () => setActive((i) => (i + 1) % CLIPS.length),
      CROSSFADE_MS,
    );
    return () => window.clearInterval(timer);
  }, [reduced, failed, paused, inView]);

  // Respect data plans & battery: pause everything when the tab is hidden.
  useEffect(() => {
    if (reduced || failed || paused || !inView) return undefined;
    const onVisibility = () => {
      refs.current.forEach((video, index) => {
        if (!video) return;
        if (document.hidden) video.pause();
        else if (index === active) video.play().catch(() => {});
        else video.pause();
      });
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [reduced, failed, paused, inView, active]);

  // Play only the visible clip so decode cost stays at one stream.
  useEffect(() => {
    refs.current.forEach((video, i) => {
      if (!video) return;
      if (i === active && !document.hidden && !paused && inView) video.play().catch(() => {});
      else video.pause();
    });
  }, [active, failed, paused, inView]);

  const onError = () => setFailed(true);

  const showVideo = !reduced && !failed;

  return (
    <>
    <div className="hero-video-backdrop" aria-hidden="true">
      {showVideo && CLIPS.map((clip, i) => (
        <video
          key={clip.src}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className={`hero-video${i === active ? " is-active" : ""}`}
          src={i === active && inView && !paused ? clip.src : undefined}
          muted
          loop
          playsInline
          preload={i === active && inView && !paused ? "metadata" : "none"}
          onError={onError}
        />
      ))}
      <span className="hero-video-vignette" />
      <div className="hero-code-texture">
        {CODE_COLUMNS.map((column, index) => <pre key={index}>{column}</pre>)}
      </div>
    </div>
    {showVideo && <button type="button" className="hero-video-toggle" aria-label={paused ? 'Play background video' : 'Pause background video'} aria-pressed={paused} onClick={() => setPaused((value) => !value)}>
      {paused ? 'Play motion' : 'Pause motion'}
    </button>}
    </>
  );
}
