import { notFound } from "next/navigation";

import { getProductBySlug } from "@/lib/catalog";

/**
 * Checked here, not only in the page: a layout renders before this segment's loading.tsx starts
 * streaming, so an unknown product gets a real 404 status. A database error still throws.
 */
export default async function ProductLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!(await getProductBySlug(slug))) notFound();
  return children;
}
