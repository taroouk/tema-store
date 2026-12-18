"use client";

import {
  Check,
  ClipboardCheck,
  Home,
  PackageCheck,
  PackageOpen,
  Truck,
  XCircle,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { ProofUploader } from "@/components/checkout/proof-uploader";
import type { TrackedOrder } from "@/lib/forms/actions";

/** The stages an order moves through, in order. Only the current status is stored, so no stage dates are shown. */
const STAGES = [
  {
    status: "PENDING",
    icon: ClipboardCheck,
    en: "Order received",
    ar: "استلمنا طلبك",
    note: "We have your order and will confirm it.",
    noteAr: "طلبك وصلنا وهنأكده.",
  },
  {
    status: "CONFIRMED",
    icon: PackageCheck,
    en: "Confirmed",
    ar: "تم تأكيد الطلب",
    note: "Your order is confirmed.",
    noteAr: "طلبك اتأكد.",
  },
  {
    status: "PROCESSING",
    icon: PackageOpen,
    en: "Being prepared",
    ar: "بيتجهز",
    note: "We are preparing your pieces.",
    noteAr: "بنجهز طلبك.",
  },
  {
    status: "SHIPPED",
    icon: Truck,
    en: "On its way",
    ar: "في الطريق ليك",
    note: "Your order has been sent out. Keep your phone close.",
    noteAr: "طلبك خرج للشحن. خلي موبايلك جنبك.",
  },
  {
    status: "DELIVERED",
    icon: Home,
    en: "Delivered",
    ar: "تم التوصيل",
    note: "Your order has been delivered.",
    noteAr: "طلبك اتسلم.",
  },
] as const;

const CLOSED: Record<
  string,
  { en: string; ar: string; note: string; noteAr: string }
> = {
  CANCELLED: {
    en: "Cancelled",
    ar: "الطلب اتلغى",
    note: "This order was cancelled. If you didn't ask for that, or you already paid, contact us.",
    noteAr: "الطلب ده اتلغى. لو ما طلبتش الإلغاء أو كنت دفعت، كلمنا.",
  },
  REFUNDED: {
    en: "Refunded",
    ar: "تم استرداد المبلغ",
    note: "This order was refunded. Contact us if you have a question.",
    noteAr: "المبلغ اترد للطلب ده. لو عندك سؤال كلمنا.",
  },
};

const PAYMENT: Record<string, string> = {
  UNPAID: "Not paid yet",
  AWAITING_VERIFICATION: "Awaiting our confirmation",
  PAID: "Paid",
  REFUNDED: "Refunded",
  FAILED: "We couldn't verify your payment. Please contact us",
};
const METHOD: Record<string, string> = {
  COD: "Cash on delivery",
  INSTAPAY: "InstaPay",
  WALLET: "Mobile wallet",
  CARD: "Card",
};

const Arabic = ({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <span dir="rtl" lang="ar" className={`block text-right ${className}`}>
    {children}
  </span>
);

export function TrackResult({ order }: { order: TrackedOrder }) {
  const current = STAGES.findIndex((s) => s.status === order.status);
  const closed = CLOSED[order.status];
  const headline = closed ??
    STAGES[current] ?? { en: order.status, ar: "", note: "", noteAr: "" };
  const money = (n: number) => `${order.currency} ${n.toLocaleString("en-US")}`;
  const transfer =
    order.paymentMethod === "INSTAPAY" || order.paymentMethod === "WALLET";
  const needsProof =
    transfer && !["PAID", "REFUNDED"].includes(order.paymentStatus) && !closed;
  const payment =
    order.paymentMethod === "COD" && order.paymentStatus === "UNPAID"
      ? "Pay when you receive it"
      : (PAYMENT[order.paymentStatus] ?? order.paymentStatus);

  return (
    <div className="overflow-hidden rounded-3xl border border-neutral-200">
      <header
        className={`p-6 sm:p-8 ${closed ? "bg-red-50" : "bg-neutral-100"}`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs uppercase tracking-[0.2em] text-neutral-600">
          <p className="font-semibold">Order #{order.number}</p>
          <p>
            Placed{" "}
            {new Date(order.createdAt).toLocaleDateString("en-GB", {
              dateStyle: "long",
              timeZone: "Africa/Cairo",
            })}
          </p>
        </div>
        <h2
          className="mt-4 flex items-center gap-3 text-3xl sm:text-4xl"
          style={{ fontFamily: "var(--font-heading)" }}
        >
          {closed && <XCircle className="shrink-0 text-red-600" aria-hidden />}
          {headline.en}
        </h2>
        <Arabic className="mt-1 text-lg font-medium">{headline.ar}</Arabic>
        <p className="mt-3 text-sm leading-6 text-neutral-600">
          {headline.note}
        </p>
        <Arabic className="text-sm leading-6 text-neutral-600">
          {headline.noteAr}
        </Arabic>
      </header>

      <div className="space-y-8 p-6 sm:p-8">
        {current >= 0 && (
          <ol aria-label="Order progress">
            {STAGES.map((stage, i) => {
              // A delivered order has nothing left in progress, so its last stage is ticked too.
              const done = i < current || order.status === "DELIVERED";
              const active = i === current && !done;
              const Icon = done ? Check : stage.icon;
              return (
                <li
                  key={stage.status}
                  aria-current={i === current ? "step" : undefined}
                  data-state={done ? "done" : active ? "current" : "upcoming"}
                  className="relative flex gap-4 pb-6 last:pb-0"
                >
                  {i < STAGES.length - 1 && (
                    <span
                      aria-hidden
                      className={`absolute left-5 top-10 h-[calc(100%-2.5rem)] w-px ${i < current ? "bg-foreground" : "bg-neutral-200"}`}
                    />
                  )}
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border ${done ? "border-foreground bg-foreground text-background" : active ? "border-foreground ring-4 ring-neutral-200" : "border-neutral-200 text-neutral-400"}`}
                  >
                    <Icon size={18} aria-hidden />
                  </span>
                  <span className="flex min-h-10 flex-1 flex-wrap items-center justify-between gap-x-3">
                    <span
                      className={`text-sm ${done || active ? "font-semibold" : "text-neutral-500"}`}
                    >
                      {stage.en}
                      <span className="sr-only">
                        {done
                          ? " (done)"
                          : active
                            ? " (current)"
                            : " (not yet)"}
                      </span>
                    </span>
                    <span
                      dir="rtl"
                      lang="ar"
                      className={`text-sm ${done || active ? "" : "text-neutral-500"}`}
                    >
                      {stage.ar}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
        )}

        <dl className="grid grid-cols-1 gap-4 rounded-2xl border border-neutral-200 p-5 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-neutral-500">Payment method</dt>
            <dd className="mt-1 font-medium">
              {METHOD[order.paymentMethod] ?? order.paymentMethod}
            </dd>
          </div>
          <div>
            <dt className="text-neutral-500">Payment</dt>
            <dd className="mt-1 font-medium">{payment}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">Delivery area</dt>
            <dd className="mt-1 font-medium">{order.area || "—"}</dd>
          </div>
        </dl>

        {needsProof && (
          <ProofUploader
            number={order.number}
            contact={order.contact}
            compact
          />
        )}

        <div>
          <h3 className="text-sm font-semibold uppercase tracking-[0.18em]">
            Your items
          </h3>
          <ul className="mt-3 divide-y divide-neutral-200 border-y border-neutral-200 text-sm">
            {order.items.map((item, n) => (
              <li key={n} className="flex items-center gap-4 py-4">
                <span className="relative h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-neutral-100">
                  {item.image && (
                    <Image
                      src={item.image}
                      alt=""
                      fill
                      sizes="64px"
                      className="object-contain"
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{item.name}</span>
                  <span className="block text-neutral-500">
                    {item.color !== "Default" && `${item.color} · `}Size{" "}
                    {item.size} · Qty {item.quantity}
                  </span>
                </span>
                <span className="whitespace-nowrap font-medium">
                  {money(item.unitPrice * item.quantity)}
                </span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-neutral-500">Subtotal</dt>
              <dd>{money(order.subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-neutral-500">Shipping</dt>
              <dd>{money(order.shippingFee)}</dd>
            </div>
            {order.discount > 0 && (
              <div className="flex justify-between">
                <dt className="text-neutral-500">Discount</dt>
                <dd>-{money(order.discount)}</dd>
              </div>
            )}
            <div className="flex justify-between border-t border-neutral-200 pt-3 text-base font-semibold">
              <dt>Total</dt>
              <dd>{money(order.total)}</dd>
            </div>
          </dl>
        </div>

        <p className="text-sm text-neutral-600">
          Question about this order?{" "}
          <Link
            href="/contact"
            className="font-medium text-foreground underline underline-offset-4"
          >
            Contact us
          </Link>{" "}
          and mention order #{order.number}.
        </p>
      </div>
    </div>
  );
}
