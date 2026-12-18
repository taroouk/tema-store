import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { Container } from "@/components/common/container";
import { PageHero } from "@/components/common/page-hero";

interface ShopHeaderProps {
  title: string;
  description: string;
}

const COLORS: Record<string, string> = {
  men: "#1b2a4e",
  women: "#cc5a85",
  kids: "#d9a21b",
  socks: "#4b5058",
  accessories: "#6a4630",
  "new arrivals": "#2f6a45",
};

export function ShopHeader({ title, description }: ShopHeaderProps) {
  const color = COLORS[title.toLowerCase()] ?? "#1f2a44";
  return (
    <section>
      <Container>
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 pt-8 pb-4 text-sm text-neutral-500"
        >
          <Link href="/" className="transition hover:text-foreground">
            Home
          </Link>
          <ChevronRight size={14} />
          <span className="text-foreground">{title}</span>
        </nav>
        <PageHero eyebrow="Collection" title={title} color={color}>
          {description}
        </PageHero>
      </Container>
    </section>
  );
}
