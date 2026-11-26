// @vitest-environment jsdom
/** Client-side regression tests in a simulated browser (jsdom). Server actions, storage and toasts are mocked. */
import { act, createElement as h, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  toasts: [] as string[],
  place: null as unknown as (input: Record<string, unknown>) => Promise<unknown>,
  placed: [] as Record<string, unknown>[],
  coupon: null as unknown as () => Promise<unknown>,
  cleared: 0,
  pushed: [] as string[],
  ticket: null as unknown as () => Promise<unknown>,
  setStock: null as unknown as (...a: unknown[]) => Promise<unknown>,
  uploads: [] as string[],
}));
const none = vi.hoisted(() => () => null);
const box = vi.hoisted(() => ({ children }: { children?: unknown }) => (children ?? null) as never);

vi.mock("sonner", () => ({ toast: { error: (m: string) => env.toasts.push(m), success: (m: string) => env.toasts.push(m) } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: (u: string) => env.pushed.push(u) }) }));
vi.mock("next/image", () => ({ default: none }));
vi.mock("next/link", () => ({ default: box }));
vi.mock("@/components/common/container", () => ({ Container: box }));
vi.mock("@/components/admin/form-controls", () => ({ SubmitButton: none }));
vi.mock("@/components/checkout/payment-instructions", () => ({ PaymentInstructions: none }));
vi.mock("@/app/checkout/actions", () => ({
  placeOrder: (input: Record<string, unknown>) => (env.placed.push(input), env.place(input)),
  validateCoupon: () => env.coupon(),
}));
vi.mock("@/app/checkout/payment-actions", () => ({ createProofTicket: () => env.ticket(), attachPaymentProof: async () => ({ ok: true }) }));
vi.mock("@/app/admin/(panel)/uploads/actions", () => ({ createUploadTicket: () => env.ticket() }));
vi.mock("@/app/admin/(panel)/inventory/actions", () => ({ setVariantStock: (...a: unknown[]) => env.setStock(...a) }));
vi.mock("@/lib/compress-image", () => ({ compressImage: async (f: File) => f }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ storage: { from: () => ({ uploadToSignedUrl: async (p: string) => (env.uploads.push(p), { error: null }) }) } }),
}));
const cart = vi.hoisted(() => ({ items: [{ productId: "p1", colorId: "black", size: "M", quantity: 1 }] }));
vi.mock("@/stores/cart-store", () => ({
  useCartStore: (pick: (s: unknown) => unknown) => pick({ items: cart.items, increase: none, decrease: none, clear: () => env.cleared++ }),
}));
vi.mock("@/components/catalog/catalog-provider", () => ({
  useCatalog: () => [],
  usePricing: () => ({ standardShippingFee: 80, freeShippingThreshold: 1500 }),
  usePayments: () => ({ cod: true, instapay: { enabled: false }, wallet: { enabled: false }, instructions: "" }),
}));
vi.mock("@/lib/cart-totals", () => ({
  getCartTotals: () => ({ items: [{ productId: "p1", quantity: 1, size: "M", colorId: "black", product: { name: "x", images: [], colors: [], price: 1 } }], subtotal: 500, count: 1 }),
}));
vi.mock("@/lib/meta-events", () => ({ trackInitiateCheckout: none, trackPurchase: none }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import AdminError from "@/app/admin/(panel)/error";
import { InventoryBoard } from "@/app/admin/(panel)/inventory/inventory-board";
import CheckoutPage from "@/app/checkout/page";
import { ImageField } from "@/components/admin/image-field";
import { ProofUploader } from "@/components/checkout/proof-uploader";

const cleanups: (() => void)[] = [];
async function mount(element: ReactElement) {
  const node = document.body.appendChild(document.createElement("div"));
  const root = createRoot(node);
  await act(async () => root.render(element));
  cleanups.push(() => {
    act(() => root.unmount());
    node.remove();
  });
  return node;
}
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
const submit = async (node: HTMLElement) => {
  await act(async () => void node.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  await settle();
};
const chooseFile = async (node: HTMLElement) => {
  const input = node.querySelector('input[type="file"]') as HTMLInputElement;
  Object.defineProperty(input, "files", { configurable: true, value: [new File(["x"], "a.png", { type: "image/png" })] });
  await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
  await settle();
};

const storage = new Map<string, string>();
beforeEach(() => {
  env.toasts.length = env.placed.length = env.pushed.length = env.uploads.length = 0;
  env.cleared = 0;
  storage.clear();
  const fake = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v), removeItem: (k: string) => void storage.delete(k) };
  vi.stubGlobal("localStorage", fake);
});
afterEach(() => {
  cleanups.splice(0).forEach((c) => c());
});

describe("H4: checkout page", () => {
  it("lost reply: stays on the form, keeps cart and key, and the retry sends the same key", async () => {
    env.place = async () => {
      throw new Error("network");
    };
    const node = await mount(h(CheckoutPage));
    await submit(node);
    expect(env.toasts.at(-1)).toMatch(/couldn't confirm.*won't create a second order.*don't send it again/);
    expect([node.querySelector("form") !== null, env.cleared, env.pushed]).toEqual([true, 0, []]);

    env.place = async () => ({ ok: true, orderNumber: 5, email: null, method: "cod", total: 580, confirmUrl: "/order/5?t=x" });
    await submit(node);
    const keys = env.placed.map((p) => p.attemptKey);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
    expect([env.cleared, env.pushed]).toEqual([1, ["/order/5?t=x"]]);
    expect(storage.has("tema_checkout_attempt")).toBe(false);
  });

  it("keeps the key after an ordinary failure, and starts a new one only when told to", async () => {
    const replies = [{ ok: false, error: "out of stock" }, { ok: false, error: "already received", newAttempt: true }, { ok: false, error: "x" }];
    env.place = async () => replies[env.placed.length - 1];
    const node = await mount(h(CheckoutPage));
    for (let i = 0; i < 3; i++) await submit(node);
    const [a, b, c] = env.placed.map((p) => p.attemptKey);
    expect(b).toBe(a);
    expect(c).not.toBe(b);
    expect(env.cleared).toBe(0);
  });

  it("M6: a failed coupon check shows a message instead of crashing", async () => {
    env.coupon = async () => {
      throw new Error("network");
    };
    const node = await mount(h(CheckoutPage));
    const input = [...node.querySelectorAll("input")].find((i) => /coupon|promo|code/i.test(`${i.placeholder} ${i.getAttribute("aria-label")}`))!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setValue.call(input, "SAVE");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const apply = node.querySelector('button[aria-label="Apply coupon"]') as HTMLButtonElement;
    await act(async () => apply.click());
    await settle();
    expect(env.toasts).toContain("We couldn't check that coupon right now. Please try again.");
  });
});

describe("M5 and M8: upload screens", () => {
  it("a thrown server error is not shown to the customer", async () => {
    env.ticket = async () => {
      throw new Error("An error occurred in the Server Components render. LEAKHOST");
    };
    const node = await mount(h(ProofUploader, { number: 1, contact: "x" }));
    await chooseFile(node);
    expect(node.querySelector('[role="alert"]')!.textContent).toBe("Upload failed. Please try again.");
  });

  it("a message meant for the customer is still shown", async () => {
    env.ticket = async () => ({ ok: false, error: "The image must be 5 MB or smaller." });
    const node = await mount(h(ProofUploader, { number: 1, contact: "x" }));
    await chooseFile(node);
    expect(node.querySelector('[role="alert"]')!.textContent).toBe("The image must be 5 MB or smaller.");
  });

  it("the admin photo field reports a failed upload", async () => {
    env.ticket = async () => {
      throw new Error("down");
    };
    const node = await mount(h(ImageField, { name: "image" }));
    await chooseFile(node);
    expect(env.toasts).toEqual(["Upload failed. Please try again."]);
    expect(env.uploads).toEqual([]);
  });
});

describe("H5: inventory board", () => {
  const products = [{ id: "p1", name: "Hoodie", image: null, category: "Men", published: true, variants: [{ id: "v1", size: "M", sku: "H-M", stock: 10, lowStockAt: 5, closed: false }] }];
  const edit = async (node: HTMLElement, value: string) => {
    const input = node.querySelector('input[aria-label="Stock for size M"]') as HTMLInputElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      input.focus();
      setValue.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => input.blur());
    await settle();
    return input;
  };

  it("sends the number it was showing, and on a conflict displays the current one", async () => {
    const calls: unknown[][] = [];
    env.setStock = async (...a) => (calls.push(a), { ok: false, current: 7 });
    const node = await mount(h(InventoryBoard, { products }));
    const input = await edit(node, "12");
    expect(calls).toEqual([["v1", 12, 10]]);
    expect(input.value).toBe("7");
    expect(env.toasts.at(-1)).toMatch(/stock changed to 7/);
    await edit(node, "9");
    expect(calls[1]).toEqual(["v1", 9, 7]);
  });
});

describe("admin error screen", () => {
  it("'Try again' re-fetches with retry()", async () => {
    let retried = 0;
    const node = await mount(h(AdminError, { error: new Error("x"), retry: () => retried++ }));
    await act(async () => node.querySelector("button")!.click());
    expect(retried).toBe(1);
  });
});
