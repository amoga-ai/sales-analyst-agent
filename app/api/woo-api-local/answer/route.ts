// Answers one question using only the orders list sent with it. No Woo API, no MCP, no tools. Thinking is off for speed.
import { generateText } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

export const runtime = "nodejs";
export const maxDuration = 60;

// The rules for answers: only the orders in the message, no outside numbers.
const ANSWER_PROMPT = `You answer questions about one list of WooCommerce orders. Use only the orders in the message. Do not use outside knowledge and do not invent numbers. If the list does not contain the answer, reply only: "This list does not have that information." Keep the answer to two or three short sentences. Use the order numbers and amounts exactly as given.`;

export async function POST(request: Request) {
  const baseURL = process.env.LITELLM_BASE_URL;
  if (!baseURL) return Response.json({ error: "The local model is not configured." }, { status: 500 });

  let body: { question?: unknown; orders?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "The message could not be read." }, { status: 400 });
  }
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question || !Array.isArray(body.orders)) {
    return Response.json({ error: "A question and the orders list are required." }, { status: 400 });
  }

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
    const { text } = await generateText({
      model,
      system: ANSWER_PROMPT,
      prompt: `Question: ${question}\n\nOrders JSON:\n${JSON.stringify(body.orders)}`,
      maxOutputTokens: 500,
    });
    return Response.json({ text: text.trim() });
  } catch (error) {
    console.error("Woo API local answer failed:", error);
    return Response.json({ error: "The answer could not be created. Please try again." }, { status: 502 });
  }
}