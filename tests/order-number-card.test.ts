// @vitest-environment jsdom
/** The order number card on the confirmation page. The clipboard is mocked. */
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: (p: { href: string; children?: unknown }) => h("a", { href: p.href }, p.children as never) }));

import { OrderNumberCard } from "@/components/orders/order-number-card";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function copyWith(writeText: (v: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const node = document.body.appendChild(document.createElement("div"));
  const root = createRoot(node);
  await act(async () => root.render(h(OrderNumberCard, { number: 1016 })));
  await act(async () => node.querySelector("button")!.click());
  const seen = { button: node.querySelector("button")!.textContent, status: node.querySelector('[role="status"]')!.textContent, link: node.querySelector("a")!.getAttribute("href"), text: node.textContent };
  act(() => root.unmount());
  node.remove();
  return seen;
}

describe("order number card", () => {
  it("copies just the number, says so, and links to tracking", async () => {
    const copied: string[] = [];
    const seen = await copyWith(async (v) => void copied.push(v));
    expect(copied).toEqual(["1016"]);
    expect(seen.button).toContain("Copied");
    expect([seen.status, seen.link]).toEqual(["", "/track"]);
    expect(seen.text).toContain("1016");
  });

  it("explains how to copy by hand when the browser blocks it", async () => {
    const seen = await copyWith(async () => {
      throw new Error("blocked");
    });
    expect(seen.button).toContain("Copy");
    expect(seen.button).not.toContain("Copied");
    expect(seen.status).toContain("Press and hold");
  });
});
