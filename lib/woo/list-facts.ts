// Computes the facts for one orders list in code, using whole cents so totals and averages are exact.
export type ListRow = { order: number; status: string; total: number; currency: string };

export type ListFacts = {
    orderCount: number;
    currency: string;
    total: string;
    average: string;
    highest: { order: number; total: string };
    lowest: { order: number; total: string };
    top3: { order: number; total: string }[];
    statusCounts: Record<string, number>;
};

const toCents = (n: number) => Math.round(n * 100);
const fmt = (cents: number) => (cents / 100).toFixed(2);

export function listFacts(orders: ListRow[]): ListFacts | null {
    if (orders.length === 0) return null;
    const rows = orders.map((o) => ({ ...o, cents: toCents(o.total) }));
    const total = rows.reduce((sum, o) => sum + o.cents, 0);
    const highest = rows.reduce((a, b) => (b.cents > a.cents ? b : a));
    const lowest = rows.reduce((a, b) => (b.cents < a.cents ? b : a));
    const statusCounts: Record<string, number> = {};
    for (const o of orders) statusCounts[o.status] = (statusCounts[o.status] ?? 0) + 1;
    return {
        orderCount: orders.length,
        currency: orders[0].currency,
        total: fmt(total),
        average: fmt(Math.round(total / orders.length)),
        highest: { order: highest.order, total: fmt(highest.cents) },
        lowest: { order: lowest.order, total: fmt(lowest.cents) },
        top3: [...rows].sort((a, b) => b.cents - a.cents).slice(0, 3).map((o) => ({ order: o.order, total: fmt(o.cents) })),
        statusCounts,
    };
}