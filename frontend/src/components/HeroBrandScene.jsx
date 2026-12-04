import { useEffect, useRef, useState } from "react";

const BRAND = 0x2563eb; // --brand blue
const ACCENT = 0xf59e0b; // warm amber accent
const GLOW = 0x8ab4f8;

/**
 * Animated Three.js brand object for the hero section: a glossy rotating
 * "e" monogram medallion wrapped in an orbiting particle ring.
 * Interactive — reacts to pointer movement and dragging (sensitive/alive feel).
 * Falls back silently to nothing when WebGL is unavailable.
 */
export default function HeroBrandScene() {
  const mountRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const [hint, setHint] = useState(true);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    let dispose = () => {};
    let cancelled = false;

    (async () => {
      let THREE;
      try {
        await new Promise((resolve) => {
          if ("requestIdleCallback" in window) window.requestIdleCallback(resolve, { timeout: 1200 });
          else window.setTimeout(resolve, 180);
        });
        if (cancelled) return;
        THREE = await import("three");
      } catch {
        if (!cancelled) setFailed(true);
        return;
      }
      if (cancelled) return;

      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      } catch {
        setFailed(true);
        return;
      }
      const reduced = window.matchMedia?.(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      const width = mount.clientWidth || 320;
      const height = mount.clientHeight || 320;

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height);
      renderer.domElement.className = "hero-brand-canvas";
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
      camera.position.set(0, 0.4, 6.2);

      // ---------------------------------------------------- brand monogram
      const brand = new THREE.Group();

      // Glossy torus ring — the "O" that frames the monogram
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.35, 0.32, 48, 96),
        new THREE.MeshPhysicalMaterial({
          color: BRAND,
          metalness: 0.55,
          roughness: 0.22,
          clearcoat: 1,
          clearcoatRoughness: 0.15,
        }),
      );
      brand.add(ring);

      // Inner icosahedron gem — sparkles as it spins
      const gem = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.72, 0),
        new THREE.MeshPhysicalMaterial({
          color: ACCENT,
          metalness: 0.35,
          roughness: 0.18,
          clearcoat: 1,
          emissive: ACCENT,
          emissiveIntensity: 0.12,
        }),
      );
      brand.add(gem);

      // Flat "e" letter hovering in front of the gem — big, bold, high-contrast
      const letterCanvas = document.createElement("canvas");
      letterCanvas.width = 512;
      letterCanvas.height = 512;
      const ctx = letterCanvas.getContext("2d");
      ctx.clearRect(0, 0, 512, 512);
      ctx.font = "900 380px Arial Black, Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 46;
      ctx.strokeText("e", 256, 272); // thick outline so it pops off the gem
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(6, 18, 44, 0.55)";
      ctx.shadowBlur = 26;
      ctx.shadowOffsetY = 8;
      ctx.fillText("e", 256, 272);
      const letter = new THREE.Mesh(
        new THREE.PlaneGeometry(1.7, 1.7),
        new THREE.MeshBasicMaterial({
          map: new THREE.CanvasTexture(letterCanvas),
          transparent: true,
          depthWrite: false,
        }),
      );
      letter.position.z = 0.95;
      brand.add(letter);

      brand.rotation.z = 0.22;
      scene.add(brand);

      // ---------------------------------------------------- orbiting particles
      const COUNT = width < 600 || (navigator.deviceMemory && navigator.deviceMemory <= 4) ? 100 : 180;
      const positions = new Float32Array(COUNT * 3);
      const seeds = new Float32Array(COUNT);
      for (let i = 0; i < COUNT; i += 1) {
        const angle = (i / COUNT) * Math.PI * 2;
        const radius = 2.1 + Math.random() * 0.7;
        positions[i * 3] = Math.cos(angle) * radius;
        positions[i * 3 + 1] = (Math.random() - 0.5) * 0.55;
        positions[i * 3 + 2] = Math.sin(angle) * radius;
        seeds[i] = Math.random();
      }
      const starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const stars = new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({
          color: GLOW,
          size: 0.055,
          transparent: true,
          opacity: 0.9,
          sizeAttenuation: true,
        }),
      );
      scene.add(stars);

      // Second, tilted halo ring for depth
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(2.35, 0.02, 8, 120),
        new THREE.MeshBasicMaterial({
          color: ACCENT,
          transparent: true,
          opacity: 0.45,
        }),
      );
      halo.rotation.x = Math.PI / 2.4;
      scene.add(halo);

      // ---------------------------------------------------- lights
      scene.add(new THREE.AmbientLight(0xffffff, 0.65));
      const key = new THREE.DirectionalLight(0xffffff, 1.6);
      key.position.set(3, 4, 5);
      scene.add(key);
      const rim = new THREE.PointLight(ACCENT, 22, 18);
      rim.position.set(-4, -2, 3);
      scene.add(rim);

      // ---------------------------------------------------- interaction state
      const target = { x: 0, y: 0 };
      const current = { x: 0, y: 0 };
      let dragX = 0;
      let dragging = false;
      let lastPointerX = 0;
      let userBoost = 0; // extra spin from flicks/drags, decays over time

      const onPointerMove = (e) => {
        const rect = mount.getBoundingClientRect();
        target.y = ((e.clientX - rect.left) / rect.width - 0.5) * 0.9;
        target.x = ((e.clientY - rect.top) / rect.height - 0.5) * 0.6;
        if (dragging) {
          dragX += (e.clientX - lastPointerX) * 0.01;
          userBoost = Math.min(
            userBoost + Math.abs(e.clientX - lastPointerX) * 0.002,
            1.6,
          );
        }
        lastPointerX = e.clientX;
      };
      const onPointerDown = (e) => {
        dragging = true;
        lastPointerX = e.clientX;
        mount.style.cursor = "grabbing";
        setHint(false);
      };
      const onPointerUp = () => {
        dragging = false;
        mount.style.cursor = "grab";
      };
      const onLeave = () => {
        target.x = 0;
        target.y = 0;
        onPointerUp();
      };
      mount.addEventListener("pointermove", onPointerMove);
      mount.addEventListener("pointerdown", onPointerDown);
      window.addEventListener("pointerup", onPointerUp);
      mount.addEventListener("pointerleave", onLeave);
      mount.style.cursor = "grab";

      const onResize = () => {
        const w = mount.clientWidth || width;
        const h = mount.clientHeight || height;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener("resize", onResize);

      const clock = new THREE.Clock();
      let raf = 0;
      const speed = reduced ? 0.3 : 1.5;
      let inView = true;

      const tick = () => {
        if (!reduced && !document.hidden && inView) raf = requestAnimationFrame(tick);
        const t = clock.getElapsedTime();
        userBoost *= 0.965; // flick energy fades

        current.x += (target.x - current.x) * 0.06;
        current.y += (target.y - current.y) * 0.06;

        brand.rotation.y = t * (speed + userBoost) + dragX;
        gem.rotation.x = t * 2.1;
        gem.rotation.y = -t * 1.7;
        brand.rotation.x = 0.12 + current.x * 0.7 + Math.sin(t * 1.8) * 0.09;
        brand.position.y = Math.sin(t * 2.2) * 0.16;

        stars.rotation.y = t * (0.85 + userBoost * 0.5);
        halo.rotation.z = -t * 1.2;
        stars.material.opacity = 0.65 + Math.sin(t * 4) * 0.25;

        camera.position.x = current.y * 1.4;
        camera.position.y = 0.4 - current.x * 0.9;
        camera.lookAt(0, 0, 0);

        renderer.render(scene, camera);
      };
      tick();

      const visibilityObserver = "IntersectionObserver" in window
        ? new IntersectionObserver(([entry]) => {
            inView = entry.isIntersecting;
            if (!inView && raf) { cancelAnimationFrame(raf); raf = 0; }
            else if (inView && !reduced && !document.hidden && !raf) raf = requestAnimationFrame(tick);
          })
        : null;
      visibilityObserver?.observe(mount);
      const onDocumentVisibility = () => {
        if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; }
        else if (!document.hidden && inView && !reduced && !raf) raf = requestAnimationFrame(tick);
      };
      document.addEventListener("visibilitychange", onDocumentVisibility);

      dispose = () => {
        cancelAnimationFrame(raf);
        visibilityObserver?.disconnect();
        document.removeEventListener("visibilitychange", onDocumentVisibility);
        window.removeEventListener("resize", onResize);
        mount.removeEventListener("pointermove", onPointerMove);
        mount.removeEventListener("pointerdown", onPointerDown);
        window.removeEventListener("pointerup", onPointerUp);
        mount.removeEventListener("pointerleave", onLeave);
        renderer.dispose();
        starGeo.dispose();
        scene.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            if (Array.isArray(obj.material))
              obj.material.forEach((m) => m.dispose());
            else obj.material.dispose();
          }
        });
        if (renderer.domElement.parentNode === mount)
          mount.removeChild(renderer.domElement);
      };
    })();

    return () => {
      cancelled = true;
      dispose();
    };
  }, []);

  return (
    <div
      className={`hero-brand-scene${failed ? " is-fallback" : ""}`}
      ref={mountRef}
      aria-hidden="true"
      data-testid="hero-brand-scene"
    >
      {!failed && hint && <span className="hero-brand-hint">drag me</span>}
      {failed && (
        <span className="hero-brand-fallback">
          <span className="hero-brand-fallback-e">e</span>
        </span>
      )}
    </div>
  );
}
