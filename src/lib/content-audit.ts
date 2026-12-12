/**
 * Walks content and lists every pending business fact and placeholder asset.
 * Used by tests and to generate the pre-launch checklist.
 */
export type AuditItem = { kind: "pending" | "placeholder"; path: string; note: string };

export function auditContent(root: Record<string, unknown>): AuditItem[] {
  const items: AuditItem[] = [];

  const walk = (node: unknown, path: string) => {
    if (Array.isArray(node)) {
      node.forEach((child, i) => {
        const key =
          child && typeof child === "object" && ("slug" in child || "id" in child)
            ? String((child as { slug?: string; id?: string }).slug ?? (child as { id: string }).id)
            : String(i);
        walk(child, `${path}[${key}]`);
      });
      return;
    }
    if (!node || typeof node !== "object") return;

    const obj = node as Record<string, unknown>;
    if (obj.status === "pending" && typeof obj.note === "string") {
      items.push({ kind: "pending", path, note: obj.note });
      return;
    }
    if (obj.kind === "placeholder" && typeof obj.needed === "string") {
      items.push({ kind: "placeholder", path, note: obj.needed });
      return;
    }
    for (const [key, child] of Object.entries(obj)) walk(child, path ? `${path}.${key}` : key);
  };

  walk(root, "");
  return items;
}
