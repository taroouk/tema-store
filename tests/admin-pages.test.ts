/** Renders two admin pages with mocked data: the stock form's "seen" values and the confirm button. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ orderStatus: "PENDING", note: "old" }));
const box = vi.hoisted(() => ({ children }: { children?: unknown }) => (children ?? null) as never);
const none = vi.hoisted(() => () => null);

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("404"); } }));
vi.mock("@/lib/auth/session", () => ({ requireAdmin: async () => ({ id: "a", role: "SUPER_ADMIN" }) }));
vi.mock("@/lib/orders/payment-proof", () => ({ loadPaymentProof: async () => ({ state: "none" }) }));
vi.mock("@/app/admin/(panel)/orders/actions", () => ({ confirmPayment: () => {}, deleteOrder: () => {}, rejectPayment: () => {}, updateOrder: () => {} }));
vi.mock("@/app/admin/(panel)/products/actions", () => ({ archiveProduct: () => {}, deleteProductPermanently: () => {}, deleteVariant: () => {}, duplicateProduct: () => {}, restoreProduct: () => {}, updateProduct: () => {}, updateStock: () => {} }));
vi.mock("@/app/admin/(panel)/products/product-form", () => ({ ProductForm: none }));
vi.mock("@/components/admin/print-button", () => ({ PrintButton: none }));
vi.mock("@/components/admin/form-controls", () => ({ SubmitButton: ({ children }: { children?: unknown }) => h("button", null, children as never), ConfirmButton: box, TypedConfirmButton: box }));
vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    order: {
      findUnique: async () => ({
        id: "00000000-0000-4000-8000-000000000001", number: 1, status: env.orderStatus, paymentStatus: "AWAITING_VERIFICATION", paymentMethod: "INSTAPAY",
        createdAt: new Date(0), updatedAt: new Date("2026-01-02T03:04:05.678Z"), subtotal: 1, shippingFee: 0, discount: 0, total: 1, currency: "EGP",
        shippingAddress: {}, items: [], customerName: "C", email: null, phone: "01012345678", notes: null, internalNote: env.note, paymentSender: null, paymentReference: null, paymentProof: null,
      }),
    },
    auditLog: { findMany: async () => [] },
    category: { findMany: async () => [] },
    product: {
      findUnique: async () => ({
        id: "p1", name: "Hoodie", slug: "h", description: "d", price: 1, status: "ACTIVE", categoryId: "c", featured: false, deletedAt: null, badge: null,
        images: [], variants: [{ id: "v1", sku: "S1", size: "M", stock: 7, lowStockAt: 5, colorName: "Black", colorHex: "#000", position: 0 }],
      }),
      count: async () => 1,
    },
  },
}));

import OrderPage from "@/app/admin/(panel)/orders/[id]/page";
import ProductPage from "@/app/admin/(panel)/products/[id]/page";

const render = async (element: Promise<unknown>) => renderToStaticMarkup((await element) as never);
const orderPage = () => render(OrderPage({ params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000001" }) }));

describe("order page", () => {
  it("shows the confirm button only for a pending order", async () => {
    env.orderStatus = "PENDING";
    expect(await orderPage()).toContain("Confirm payment received");
    env.orderStatus = "SHIPPED";
    const html = await orderPage();
    expect(html).not.toContain("Confirm payment received");
    expect(html).toContain("use Payment status under Fulfilment");
  });
  it("sends the loaded status and version with the form", async () => {
    env.orderStatus = "PENDING";
    const html = await orderPage();
    expect(html).toContain('name="expectedStatus" value="PENDING"');
    expect(html).toContain('name="expectedUpdatedAt" value="2026-01-02T03:04:05.678Z"');
  });
});

describe("product page (H5)", () => {
  it("sends the stock number each input was loaded with", async () => {
    const html = await render(ProductPage({ params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000002" }), searchParams: Promise.resolve({}) } as never));
    expect(html).toContain('name="was_v1" value="7"');
    expect(html).toContain('name="stock_v1"');
  });
});
