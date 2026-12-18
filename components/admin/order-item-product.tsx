"use client";

import { ExternalLink, Pencil, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

export interface ProductPreview {
  id: string;
  name: string;
  slug: string;
  description: string;
  material: string | null;
  careInstructions: string | null;
  category: string;
  status: string;
  archived: boolean;
  price: number;
  compareAtPrice: number | null;
  currency: string;
  images: { url: string; alt: string }[];
  variants: { colorName: string; colorHex: string; size: string; stock: number; closed: boolean }[];
}

export interface OrderedLine {
  name: string;
  image: string | null;
  sku: string;
  color: string;
  size: string;
  quantity: number;
  unitPrice: number;
  currency: string;
}

const fmt = (n: number, c: string) => `${n.toLocaleString("en-US")} ${c}`;

/** Product name in the order table; opens a read-only product preview in a dialog. */
export function OrderItemProduct({ line, product }: { line: OrderedLine; product: ProductPreview | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [active, setActive] = useState(0);

  const thumb = line.image ?? product?.images[0]?.url ?? null;
  const gallery = product?.images ?? (line.image ? [{ url: line.image, alt: line.name }] : []);

  // Group variants by colour for the stock grid.
  const colors = new Map<string, { hex: string; sizes: ProductPreview["variants"] }>();
  for (const v of product?.variants ?? []) {
    const c = colors.get(v.colorName) ?? { hex: v.colorHex, sizes: [] };
    c.sizes.push(v);
    colors.set(v.colorName, c);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => { setActive(0); dialog.current?.showModal(); }}
        className="flex items-center gap-3 text-left hover:underline underline-offset-4"
      >
        {thumb && /* eslint-disable-next-line @next/next/no-img-element */ <img src={thumb} alt="" className="h-10 w-10 rounded-md object-cover" />}
        <span>{line.name}</span>
      </button>

      <dialog
        ref={dialog}
        onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}
        className="m-auto max-h-[90vh] w-[min(94vw,52rem)] overflow-hidden rounded-2xl border border-neutral-200 bg-white p-0 text-neutral-900 shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
      >
        <div className="flex max-h-[90vh] flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-6 py-4">
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wide text-neutral-500">{product?.category ?? "Product"}</p>
              <h2 className="truncate text-lg font-semibold">{product?.name ?? line.name}</h2>
            </div>
            <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100">
              <X size={18} />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 overflow-y-auto p-6 md:grid-cols-[minmax(0,20rem)_1fr]">
            <div>
              <div className="aspect-[4/5] overflow-hidden rounded-xl bg-neutral-100">
                {gallery[active] && /* eslint-disable-next-line @next/next/no-img-element */ <img src={gallery[active].url} alt={gallery[active].alt} className="h-full w-full object-cover" />}
              </div>
              {gallery.length > 1 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {gallery.map((g, i) => (
                    <button key={g.url} type="button" onClick={() => setActive(i)} className={`h-14 w-14 overflow-hidden rounded-md border-2 ${i === active ? "border-neutral-900" : "border-transparent opacity-70 hover:opacity-100"}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={g.url} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-5 text-sm">
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">In this order</p>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                  <div><dt className="text-neutral-500">Size</dt><dd className="font-medium">{line.size}</dd></div>
                  <div><dt className="text-neutral-500">Colour</dt><dd className="font-medium">{line.color || "—"}</dd></div>
                  <div><dt className="text-neutral-500">Qty</dt><dd className="font-medium">{line.quantity}</dd></div>
                  <div><dt className="text-neutral-500">Unit price</dt><dd className="font-medium">{fmt(line.unitPrice, line.currency)}</dd></div>
                </dl>
                <p className="mt-2 font-mono text-xs text-neutral-500">SKU {line.sku}</p>
              </div>

              {product ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xl font-semibold">{fmt(product.price, product.currency)}</span>
                    {product.compareAtPrice && <span className="text-neutral-400 line-through">{fmt(product.compareAtPrice, product.currency)}</span>}
                    <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium capitalize">{product.archived ? "archived" : product.status.toLowerCase()}</span>
                  </div>
                  {product.description && <p className="whitespace-pre-line leading-relaxed text-neutral-700">{product.description}</p>}
                  {(product.material || product.careInstructions) && (
                    <dl className="space-y-2">
                      {product.material && <div><dt className="text-neutral-500">Material</dt><dd>{product.material}</dd></div>}
                      {product.careInstructions && <div><dt className="text-neutral-500">Care</dt><dd>{product.careInstructions}</dd></div>}
                    </dl>
                  )}
                  {colors.size > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Stock</p>
                      <div className="space-y-2">
                        {[...colors].map(([name, c]) => (
                          <div key={name} className="flex flex-wrap items-center gap-2">
                            <span className="flex w-24 items-center gap-2"><i className="h-3.5 w-3.5 rounded-full border border-neutral-300" style={{ background: c.hex }} />{name}</span>
                            {c.sizes.map((v) => (
                              <span key={v.size} className={`rounded-md border px-2 py-0.5 text-xs ${v.closed || v.stock <= 0 ? "border-red-200 bg-red-50 text-red-700" : "border-neutral-200"}`}>
                                {v.size}: {v.closed ? "closed" : v.stock}
                              </span>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <p className="rounded-lg bg-amber-50 p-3 text-amber-800">This product has been deleted from the catalogue. Only the details saved with the order are shown.</p>
              )}
            </div>
          </div>

          {product && (
            <div className="flex justify-end gap-2 border-t border-neutral-200 bg-neutral-50 px-6 py-3">
              {!product.archived && product.status === "ACTIVE" && (
                <Link href={`/products/${product.slug}`} target="_blank" className="inline-flex items-center gap-2 rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm hover:bg-neutral-100">
                  <ExternalLink size={14} /> View in store
                </Link>
              )}
              <Link href={`/admin/products/${product.id}`} className="inline-flex items-center gap-2 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700">
                <Pencil size={14} /> Edit product
              </Link>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
