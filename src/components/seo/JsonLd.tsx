import { type JsonLdNode, serializeJsonLd } from "@/lib/structured-data";

/** Renders schema.org nodes as a single JSON-LD script. Null nodes are skipped. */
export function JsonLd({ nodes }: { nodes: (JsonLdNode | null | undefined)[] }) {
  const present = nodes.filter((n): n is JsonLdNode => Boolean(n));
  if (present.length === 0) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(present) }} />;
}
