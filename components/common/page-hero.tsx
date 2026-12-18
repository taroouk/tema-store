"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";

import { themeOf } from "@/lib/color-theme";

const EASE = [0.2, 0.85, 0.2, 1] as const;

interface PageHeroProps {
  eyebrow: string;
  title: string;
  /** Giant outlined word behind the title (defaults to the first word of the title). */
  word?: string;
  /** Page colour: the whole band is themed from it, like a product colour. */
  color?: string;
  children?: ReactNode;
  /** Extra content on the right (e.g. an action button). */
  aside?: ReactNode;
  className?: string;
}

/** Animated, colour-themed page header shared by every secondary page. */
export function PageHero({
  eyebrow,
  title,
  word,
  color = "#1f2a44",
  children,
  aside,
  className = "",
}: PageHeroProps) {
  const reduce = useReducedMotion();
  const th = themeOf(color);
  const big = (word ?? title.split(" ")[0]).toUpperCase();
  const rise = (i: number) => ({
    initial: reduce ? false : { y: 28, opacity: 0 },
    animate: { y: 0, opacity: 1 },
    transition: { duration: 0.8, delay: 0.1 + i * 0.1, ease: EASE },
  });

  return (
    <motion.header
      initial={reduce ? false : { clipPath: "circle(0% at 12% 50%)" }}
      animate={{ clipPath: "circle(150% at 12% 50%)" }}
      transition={{ duration: 1, ease: [0.7, 0, 0.2, 1] }}
      className={`relative overflow-hidden rounded-[2rem] ${className}`}
      style={{ background: th.bg, color: th.ink }}
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_90%_at_80%_40%,rgba(255,255,255,0.18),transparent_70%),linear-gradient(180deg,rgba(0,0,0,0.08),rgba(0,0,0,0.4))]" />
      <div
        aria-hidden
        className="pointer-events-none absolute right-4 top-1/2 flex -translate-y-1/2 select-none whitespace-nowrap font-bold leading-none"
        style={{
          color: "transparent",
          WebkitTextStroke: `1.5px ${th.wmLine}`,
          opacity: 0.55,
          fontFamily: "var(--font-heading)",
          fontSize: "clamp(3.5rem, 11vw, 10rem)",
        }}
      >
        {[...big].map((ch, k) => (
          <motion.span
            key={k}
            className="inline-block"
            initial={reduce ? false : { y: "60%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.9, delay: 0.3 + k * 0.06, ease: EASE }}
          >
            {ch}
          </motion.span>
        ))}
      </div>

      <div className="relative flex flex-col gap-6 px-8 py-14 md:flex-row md:items-end md:justify-between md:px-14 md:py-20">
        <div className="relative z-10 max-w-2xl md:max-w-[58%]">
          <motion.span
            {...rise(0)}
            className="flex items-center gap-4 text-xs font-semibold uppercase tracking-[0.3em] opacity-80"
          >
            <span className="h-px w-10 bg-current opacity-60" />
            {eyebrow}
          </motion.span>
          <motion.h1
            {...rise(1)}
            className="mt-5 text-4xl font-semibold leading-[1.05] tracking-tight md:text-6xl"
            style={{ fontFamily: "var(--font-heading)" }}
          >
            {title}
          </motion.h1>
          {children && (
            <motion.div
              {...rise(2)}
              className="mt-5 max-w-xl text-lg leading-8 opacity-85"
            >
              {children}
            </motion.div>
          )}
        </div>
        {aside && <motion.div {...rise(3)}>{aside}</motion.div>}
      </div>
    </motion.header>
  );
}
