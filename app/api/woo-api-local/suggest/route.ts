// Asks the local model for up to 3 follow-up questions that the orders list can answer, with a required tool call and thinking off.
import { generateText, tool, jsonSchema } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

export const runtime = "nodejs";
export const maxDuration = 60;

// The only tool the model can call here. It returns up to three short questions.
const suggestFollowupsTool = tool({
  description: "Suggest up to 3 short follow-up questions that the orders list can answer exactly.",
  inputSchema: jsonSchema<{ suggestions: string[] }>({
    type: "object",
    properties: { suggestions: { type: "array", items: { type: "string" }, maxItems: 3 } },
    required: ["suggestions"],
  }),
  execute: async ({ suggestions }) => ({ suggestions: suggestions.slice(0, 3) }),
});

// The rules for the suggestions: only questions the list can answer, using only its data.
const SUGGEST_PROMPT = `You suggest follow-up questions for a list of WooCommerce orders. Suggest up to 3 short questions that this list can answer exactly, such as "Top 5 orders in this list", "Top 1 order details", or "Pending orders in this list". Every question must say it covers only the orders in this list. Use only order numbers, totals, statuses, dates, and items in the list. Do not suggest questions about other orders, other periods, customers, or anything not in the list. Call the suggest_followups tool with the questions.`;
export async function POST(request: Request) {
  const baseURL = process.env.LITELLM_BASE_URL;
  if (!baseURL) return Response.json({ suggestions: [] }, { status: 500 });

  let body: { orders?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ suggestions: [] }, { status: 400 });
  }
  const orders = Array.isArray(body.orders) ? body.orders : [];
  if (orders.length === 0) return Response.json({ suggestions: [] });

  // Uses the same local model as the other local routes, with thinking turned off for speed.
  const model = createOpenAICompatible({
    name: "litellm",
    baseURL,
    apiKey: process.env.LITELLM_API_KEY ?? "",
    fetch: async (url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      return fetch(url, {
        ...init,
        body: JSON.stringify({ ...body, chat_template_kwargs: { enable_thinking: false } }),
      });
    },
  })(process.env.LOCAL_LITELLM_MODEL ?? "qwen3.8-4b-q4");

  try {
    const result = await generateText({
      model,
      system: SUGGEST_PROMPT,
      prompt: `Orders JSON:\n${JSON.stringify(orders)}`,
      tools: { suggest_followups: suggestFollowupsTool },
      toolChoice: { type: "tool", toolName: "suggest_followups" },
      maxOutputTokens: 1000,
    });
    const call: any = result.toolCalls[0];
    const suggestions: unknown[] = call?.input?.suggestions ?? call?.args?.suggestions ?? [];
    return Response.json({ suggestions: suggestions.filter((s): s is string => typeof s === "string").slice(0, 3) });
  } catch (error) {
    console.error("Woo API local suggestions failed:", error);
    return Response.json({ suggestions: [] });
  }
}