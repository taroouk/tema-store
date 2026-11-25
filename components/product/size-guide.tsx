"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { SIZE_CHARTS, type Lang, type SizeChartId } from "@/lib/size-charts";

interface SizeGuideProps {
  /** Chart shown when the guide opens. */
  chart: SizeChartId;
}

const COPY = {
  en: {
    title: "Size Guide",
    intro:
      "Weight is approximate, in kilograms (kg). All other measurements are in centimeters (cm). If you are between sizes, we recommend sizing up.",
    size: "Size",
    weight: "Approx. weight (kg)",
    from: "From",
    to: "To",
    cm: "cm",
    categories: "Size chart category",
    swipe: "Swipe sideways to see all measurements.",
    close: "Close",
  },
  ar: {
    title: "دليل المقاسات",
    intro:
      "الوزن تقريبي بالكيلوجرام (كجم)، وباقي القياسات بالسنتيمتر (سم). إذا كنت بين مقاسين، ننصحك باختيار المقاس الأكبر.",
    size: "المقاس",
    weight: "الوزن تقريباً (كجم)",
    from: "من",
    to: "إلى",
    cm: "سم",
    categories: "فئة جدول المقاسات",
    swipe: "اسحب أفقياً لعرض كل القياسات.",
    close: "إغلاق",
  },
} satisfies Record<Lang, Record<string, string>>;

const LANGS: { id: Lang; label: string }[] = [
  { id: "en", label: "English" },
  { id: "ar", label: "العربية" },
];

export function SizeGuide({ chart }: SizeGuideProps) {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<Lang>("en");
  const [active, setActive] = useState<SizeChartId>(chart);
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const t = COPY[lang];
  const current = SIZE_CHARTS.find((c) => c.id === active) ?? SIZE_CHARTS[0];

  useEffect(() => {
    if (!open) return;

    const trigger = triggerRef.current;
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      trigger?.focus();
    };
  }, [open]);

  // Arrow keys move between tabs; "next" is to the left in Arabic.
  const onTabKey = (event: React.KeyboardEvent, index: number) => {
    const forward = lang === "ar" ? "ArrowLeft" : "ArrowRight";
    const back = lang === "ar" ? "ArrowRight" : "ArrowLeft";
    if (event.key !== forward && event.key !== back) return;
    event.preventDefault();
    const next = (index + (event.key === forward ? 1 : -1) + SIZE_CHARTS.length) % SIZE_CHARTS.length;
    setActive(SIZE_CHARTS[next].id);
    tabRefs.current[next]?.focus();
  };

  const headCell = "border-neutral-200 px-3 py-3 text-center font-semibold";
  const cell = "border-t border-neutral-200 px-3 py-3 text-center tabular-nums whitespace-nowrap";
  // The size column stays visible while the table scrolls sideways on small screens.
  const sticky = "sticky start-0 z-10 border-e";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setActive(chart);
          setOpen(true);
        }}
        aria-haspopup="dialog"
        className="text-sm font-medium uppercase tracking-[0.18em] text-neutral-500 underline underline-offset-4 transition hover:text-foreground"
      >
        Size Guide
      </button>

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-title`}
            dir={lang === "ar" ? "rtl" : "ltr"}
            lang={lang}
          >
            <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />

            <div className="relative z-10 max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-surface p-5 shadow-xl sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <h2
                  id={`${id}-title`}
                  className="text-2xl font-semibold"
                  style={lang === "en" ? { fontFamily: "var(--font-heading)" } : undefined}
                >
                  {t.title}
                </h2>

                <button
                  ref={closeRef}
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={t.close}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-neutral-200 transition hover:border-foreground"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="mt-3 flex w-fit rounded-full border border-neutral-200 p-1" dir="ltr">
                {LANGS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    lang={l.id}
                    aria-pressed={lang === l.id}
                    onClick={() => setLang(l.id)}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                      lang === l.id ? "bg-foreground text-background" : "text-neutral-500 hover:text-foreground"
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>

              <p className="mt-4 text-sm leading-6 text-neutral-500">{t.intro}</p>

              <div role="tablist" aria-label={t.categories} className="mt-5 grid grid-cols-3 gap-1 rounded-2xl bg-neutral-100 p-1">
                {SIZE_CHARTS.map((c, index) => (
                  <button
                    key={c.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`${id}-tab-${c.id}`}
                    aria-selected={active === c.id}
                    aria-controls={`${id}-panel`}
                    tabIndex={active === c.id ? 0 : -1}
                    onClick={() => setActive(c.id)}
                    onKeyDown={(event) => onTabKey(event, index)}
                    className={`rounded-xl px-2 py-2.5 text-xs font-semibold leading-snug transition duration-200 sm:text-sm ${
                      active === c.id ? "bg-foreground text-background shadow-sm" : "text-neutral-600 hover:text-foreground"
                    }`}
                  >
                    {c.label[lang]}
                  </button>
                ))}
              </div>

              <div
                key={current.id}
                role="tabpanel"
                id={`${id}-panel`}
                aria-labelledby={`${id}-tab-${current.id}`}
                className="animate-page-in mt-4"
              >
                <p className="mb-3 text-sm font-medium">
                  {current.label[lang]} · {current.audience[lang]}
                </p>

                <div
                  className="overflow-x-auto rounded-2xl border border-neutral-200"
                  role="region"
                  aria-label={current.label[lang]}
                  tabIndex={0}
                >
                  <table className="w-full min-w-[540px] border-separate border-spacing-0 text-sm">
                    <thead className="bg-neutral-100 text-xs text-neutral-700">
                      <tr>
                        <th scope="col" rowSpan={2} className={`${headCell} ${sticky} bg-neutral-100`}>
                          {t.size}
                        </th>
                        <th scope="colgroup" colSpan={2} className={`${headCell} border-b`}>
                          {t.weight}
                        </th>
                        {current.columns.map((column) => (
                          <th key={column.en} scope="col" rowSpan={2} className={`${headCell} border-s`}>
                            {column[lang]}
                            <span className="block font-normal text-neutral-500">({t.cm})</span>
                          </th>
                        ))}
                      </tr>
                      <tr>
                        <th scope="col" className={headCell}>{t.from}</th>
                        <th scope="col" className={`${headCell} border-s`}>{t.to}</th>
                      </tr>
                    </thead>

                    <tbody>
                      {current.rows.map(([size, ...values], index) => {
                        const stripe = index % 2 === 0 ? "bg-surface" : "bg-neutral-50";
                        return (
                          <tr key={size} className={stripe}>
                            <th scope="row" className={`${cell} ${sticky} ${stripe} font-semibold`}>
                              <span dir="ltr">{size}</span>
                            </th>
                            {values.map((value, i) => (
                              // dir="ltr" keeps ranges like "38 - 36" in their printed order in Arabic.
                              <td key={i} className={`${cell} text-neutral-700`}>
                                <span dir="ltr">{value}</span>
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <p className="mt-2 text-xs text-neutral-500 sm:hidden">{t.swipe}</p>
              </div>

              <Button type="button" variant="outline" className="mt-6 w-full" onClick={() => setOpen(false)}>
                {t.close}
              </Button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
