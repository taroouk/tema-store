import Link from "next/link";

import { Container } from "@/components/common/container";
import { SocialLinks } from "@/components/common/social-links";
import { Watermark } from "@/components/common/watermark";
import { Logo } from "@/components/icons/logo";
import { getCategories } from "@/lib/catalog";
import { getSettings } from "@/lib/settings";

const supportLinks = [
  { label: "Contact Us", href: "/contact" },
  { label: "Track Order", href: "/track" },
  { label: "Shipping", href: "/shipping" },
  { label: "Returns", href: "/returns" },
  { label: "FAQs", href: "/faq" },
];

const companyLinks = [
  { label: "About", href: "/about" },
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Terms & Conditions", href: "/terms" },
];

export async function Footer() {
  const [settings, categories] = await Promise.all([
    getSettings(),
    getCategories(),
  ]);
  const shopLinks = [
    ...categories.map((c) => ({ label: c.name, href: `/${c.slug}` })),
    { label: "New Arrivals", href: "/new-in" },
  ];
  const legal = [
    settings.commercialRegister &&
      `Commercial Register: ${settings.commercialRegister}`,
    settings.taxCardNumber && `Tax Card: ${settings.taxCardNumber}`,
    settings.businessAddress,
  ].filter(Boolean);

  return (
    <footer className="relative overflow-clip border-t border-neutral-200 bg-surface">
      <Watermark
        word="Tema"
        className="-bottom-6 left-1/2 -translate-x-1/2 !text-[clamp(8rem,28vw,26rem)]"
      />
      <Container className="relative">
        <div className="grid grid-cols-2 gap-x-6 gap-y-12 py-14 sm:gap-x-10 md:py-20 lg:grid-cols-[1.5fr_1fr_1fr_1fr] lg:gap-16">
          {/* Brand */}
          <div className="col-span-2 lg:col-span-1">
            <Logo variant="black" width={160} height={48} align="left" />

            <p className="mt-6 max-w-sm leading-7 text-neutral-600">
              Tema Label — the official Tema store — creates timeless everyday
              essentials with premium craftsmanship, clean aesthetics and modern
              simplicity.
            </p>

            <SocialLinks links={settings.links} className="mt-8" />
          </div>

          {/* Shop */}
          <div>
            <h2 className="mb-6 text-sm font-semibold uppercase tracking-[0.18em]">
              Shop
            </h2>

            <ul className="space-y-1">
              {shopLinks.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="inline-block py-2 text-neutral-600 transition hover:text-foreground"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Support */}
          <div>
            <h2 className="mb-6 text-sm font-semibold uppercase tracking-[0.18em]">
              Support
            </h2>

            <ul className="space-y-1">
              {supportLinks.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="inline-block py-2 text-neutral-600 transition hover:text-foreground"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Company */}
          <div>
            <h2 className="mb-6 text-sm font-semibold uppercase tracking-[0.18em]">
              Company
            </h2>

            <ul className="space-y-1">
              {companyLinks.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="inline-block py-2 text-neutral-600 transition hover:text-foreground"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-4 border-t border-neutral-200 py-8 text-sm text-neutral-500 md:flex-row">
          <div className="text-center md:text-left">
            <p>© {new Date().getFullYear()} Tema Label. All rights reserved.</p>
            {legal.length > 0 && (
              <p className="mt-1 text-xs text-neutral-500">
                {legal.join(" · ")}
              </p>
            )}
          </div>
        </div>
      </Container>
    </footer>
  );
}
