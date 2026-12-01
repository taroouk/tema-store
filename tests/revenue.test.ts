/** Admin money figures count only delivered or paid orders. Pages rendered with mocked, made-up data. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { EARNED_WHERE, isEarned } from "@/lib/orders/revenue";

const env = vi.hoisted(() => {
  // Each total is a different power of ten, so a sum shows exactly which orders were counted.
  const rows: [string, string, number][] = [
    ["PENDING", "UNPAID", 1], // new cash order: no
    ["SHIPPED", "AWAITING_VERIFICATION", 10], // not yet delivered or paid: no
    ["DELIVERED", "UNPAID", 100], // delivered: yes
    ["CONFIRMED", "PAID", 1000], // paid: yes
    ["CANCELLED", "PAID", 10000], // cancelled: no
    ["DELIVERED", "REFUNDED", 100000], // money returned: no
  ];
  return {
    orders: rows.map(([status, paymentStatus, total], i) => ({
      id: `o${i}`, number: i + 1, status, paymentStatus, total, currency: "EGP", createdAt: new Date(), paymentMethod: "COD",
      customerId: "c1", customerName: "Qa", email: null, phone: "01012345678",
    })),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({ default: (p: { children?: unknown }) => h("a", null, p.children as never) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("404"); } }));
vi.mock("@/lib/auth/session", () => ({ requireAdmin: async () => ({ id: "a", name: "Admin", role: "SUPER_ADMIN" }) }));
vi.mock("@/components/admin/form-controls", () => ({ ConfirmButton: () => null, SubmitButton: () => null }));
vi.mock("@/app/admin/(panel)/customers/[id]/actions", () => ({ deleteCustomer: () => {}, saveCustomerNotes: () => {} }));
vi.mock("@/lib/prisma/client", () => {
  const open = () => env.orders.filter((o) => !["CANCELLED", "REFUNDED"].includes(o.status));
  const customer = () => ({ id: "00000000-0000-4000-8000-000000000001", name: "Qa", email: null, phone: "01012345678", notes: null, createdAt: new Date(), orders: env.orders });
  return {
    prisma: {
      order: {
        count: async () => 0,
        // Current period has the orders; the previous one is empty.
        findMany: async (a: { where?: { createdAt?: { lt?: Date } }; take?: number }) => (a.where?.createdAt?.lt ? [] : a.take ? [] : open()),
        groupBy: async () => [],
      },
      orderItem: { groupBy: async () => [], findMany: async () => [] },
      customer: { count: async () => 0, findMany: async () => [customer()], findUnique: async () => customer() },
      productVariant: { findMany: async () => [] },
      siteVisitDay: { findMany: async () => [] },
      product: { count: async () => 0 },
    },
  };
});

import CustomerPage from "@/app/admin/(panel)/customers/[id]/page";
import CustomersPage from "@/app/admin/(panel)/customers/page";
import DashboardPage from "@/app/admin/(panel)/page";
import ReportsPage from "@/app/admin/(panel)/reports/page";

const text = async (element: Promise<unknown>) => renderToStaticMarkup((await element) as never).replace(/<[^>]+>/g, " ");
const params = Promise.resolve({ id: "00000000-0000-4000-8000-000000000001" });

describe("the rule", () => {
  it("counts delivered or paid, never cancelled or refunded", () => {
    expect(env.orders.filter(isEarned).map((o) => o.total)).toEqual([100, 1000]);
  });

  it("the database filter agrees for every status and payment combination", () => {
    for (const status of ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED", "REFUNDED"]) {
      for (const paymentStatus of ["UNPAID", "AWAITING_VERIFICATION", "PAID", "REFUNDED", "FAILED"]) {
        const o = { status, paymentStatus };
        const filtered =
          !(EARNED_WHERE.status.notIn as string[]).includes(status) &&
          paymentStatus !== EARNED_WHERE.paymentStatus.not &&
          EARNED_WHERE.OR.some((c) => Object.entries(c).every(([k, v]) => o[k as keyof typeof o] === v));
        expect(filtered, `${status}/${paymentStatus}`).toBe(isEarned(o));
      }
    }
  });
});

describe("admin pages", () => {
  for (const [name, render] of [
    ["dashboard", () => DashboardPage({ searchParams: Promise.resolve({}) })],
    ["reports", () => ReportsPage({ searchParams: Promise.resolve({}) })],
    ["customer list", () => CustomersPage({ searchParams: Promise.resolve({}) } as never)],
    ["customer page", () => CustomerPage({ params, searchParams: Promise.resolve({}) } as never)],
  ] as const) {
    it(`${name}: money is 1,100 (the delivered and the paid order only)`, async () => {
      const page = await text(render());
      expect(page).toContain("1,100 EGP");
      expect(page).not.toMatch(/1,111 EGP|11,100 EGP|111,111 EGP/);
    });
  }

  it("dashboard: average is over the counted orders, and the order count still shows open ones", async () => {
    const page = await text(DashboardPage({ searchParams: Promise.resolve({}) }));
    expect(page).toContain("550 EGP");
    expect(page).toMatch(/Orders\s+5\s/); // all but the cancelled one
  });
});
