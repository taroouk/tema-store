import { notFound } from "next/navigation";

import { getCategories } from "@/lib/catalog";

/**
 * Checked here, not only in the page: a layout renders before this segment's loading.tsx starts
 * streaming, so an unknown category gets a real 404 status. A database error still throws.
 */
export default async function CategoryLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  if (!(await getCategories()).some((c) => c.slug === category)) notFound();
  return children;
}
