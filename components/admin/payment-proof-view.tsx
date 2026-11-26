import type { PaymentProof } from "@/lib/orders/payment-proof";

export function PaymentProofView({ proof }: { proof: PaymentProof }) {
  if (proof.state === "ready") {
    return (
      <a href={proof.url} target="_blank" rel="noopener noreferrer" className="mt-4 block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={proof.url} alt="Customer payment screenshot" className="max-h-80 rounded-lg border border-neutral-200 object-contain" />
        <span className="mt-1 block text-xs text-neutral-500">Screenshot uploaded by the customer · opens full size</span>
      </a>
    );
  }
  if (proof.state === "unavailable") {
    return (
      <p role="alert" className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        A screenshot was uploaded but can&apos;t be loaded right now. Reload the page before deciding about this payment.
      </p>
    );
  }
  return <p className="mt-4 text-sm text-neutral-500">No screenshot uploaded.</p>;
}
