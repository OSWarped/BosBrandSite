import Image from "next/image";

/**
 * TEMPORARY — Stage 1 foundations preview.
 * Verifies Tailwind tokens, fonts and supplied brand assets.
 * Replaced by the real homepage in Stage 4.
 */
const swatches = [
  { name: "Midnight Navy", token: "bg-navy", hex: "#071628", text: "text-cream" },
  { name: "Signature Cream", token: "bg-cream", hex: "#FFF0CC", text: "text-navy" },
  { name: "Bo’s Red", token: "bg-red", hex: "#D81019", text: "text-cream" },
  { name: "Heritage Gold", token: "bg-gold", hex: "#C99A48", text: "text-navy" },
  { name: "Natural Almond", token: "bg-almond", hex: "#BD8654", text: "text-navy" },
];

export default function FoundationsPreview() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-16">
      <p className="label-caps text-red">Stage 1 · Foundations preview (temporary)</p>

      <div className="mt-10 grid items-center gap-12 md:grid-cols-2">
        <div>
          <Image
            src="/branding/09_Master_Wordmark_Navy.svg"
            alt="Bo’s"
            width={531}
            height={330}
            className="h-auto w-64"
            priority
          />
          <h1 className="mt-8 font-display text-display text-navy">
            Short on Ingredients. <em className="font-serif italic">Long on Flavor.</em>
          </h1>
          <p className="mt-6 max-w-prose text-lede text-ink-muted">
            A thoughtfully crafted blend of almonds, cashews, macadamias and coconut. Rich in flavor,
            simple by design.
          </p>
        </div>
        <Image
          src="/images/products/the-original-4oz.png"
          alt="A jar of Bo’s The Original Mixed Nut Butter, 4 oz, with a gold lid"
          width={1122}
          height={1402}
          sizes="(min-width: 768px) 40vw, 90vw"
          className="mx-auto h-auto w-full max-w-sm"
          priority
        />
      </div>

      <ul className="mt-16 grid grid-cols-2 gap-px bg-navy/15 sm:grid-cols-5">
        {swatches.map((s) => (
          <li key={s.name} className={`${s.token} ${s.text} p-5`}>
            <span className="label-caps block">{s.name}</span>
            <span className="mt-8 block font-serif text-title">{s.hex}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
