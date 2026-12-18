"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import { ArrowRight } from "lucide-react";

import type { Product } from "@/types/product";
import { nameTint, sampleTint, themeOf } from "@/lib/color-theme";
import { isStorageImage } from "@/lib/utils";

const cleanTitle = (n: string) =>
  n
    .replace(/\s*[.\-–|]\s*(men|women|kids|boys|girls|unisex)\s*$/i, "")
    .trim() || n;

function Panel({ product, index }: { product: Product; index: number }) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const named = nameTint(product.name);
  const [sampled, setSampled] = useState<string | null>(null);
  useEffect(() => {
    if (named || !product.images[0]) return;
    let live = true;
    sampleTint(product.images[0].src).then((t) => live && t && setSampled(t));
    return () => {
      live = false;
    };
  }, [named, product.images]);

  const th = themeOf(named ?? sampled ?? undefined);
  const title = cleanTitle(product.name);
  const word = (title.split(" ")[0] || title).toUpperCase();

  // The giant word slides sideways and the photo drifts as the panel scrolls through the viewport.
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });
  const wx = useTransform(
    scrollYProgress,
    [0, 1],
    reduce ? [0, 0] : [160, -160],
  );
  const py = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [50, -50]);
  const flip = index % 2 === 1;

  return (
    <section
      ref={ref}
      className="sticky top-16 overflow-clip rounded-[2rem] shadow-[0_-20px_60px_-20px_rgba(0,0,0,0.35)]"
      style={{ background: th.bg, color: th.ink }}
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_70%_at_50%_52%,rgba(255,255,255,0.2),transparent_70%),linear-gradient(180deg,rgba(0,0,0,0.1),rgba(0,0,0,0.4))]" />
      <motion.div
        aria-hidden
        style={{
          x: wx,
          color: "transparent",
          WebkitTextStroke: `2px ${th.wmLine}`,
          fontFamily: "var(--font-heading)",
          fontSize: "clamp(5rem, 22vw, 22rem)",
        }}
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 select-none whitespace-nowrap font-bold leading-none"
      >
        {word}
      </motion.div>

      <div
        className={`relative grid grid-cols-1 min-h-[78vh] items-center gap-8 p-8 md:grid-cols-2 md:p-14 ${flip ? "md:[&>*:first-child]:order-2" : ""}`}
      >
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.3em] opacity-75">
            {product.category} · {String(index + 1).padStart(2, "0")}
          </span>
          <h3
            className="mt-4 text-4xl font-semibold leading-tight md:text-6xl"
            style={{ fontFamily: "var(--font-heading)" }}
          >
            {title}
          </h3>
          <p
            className="mt-4 text-2xl font-semibold"
            style={{ fontFamily: "var(--font-heading)" }}
          >
            EGP {product.price.toLocaleString("en-US")}
          </p>
          <Link
            href={`/products/${product.slug}`}
            className="mt-8 inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-xs font-semibold uppercase tracking-[0.2em] shadow-lg transition-all hover:gap-3"
            style={{ color: "#111" }}
          >
            Shop now <ArrowRight size={14} />
          </Link>
        </div>

        <motion.div style={{ y: py }} className="mx-auto w-full max-w-sm">
          <div className="relative aspect-[4/5] overflow-hidden rounded-[2rem] shadow-2xl">
            {product.images[0] && (
              <Image
                src={product.images[0].src}
                unoptimized={isStorageImage(product.images[0].src)}
                alt={product.images[0].alt || product.name}
                fill
                sizes="(min-width: 768px) 24rem, 80vw"
                className="object-contain"
              />
            )}
          </div>
        </motion.div>
      </div>
    </section>
  );
}

/** Full-screen colour panels that stack as you scroll, one per product. */
export function ProductPanels({ products }: { products: Product[] }) {
  return (
    <div className="space-y-6">
      {products.map((p, i) => (
        <Panel key={p.id} product={p} index={i} />
      ))}
    </div>
  );
}
