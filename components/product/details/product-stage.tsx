"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";

import type { Product } from "@/types/product";
import { nameTint, sampleTint, themeOf } from "@/lib/color-theme";

const EASE = [0.2, 0.85, 0.2, 1] as const;

/** Colour-themed stage around the product: tinted from the product colour, giant outlined word, animated entrance. */
export function ProductStage({
  product,
  gallery,
  info,
}: {
  product: Product;
  gallery: ReactNode;
  info: ReactNode;
}) {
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

  const th = themeOf(named ?? sampled ?? "#1f2a44");
  const word = (
    product.name
      .replace(/\s*[.\-–|]\s*(men|women|kids|boys|girls|unisex)\s*$/i, "")
      .split(" ")[0] || "TEMA"
  ).toUpperCase();

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });
  const wx = useTransform(
    scrollYProgress,
    [0, 1],
    reduce ? [0, 0] : [140, -140],
  );

  return (
    <motion.section
      ref={ref}
      initial={reduce ? false : { clipPath: "circle(0% at 25% 50%)" }}
      animate={{ clipPath: "circle(150% at 25% 50%)" }}
      transition={{ duration: 1.1, ease: [0.7, 0, 0.2, 1] }}
      className="relative my-10 overflow-clip rounded-[2rem]"
      style={{ background: th.bg, color: th.ink }}
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_70%_at_30%_50%,rgba(255,255,255,0.2),transparent_70%),linear-gradient(180deg,rgba(0,0,0,0.08),rgba(0,0,0,0.4))]" />
      <motion.div
        aria-hidden
        style={{
          x: wx,
          color: "transparent",
          WebkitTextStroke: `2px ${th.wmLine}`,
          fontFamily: "var(--font-heading)",
          fontSize: "clamp(5rem, 20vw, 20rem)",
        }}
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 select-none whitespace-nowrap font-bold leading-none"
      >
        {word}
      </motion.div>

      <div className="relative grid grid-cols-1 gap-10 p-5 md:p-10 lg:grid-cols-2 lg:gap-14 lg:p-14">
        <motion.div
          initial={reduce ? false : { x: -60, opacity: 0, filter: "blur(8px)" }}
          animate={{ x: 0, opacity: 1, filter: "blur(0px)" }}
          transition={{ duration: 0.9, delay: 0.25, ease: EASE }}
        >
          {gallery}
        </motion.div>
        <motion.div
          initial={reduce ? false : { y: 50, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.9, delay: 0.4, ease: EASE }}
          className="rounded-[1.75rem] bg-surface p-6 text-foreground shadow-2xl md:p-10"
        >
          {info}
        </motion.div>
      </div>
    </motion.section>
  );
}
