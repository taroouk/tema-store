import { SubscribeForm } from "@/components/forms/subscribe-form";
import { Watermark } from "@/components/common/watermark";
import { Container } from "@/components/common/container";
import { Section } from "@/components/common/section";

export function Newsletter() {
  return (
    <Section className="py-24">
      <Container>
        <div className="relative mx-auto max-w-4xl overflow-hidden rounded-[32px] border border-neutral-200 bg-surface px-8 py-20 text-center shadow-sm md:px-16">
          <Watermark
            word="Drop"
            className="-bottom-4 left-1/2 -translate-x-1/2"
          />
          <span className="relative text-xs font-semibold uppercase tracking-[0.3em] text-neutral-500">
            Join The Community
          </span>

          <h2
            className="relative mt-5 text-4xl font-semibold leading-tight md:text-5xl"
            style={{
              fontFamily: "var(--font-heading)",
            }}
          >
            Stay Ahead of Every Drop.
          </h2>

          <p className="relative mx-auto mt-6 max-w-2xl text-lg leading-8 text-neutral-600">
            Subscribe to receive new drops, early access, premium offers and the
            latest releases from Tema Label.
          </p>

          <div className="relative">
            <SubscribeForm />
          </div>
        </div>
      </Container>
    </Section>
  );
}
