"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const KEY = "tema_visit_day";
let countedInMemory = "";

/** True the first time this browser is seen on a given day (Egypt time). Only the date is stored. */
function firstVisitToday() {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
  let counted = countedInMemory;
  try {
    counted = localStorage.getItem(KEY) ?? counted;
    localStorage.setItem(KEY, today);
  } catch {
    /* storage blocked: counted once per page load */
  }
  countedInMemory = today;
  return counted !== today;
}

/** Tells the server about each store page view, for the visitor figures on the admin dashboard. */
export function VisitBeacon() {
  const pathname = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    // Local development must not add to the live figures.
    if (process.env.NODE_ENV === "development") return;
    if (!pathname || pathname.startsWith("/admin") || last.current === pathname || navigator.webdriver) return;
    last.current = pathname;
    void fetch("/api/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newVisitor: firstVisitToday() }),
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  return null;
}
