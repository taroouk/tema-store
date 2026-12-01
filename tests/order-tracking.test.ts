// @vitest-environment jsdom
/** Order tracking: what the lookup returns and how each status is shown. Database mocked; made-up data. */
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ wheres: [] as Record<string, unknown>[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("next/image", () => ({ default: (p: { src: string }) => h("img", { src: p.src, alt: "" }) }));
vi.mock("next/link", () => ({ default: (p: { href: string; children?: unknown }) => h("a", { href: p.href }, p.children as never) }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => true }));
vi.mock("@/lib/notify", () => ({ notifyWelcome: async () => {} }));
vi.mock("@/lib/realtime", () => ({ publishAdminEvent: async () => {} }));
vi.mock("@/components/checkout/proof-uploader", () => ({ ProofUploader: () => h("div", null, "PROOF-UPLOADER") }));
vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    order: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        env.wheres.push(where);
        if (where.number !== 1015 || where.phone !== "01012345678") return null;
        return {
          number: 1015, status: "SHIPPED", paymentStatus: "UNPAID", paymentMethod: "COD", createdAt: new Date("2026-01-02T10:00:00Z"),
          subtotal: 650, shippingFee: 100, discount: 0, total: 750, currency: "EGP", internalNote: "PRIVATE-NOTE",
          customerName: "PRIVATE-NAME", shippingAddress: { address: "PRIVATE-STREET", city: "Test City", governorate: "Cairo" },
          items: [{ name: "Hoodie", color: "Default", size: "S", quantity: 1, unitPrice: 650, image: "/a.png", sku: "PRIVATE-SKU" }],
        };
      },
    },
  },
}));

import { TrackForm } from "@/components/forms/track-form";
import { TrackResult } from "@/components/forms/track-result";
import { trackOrder, type TrackedOrder } from "@/lib/forms/actions";

const lookup = (number: string, contact: string) => {
  const f = new FormData();
  f.set("number", number);
  f.set("contact", contact);
  return trackOrder(null, f);
};
beforeEach(() => void (env.wheres.length = 0));

describe("lookup", () => {
  it("finds the order by number and phone, and returns no street address, name or internal data", async () => {
    const r = await lookup("1015", "01012345678");
    expect(r.order).toMatchObject({ number: 1015, status: "SHIPPED", area: "Test City, Cairo", subtotal: 650, shippingFee: 100, total: 750 });
    expect(r.order!.items[0]).toEqual({ name: "Hoodie", color: "Default", size: "S", quantity: 1, unitPrice: 650, image: "/a.png" });
    expect(JSON.stringify(r)).not.toContain("PRIVATE");
  });

  it("accepts Arabic and Persian digits, a leading # and +20", async () => {
    for (const [number, contact] of [["#١٠١٥", "٠١٠١٢٣٤٥٦٧٨"], [" ۱۰۱۵ ", "+20 101 234 5678"]]) {
      expect((await lookup(number, contact)).order?.number, number).toBe(1015);
    }
  });

  it("gives the same answer for a wrong number and a wrong phone", async () => {
    const wrongNumber = await lookup("1016", "01012345678");
    const wrongPhone = await lookup("1015", "01112345678");
    expect(wrongNumber.error).toBe(wrongPhone.error);
    expect(wrongNumber.order ?? wrongPhone.order).toBeUndefined();
  });
});

describe("tracking form", () => {
  it("keeps the details after a lookup, so Refresh status asks again", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const node = document.body.appendChild(document.createElement("div"));
    const root = createRoot(node);
    await act(async () => root.render(h(TrackForm)));
    const field = (name: string) => node.querySelector(`input[name="${name}"]`) as HTMLInputElement;
    const send = async () => {
      await act(async () => node.querySelector("form")!.requestSubmit());
      await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    };
    field("number").value = "1015";
    field("contact").value = "01012345678";
    await send();
    expect([field("number").value, field("contact").value]).toEqual(["1015", "01012345678"]);
    expect(node.querySelector("button")!.textContent).toBe("Refresh status");
    await send();
    expect(env.wheres).toHaveLength(2);
    act(() => root.unmount());
    node.remove();
  });
});

describe("result view", () => {
  const base: TrackedOrder = {
    number: 1015, status: "PENDING", paymentStatus: "UNPAID", paymentMethod: "COD", contact: "01012345678", createdAt: "2026-01-02T10:00:00Z",
    subtotal: 650, shippingFee: 100, discount: 0, total: 750, currency: "EGP", area: "Test City, Cairo",
    items: [{ name: "Hoodie", color: "Default", size: "S", quantity: 2, unitPrice: 325, image: null }],
  };
  const view = (over: Partial<TrackedOrder> = {}) => {
    const node = document.createElement("div");
    node.innerHTML = renderToStaticMarkup(h(TrackResult, { order: { ...base, ...over } }));
    return { node, text: node.textContent!, states: [...node.querySelectorAll("li[data-state]")].map((li) => li.getAttribute("data-state")![0]).join("") };
  };

  it("marks finished, current and upcoming stages", () => {
    expect(view().states).toBe("cuuuu");
    expect(view({ status: "PROCESSING" }).states).toBe("ddcuu");
    expect(view({ status: "SHIPPED" }).states).toBe("dddcu");
    expect(view({ status: "DELIVERED" }).states).toBe("ddddd");
  });

  for (const status of ["CANCELLED", "REFUNDED"]) {
    it(`${status}: no progress line and no payment upload`, () => {
      const v = view({ status, paymentMethod: "INSTAPAY" });
      expect(v.states).toBe("");
      expect(v.text).toContain(status === "CANCELLED" ? "الطلب اتلغى" : "تم استرداد المبلغ");
      expect(v.text).not.toContain("PROOF-UPLOADER");
    });
  }

  it("offers the screenshot upload only for an unsettled transfer", () => {
    expect(view({ paymentMethod: "WALLET" }).text).toContain("PROOF-UPLOADER");
    expect(view({ paymentMethod: "WALLET", paymentStatus: "PAID" }).text).not.toContain("PROOF-UPLOADER");
    expect(view().text).not.toContain("PROOF-UPLOADER");
  });

  it("shows line totals and hides a zero discount", () => {
    expect(view().text).toContain("EGP 650");
    expect(view().text).not.toContain("Discount");
    expect(view({ discount: 50 }).text).toContain("-EGP 50");
  });
});
