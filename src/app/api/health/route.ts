/** Lightweight process check for deployment verification and monitoring. */
export function GET() {
  return Response.json(
    { status: "ok" },
    {
      headers: { "Cache-Control": "no-store" },
    },
  );
}
