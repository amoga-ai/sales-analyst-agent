// Server proxy: forwards the Woo button calls (orders, suggest, answer) to the Eve server with its sign-in, so the browser never sees it.
const EVE_URL = process.env.EVE_WOO_URL ?? "https://mfjoazbxo9wcfpvgljvns8ma.72.60.234.126.sslip.io";
const EVE_BASIC = process.env.EVE_WOO_BASIC;

// Time limit for each call. Suggestions and answers wait on the model, so they get more time than the list.
const UPSTREAM_TIMEOUT_MS = 60_000;

const ROUTES = {
  orders: "/woo/orders",
  suggest: "/woo/suggest",
  answer: "/woo/answer",
} as const;

export async function POST(request: Request) {
  if (!EVE_BASIC) return Response.json({ error: "EVE_WOO_BASIC is not set." }, { status: 500 });
  const body = await request.json();
  const path = ROUTES[body.action as keyof typeof ROUTES];
  if (!path) return Response.json({ error: "Unknown action." }, { status: 400 });
  const { action: _action, ...payload } = body;
  try {
    const res = await fetch(`${EVE_URL}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Basic ${EVE_BASIC}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    const data = await res.json().catch(() => null);
    if (data === null) return Response.json({ error: "Eve sent a reply that could not be read." }, { status: 502 });
    return Response.json(data, { status: res.status });
  } catch (error) {
    console.error("Eve Woo buttons: request failed:", error instanceof Error ? error.message : error);
    return Response.json({ error: "Eve is not reachable right now. Please try again." }, { status: 502 });
  }
}