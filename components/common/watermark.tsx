"use client";

import { useRef } from "react";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";

/** Giant, faint word behind a section heading (same signature as the hero). Drifts sideways as you scroll. Decorative only. */
export function Watermark({
  word,
  className = "",
}: {
  word: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });
  const x = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [90, -90]);

  return (
    <span
      ref={ref}
      aria-hidden
      className={`pointer-events-none absolute select-none whitespace-nowrap ${className}`}
    >
      <motion.span
        className="block font-semibold uppercase leading-none tracking-tighter text-foreground/[0.06]"
        style={{
          x,
          fontFamily: "var(--font-heading)",
          fontSize: "clamp(5rem, 17vw, 15rem)",
        }}
      >
        {word}
      </motion.span>
    </span>
  );
}
