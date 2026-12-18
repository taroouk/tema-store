"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from "framer-motion";
import { ArrowLeft, ArrowRight } from "lucide-react";

import type { Product } from "@/types/product";
import { useCartStore } from "@/stores/cart-store";
import { useUiStore } from "@/stores/ui-store";
import { priceForSize } from "@/lib/size-price";
import { trackAddToCart } from "@/lib/meta-events";
import { isStorageImage } from "@/lib/utils";

import {
  nameTint,
  normHex,
  pickHex,
  sampleTint,
  themeOf,
} from "@/lib/color-theme";
/** "Midnight Navy Hoodie . Men" -> "Midnight Navy Hoodie" (the audience is shown separately). */
const cleanTitle = (name: string) =>
  name
    .replace(/\s*[.\-–|]\s*(men|women|kids|boys|girls|unisex)\s*$/i, "")
    .trim() || name;

const money = (n: number) => `EGP ${n.toLocaleString("en-US")}`;
const EASE = [0.7, 0, 0.2, 1] as const;
const POP = [0.2, 0.9, 0.25, 1.08] as const;

type Layer = {
  key: number;
  i: number;
  x: number;
  y: number;
  r: number;
  ci: number;
};

/* ---------- decorative floating bits (parallax) ---------- */

function Floater({
  mx,
  my,
  depth,
  className,
  delay,
  children,
}: {
  mx: MotionValue<number>;
  my: MotionValue<number>;
  depth: number;
  className: string;
  delay: number;
  children: React.ReactNode;
}) {
  const x = useTransform(mx, [-1, 1], [22 * depth, -22 * depth]);
  const y = useTransform(my, [-1, 1], [16 * depth, -16 * depth]);
  return (
    <motion.div style={{ x, y }} className={`absolute z-[4] ${className}`}>
      <motion.div
        initial={{ scale: 0, rotate: -40, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ duration: 0.9, delay, ease: POP }}
      >
        <motion.div
          animate={{ y: [0, -16, 0], rotate: [0, 10, 0] }}
          transition={{
            duration: 5 + depth * 1.4,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        >
          {children}
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

function Sparkle({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-full w-full" fill={color} aria-hidden>
      <path d="M12 0c1 7 5 11 12 12-7 1-11 5-12 12-1-7-5-11-12-12 7-1 11-5 12-12Z" />
    </svg>
  );
}

/* ---------- one full slide (background, watermark, copy, product, floaters) ---------- */

function Slide({
  product,
  index,
  total,
  ci,
  leaving,
  reveal,
  mx,
  my,
  priority,
  tint,
  onQuick,
}: {
  product: Product;
  index: number;
  total: number;
  ci: number;
  leaving: boolean;
  reveal: boolean;
  mx: MotionValue<number>;
  my: MotionValue<number>;
  priority: boolean;
  tint?: string;
  onQuick: () => void;
}) {
  const reduce = useReducedMotion();
  const color = product.colors[ci] ?? product.colors[0];
  const th = themeOf(pickHex(color?.value, tint));
  const title = cleanTitle(product.name);
  const word = (title.split(/\s+/)[0] || title).toUpperCase();
  const wmSize = `min(430px, 26vw, ${(88 / (word.length * 0.6)).toFixed(1)}vw)`;
  const detail = [
    color && !/^default$/i.test(color.name) ? color.name : null,
    product.material,
  ]
    .filter(Boolean)
    .join(" · ");
  const showDesc = product.description.trim().length >= 30;
  const dur = reduce ? 0 : 1;

  const rotateY = useTransform(mx, [-1, 1], [-9, 9]);
  const rotateX = useTransform(my, [-1, 1], [5, -5]);
  const wmX = useTransform(mx, [-1, 1], [-18, 18]);

  const d0 = reveal ? 0.35 : 0.1; // wait for the circle to open before the content arrives

  return (
    <>
      <motion.div
        className="absolute inset-0"
        initial={false}
        animate={{ backgroundColor: th.bg }}
        transition={{ duration: 0.8 }}
      />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_70%_at_50%_52%,rgba(255,255,255,0.2),transparent_70%),linear-gradient(180deg,rgba(0,0,0,0.12),rgba(0,0,0,0.42))]" />

      {/* giant watermark word */}
      <motion.div
        style={{
          x: wmX,
          color: th.wm,
          WebkitTextStroke: `1.5px ${th.wmLine}`,
          fontFamily: "var(--font-heading)",
          fontSize: wmSize,
        }}
        className="pointer-events-none absolute left-1/2 top-[48%] flex -translate-x-1/2 -translate-y-1/2 select-none whitespace-nowrap font-bold leading-[0.85] lg:top-1/2"
        aria-hidden
      >
        {[...word].map((ch, k) => (
          <motion.span
            key={k}
            className="inline-block"
            initial={{ y: "70%", opacity: 0 }}
            animate={leaving ? { y: "-40%", opacity: 0 } : { y: 0, opacity: 1 }}
            transition={{
              duration: 0.9 * dur,
              delay: leaving ? 0 : d0 + k * 0.06,
              ease: [0.2, 0.85, 0.2, 1],
            }}
          >
            {ch}
          </motion.span>
        ))}
      </motion.div>

      {/* copy */}
      <div
        className="absolute left-6 top-8 z-10 w-[62%] lg:left-10 lg:top-1/2 lg:w-[30vw] lg:max-w-[440px] lg:-translate-y-1/2 xl:left-16"
        style={{ color: th.ink }}
      >
        {[
          <div
            key="e"
            className="mb-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.28em] opacity-85"
          >
            <span className="h-px w-8" style={{ background: th.ink }} />
            {product.categoryName ? `${product.categoryName} ` : ""}
            <span className="opacity-60">
              {String(index + 1).padStart(2, "0")}/
              {String(total).padStart(2, "0")}
            </span>
          </div>,
          <h1
            key="h"
            className="text-[2rem] font-semibold leading-[0.98] tracking-[-0.03em] sm:text-4xl lg:text-5xl xl:text-[4.25rem]"
            style={{ fontFamily: "var(--font-heading)" }}
          >
            {title}
          </h1>,
          detail ? (
            <p
              key="a"
              className="mt-5 text-[11px] font-bold uppercase tracking-[0.22em]"
              style={{ color: th.acc }}
            >
              {detail}
            </p>
          ) : (
            <span key="a" />
          ),
          showDesc ? (
            <p
              key="p"
              className="mt-4 hidden max-w-[34ch] text-sm leading-6 opacity-80 lg:line-clamp-3 lg:block"
            >
              {product.description}
            </p>
          ) : (
            <span key="p" />
          ),
          <div key="b" className="mt-7 flex items-baseline gap-3">
            <span
              className="text-3xl font-semibold"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              {money(product.price)}
            </span>
            {product.compareAtPrice &&
            product.compareAtPrice > product.price ? (
              <span className="text-sm line-through opacity-60">
                {money(product.compareAtPrice)}
              </span>
            ) : null}
          </div>,
          <Link
            key="l"
            href={`/products/${product.slug}`}
            className="mt-6 inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-[11px] font-bold uppercase tracking-[0.2em] shadow-lg transition hover:gap-3"
            style={{ background: th.ink, color: th.bg }}
          >
            Shop now <ArrowRight size={14} />
          </Link>,
        ].map((node, k) => (
          <motion.div
            key={k}
            className={k >= 2 ? "hidden lg:block" : ""}
            initial={{ y: 34, opacity: 0 }}
            animate={leaving ? { y: -20, opacity: 0 } : { y: 0, opacity: 1 }}
            transition={{
              duration: 0.8 * dur,
              delay: leaving ? k * 0.03 : d0 + 0.1 + k * 0.09,
              ease: [0.2, 0.85, 0.2, 1],
            }}
          >
            {node}
          </motion.div>
        ))}
      </div>

      {/* mobile: price + CTA under the photo (the desktop copy block hides these) */}
      <motion.div
        className="absolute inset-x-0 bottom-[84px] z-10 flex items-center justify-center gap-4 lg:hidden"
        style={{ color: th.ink }}
        initial={{ y: 30, opacity: 0 }}
        animate={leaving ? { y: -10, opacity: 0 } : { y: 0, opacity: 1 }}
        transition={{
          duration: 0.7 * dur,
          delay: leaving ? 0 : d0 + 0.5,
          ease: [0.2, 0.85, 0.2, 1],
        }}
      >
        <span
          className="text-2xl font-semibold"
          style={{ fontFamily: "var(--font-heading)" }}
        >
          {money(product.price)}
        </span>
        <Link
          href={`/products/${product.slug}`}
          className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.16em]"
          style={{ background: th.ink, color: th.bg }}
        >
          Shop now <ArrowRight size={13} />
        </Link>
        <button
          type="button"
          aria-label="Quick add"
          onClick={onQuick}
          className="grid h-10 w-10 place-items-center rounded-full border text-lg leading-none"
          style={{ borderColor: th.line, color: th.ink }}
        >
          +
        </button>
      </motion.div>

      {/* product */}
      <div className="absolute left-1/2 top-[49%] z-[3] h-[46%] -translate-x-1/2 -translate-y-1/2 [perspective:900px] lg:top-[53%] lg:h-[66%]">
        <motion.div
          className="h-full"
          initial={{
            x: "46%",
            rotate: 16,
            scale: 0.82,
            opacity: 0,
            filter: "blur(8px)",
          }}
          animate={
            leaving
              ? {
                  x: "-62%",
                  rotate: -12,
                  scale: 0.9,
                  opacity: 0,
                  filter: "blur(10px)",
                }
              : { x: 0, rotate: 0, scale: 1, opacity: 1, filter: "blur(0px)" }
          }
          transition={{
            duration: (leaving ? 0.8 : 1.1) * dur,
            delay: leaving ? 0 : d0,
            ease: leaving ? EASE : POP,
          }}
        >
          <motion.div className="h-full" style={{ rotateY, rotateX }}>
            <motion.div
              className="relative aspect-[4/5] h-full overflow-hidden rounded-[2rem] shadow-[0_40px_60px_-20px_rgba(0,0,0,0.5)]"
              animate={reduce ? undefined : { y: [0, -12, 0] }}
              transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
            >
              <Image
                src={product.images[0].src}
                alt={product.images[0].alt || product.name}
                fill
                sizes="(max-width: 768px) 60vw, 34vw"
                priority={priority}
                unoptimized={isStorageImage(product.images[0].src)}
                className="object-contain"
              />
              <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/35 to-transparent" />
              {product.badge ? (
                <span
                  className="absolute left-4 top-4 rounded-full bg-white/90 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.2em] backdrop-blur"
                  style={{ color: "#111" }}
                >
                  {product.badge}
                </span>
              ) : null}
            </motion.div>
          </motion.div>
        </motion.div>
      </div>

      {/* floaters: the product's other photos as round chips + sparkles */}
      {!leaving && (
        <>
          <Floater
            mx={mx}
            my={my}
            depth={1.4}
            delay={d0 + 0.9}
            className="right-[29%] bottom-[20%] hidden h-9 w-9 md:block"
          >
            <Sparkle color={th.acc} />
          </Floater>
          <Floater
            mx={mx}
            my={my}
            depth={0.8}
            delay={d0 + 1}
            className="left-[33%] top-[16%] hidden h-5 w-5 md:block"
          >
            <Sparkle color={th.ink} />
          </Floater>
        </>
      )}
    </>
  );
}

/* ---------- the hero ---------- */

export function HeroShowcase({ products }: { products: Product[] }) {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const thumbs = useRef<(HTMLButtonElement | null)[]>([]);
  const keySeq = useRef(1);
  const busy = useRef(false);
  const dragX = useRef<number | null>(null);

  const [layers, setLayers] = useState<Layer[]>([
    { key: 0, i: 0, x: 0, y: 0, r: 0, ci: 0 },
  ]);
  const [cur, setCur] = useState(0);
  const [ci, setCi] = useState(0);
  const [size, setSize] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [tints, setTints] = useState<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    products.forEach((pr) => {
      const named = nameTint(pr.name);
      if (named) {
        setTints((m) => ({ ...m, [pr.id]: named }));
        return;
      }
      sampleTint(pr.images[0].src).then((t) => {
        if (live && t) setTints((m) => ({ ...m, [pr.id]: t }));
      });
    });
    return () => {
      live = false;
    };
  }, [products]);

  const mxRaw = useMotionValue(0);
  const myRaw = useMotionValue(0);
  const mx = useSpring(mxRaw, { stiffness: 60, damping: 18 });
  const my = useSpring(myRaw, { stiffness: 60, damping: 18 });

  const addItem = useCartStore((s) => s.addItem);
  const openCart = useUiStore((s) => s.openCart);

  const p = products[cur];
  const color = p.colors[ci] ?? p.colors[0];
  const th = themeOf(pickHex(color?.value, tints[p.id]));

  const available = (s: string) =>
    !p.variants
      ? p.stock > 0
      : p.variants.some(
          (v) =>
            v.colorId === color.id && v.size === s && v.stock > 0 && !v.closed,
        );
  const closed = (s: string) =>
    Boolean(
      p.variants?.some(
        (v) => v.colorId === color.id && v.size === s && v.closed,
      ),
    );
  const chosen =
    size && available(size) ? size : (p.sizes.find(available) ?? null);

  function go(j: number, at?: { x: number; y: number }) {
    const n = products.length;
    j = (j + n) % n;
    if (busy.current || j === cur) return;
    const sec = sectionRef.current;
    if (!sec) return;
    const box = sec.getBoundingClientRect();
    let x = box.width / 2;
    let y = box.height - 40;
    const t = thumbs.current[j]?.getBoundingClientRect();
    if (at) {
      x = at.x - box.left;
      y = at.y - box.top;
    } else if (t) {
      x = t.left + t.width / 2 - box.left;
      y = t.top + t.height / 2 - box.top;
    }
    const r =
      Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y)) + 10;
    busy.current = !reduce;
    setLayers((l) => [...l, { key: keySeq.current++, i: j, x, y, r, ci: 0 }]);
    setCur(j);
    setCi(0);
    setSize(null);
    setSheet(false);
  }

  function pickColor(k: number) {
    setCi(k);
    setSize(null);
    setLayers((l) =>
      l.map((x, idx) => (idx === l.length - 1 ? { ...x, ci: k } : x)),
    );
  }

  function addToBag() {
    if (!chosen || !color) return;
    addItem(p.id, color.id, chosen, 1);
    trackAddToCart({ id: p.id, quantity: 1, value: priceForSize(p, chosen) });
    openCart();
  }

  return (
    <section
      ref={sectionRef}
      aria-roledescription="carousel"
      aria-label="Featured products"
      className="relative h-[calc(100svh-88px)] min-h-[560px] w-full select-none overflow-clip bg-neutral-900 md:max-h-[860px]"
      onPointerMove={(e) => {
        const b = e.currentTarget.getBoundingClientRect();
        mxRaw.set(((e.clientX - b.left) / b.width - 0.5) * 2);
        myRaw.set(((e.clientY - b.top) / b.height - 0.5) * 2);
      }}
      onPointerDown={(e) => {
        dragX.current = e.clientX;
      }}
      onPointerUp={(e) => {
        if (dragX.current === null) return;
        const dx = e.clientX - dragX.current;
        dragX.current = null;
        if (Math.abs(dx) > 70)
          go(dx > 0 ? cur - 1 : cur + 1, { x: e.clientX, y: e.clientY });
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(cur + 1);
        if (e.key === "ArrowLeft") go(cur - 1);
      }}
    >
      {layers.map((l, idx) => {
        const last = idx === layers.length - 1;
        const revealed = l.r > 0;
        return (
          <motion.div
            key={l.key}
            className="absolute inset-0"
            aria-hidden={last ? undefined : true}
            initial={
              revealed
                ? { clipPath: `circle(0px at ${l.x}px ${l.y}px)` }
                : false
            }
            animate={
              revealed
                ? { clipPath: `circle(${l.r}px at ${l.x}px ${l.y}px)` }
                : undefined
            }
            transition={{ duration: reduce ? 0 : 0.95, ease: EASE }}
            onAnimationComplete={() => {
              if (!revealed || !last) return;
              busy.current = false;
              setLayers((all) => all.slice(-1).map((x) => ({ ...x, r: 0 })));
            }}
          >
            <Slide
              product={products[l.i]}
              index={l.i}
              total={products.length}
              ci={l.ci}
              leaving={!last}
              reveal={revealed}
              mx={mx}
              my={my}
              priority={l.key === 0}
              tint={tints[products[l.i].id]}
              onQuick={() => setSheet(true)}
            />
          </motion.div>
        );
      })}

      {/* mobile quick-add sheet */}
      <motion.div
        className="absolute inset-x-0 bottom-0 z-30 rounded-t-3xl border-t p-5 pb-6 backdrop-blur-xl lg:hidden"
        style={{
          background: th.glass,
          borderColor: th.line,
          color: th.ink,
          pointerEvents: sheet ? "auto" : "none",
        }}
        initial={false}
        animate={{ y: sheet ? 0 : "105%" }}
        transition={{ duration: reduce ? 0 : 0.5, ease: EASE }}
        onPointerDown={(e) => e.stopPropagation()}
        aria-hidden={!sheet}
      >
        <div className="mb-4 flex items-center justify-between">
          <b className="text-sm font-bold uppercase tracking-[0.14em]">
            Select size
          </b>
          <button
            type="button"
            aria-label="Close"
            onClick={() => setSheet(false)}
            className="px-2 text-xl leading-none"
          >
            ×
          </button>
        </div>
        <div className="mb-5 flex flex-wrap gap-2">
          {p.sizes.map((s) => {
            const ok = available(s);
            const on = s === chosen;
            return (
              <button
                key={s}
                type="button"
                disabled={!ok}
                tabIndex={sheet ? 0 : -1}
                onClick={() => setSize(s)}
                className="rounded-full border px-4 py-2 text-xs font-semibold disabled:opacity-35 disabled:line-through"
                style={{
                  borderColor: on ? th.ink : th.line,
                  background: on ? th.ink : "transparent",
                  color: on ? th.bg : th.ink,
                }}
              >
                {closed(s) ? `${s} ✕` : s}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          disabled={!chosen}
          tabIndex={sheet ? 0 : -1}
          onClick={() => {
            addToBag();
            setSheet(false);
          }}
          className="w-full rounded-full px-4 py-3.5 text-[11px] font-extrabold uppercase tracking-[0.16em] disabled:opacity-40"
          style={{ background: th.ink, color: th.bg }}
        >
          {chosen
            ? `Add to bag · ${money(priceForSize(p, chosen))}`
            : "Sold out"}
        </button>
      </motion.div>

      {/* glass customise panel */}
      <aside
        className="absolute right-6 top-1/2 z-20 hidden w-[280px] -translate-y-1/2 rounded-3xl border p-5 shadow-2xl backdrop-blur-xl transition-colors duration-700 lg:block xl:right-12"
        style={{ background: th.glass, borderColor: th.line, color: th.ink }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-baseline justify-between">
          <b className="text-sm font-bold uppercase tracking-[0.14em]">
            Quick add
          </b>
          <span className="text-[11px] uppercase tracking-[0.2em] opacity-70">
            Select size
          </span>
        </div>

        {p.colors.length > 1 && (
          <>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.22em] opacity-70">
              Colour
            </p>
            <div className="mb-4 flex flex-wrap gap-2">
              {p.colors.map((c, k) => (
                <button
                  key={c.id}
                  type="button"
                  title={c.name}
                  aria-label={c.name}
                  aria-pressed={k === ci}
                  onClick={() => pickColor(k)}
                  className="h-7 w-7 rounded-full border-2 transition-transform hover:scale-110"
                  style={{
                    background: normHex(c.value),
                    borderColor: k === ci ? th.ink : th.line,
                    transform: k === ci ? "scale(1.18)" : undefined,
                  }}
                />
              ))}
            </div>
          </>
        )}

        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.22em] opacity-70">
          Size
        </p>
        <div className="mb-5 flex flex-wrap gap-1.5">
          {p.sizes.map((s) => {
            const ok = available(s);
            const on = s === chosen;
            return (
              <button
                key={s}
                type="button"
                disabled={!ok}
                onClick={() => setSize(s)}
                className="rounded-full border px-3 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 disabled:line-through"
                style={{
                  borderColor: on ? th.ink : th.line,
                  background: on ? th.ink : "transparent",
                  color: on ? th.bg : th.ink,
                }}
              >
                {closed(s) ? `${s} ✕` : s}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={!chosen}
          onClick={addToBag}
          className="w-full rounded-full px-4 py-3 text-[11px] font-extrabold uppercase tracking-[0.16em] transition hover:-translate-y-0.5 active:scale-[0.98] disabled:opacity-40"
          style={{ background: th.ink, color: th.bg }}
        >
          {chosen
            ? `Add to bag · ${money(priceForSize(p, chosen))}`
            : "Sold out"}
        </button>
      </aside>

      {/* bottom selector */}
      <div
        className="absolute inset-x-0 bottom-4 z-20 flex items-center justify-center gap-3 transition-colors duration-700"
        style={{ color: th.ink }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Previous"
          onClick={() => go(cur - 1)}
          className="hidden h-9 w-9 shrink-0 place-items-center sm:grid rounded-full border transition hover:scale-110"
          style={{ borderColor: th.line }}
        >
          <ArrowLeft size={15} />
        </button>

        <div className="flex items-center gap-2.5 px-1">
          {products.map((pr, k) => (
            <button
              key={pr.id}
              type="button"
              ref={(el) => {
                thumbs.current[k] = el;
              }}
              aria-label={pr.name}
              aria-current={k === cur}
              onClick={() => go(k)}
              className="relative h-11 w-11 overflow-hidden rounded-full border-2 border-white/60 bg-neutral-300 transition-transform duration-500 hover:-translate-y-1 md:h-12 md:w-12"
              style={{
                transform:
                  k === cur ? "translateY(-8px) scale(1.25)" : undefined,
                borderColor: k === cur ? "#fff" : undefined,
                boxShadow:
                  k === cur ? "0 12px 24px -6px rgba(0,0,0,0.5)" : undefined,
              }}
            >
              <Image
                src={pr.images[0].src}
                alt=""
                fill
                sizes="48px"
                unoptimized={isStorageImage(pr.images[0].src)}
                className="object-contain"
              />
            </button>
          ))}
        </div>

        <button
          type="button"
          aria-label="Next"
          onClick={() => go(cur + 1)}
          className="hidden h-9 w-9 shrink-0 place-items-center sm:grid rounded-full border transition hover:scale-110"
          style={{ borderColor: th.line }}
        >
          <ArrowRight size={15} />
        </button>

        <div className="ml-3 hidden w-28 flex-col gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] md:flex">
          <div className="flex justify-between opacity-85">
            <span>
              {String(cur + 1).padStart(2, "0")} /{" "}
              {String(products.length).padStart(2, "0")}
            </span>
            <span>Swipe</span>
          </div>
          <div
            className="h-0.5 overflow-hidden rounded-full"
            style={{ background: th.line }}
          >
            <div
              className="h-full transition-[width] duration-[900ms] ease-[cubic-bezier(.7,0,.2,1)]"
              style={{
                width: `${((cur + 1) / products.length) * 100}%`,
                background: th.ink,
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
