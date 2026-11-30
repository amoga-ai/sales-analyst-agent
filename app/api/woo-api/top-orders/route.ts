// Fetches orders straight from the WooCommerce REST API (no MCP, no AI). Sorts by total or date, optionally filters by status, and returns the first 10 with line items.
import { fetchWooOrders } from "@/lib/woo/orders";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const today = new Date().toISOString().slice(0, 10);
  const from = url.searchParams.get("from") ?? "2020-01-01";
  const to = url.searchParams.get("to") ?? today;
  const sort = url.searchParams.get("sort") === "date" ? "date" : "total";
  const status = url.searchParams.get("status") ?? "";

  try {
    const all = await fetchWooOrders(from, to);
    const filtered = status ? all.filter((o) => o.status === status) : all;
    const sorted = [...filtered].sort((a, b) =>
      sort === "date"
        ? new Date(b.date_created).getTime() - new Date(a.date_created).getTime()
        : Number(b.total) - Number(a.total),
    );
    const top = sorted.slice(0, 10).map((o) => ({
      order: o.id,
      date: o.date_created.slice(0, 10),
      status: o.status,
      total: Number(o.total),
      currency: o.currency,
      items: o.line_items.reduce((sum, li) => sum + li.quantity, 0),
      lineItems: o.line_items.map((li) => ({ name: li.name, quantity: li.quantity, total: li.total })),
    }));
    return Response.json({ from, to, sort, status, orders: top });
  } catch (error) {
    console.error("Top orders: fetch failed:", error instanceof Error ? error.message : error);
    return Response.json({ error: "Could not load orders" }, { status: 502 });
  }
}