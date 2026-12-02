// Answers one question using facts the code computed from the orders list. The model only writes the answer; it does no math.
import { generateText } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { listFacts, type ListRow } from "@/lib/woo/list-facts";

export const runtime = "nodejs";
export const maxDuration = 60;

// The rules for answers: use only the facts given, copy the numbers exactly, and never calculate.
const ANSWER_PROMPT = `You answer questions about one list of WooCommerce orders using only the facts in the message. The facts were calculated by code. Copy every number exactly as given. Do not add, subtract, average, or compare amounts yourself. If the facts do not contain the answer, reply only: "This list does not have that information." Keep the answer to one or two short sentences and say it covers only the orders in this list.`;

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

  // The code works out the facts first; the model never sees the raw amounts to add up.
  const facts = listFacts(body.orders as ListRow[]);
  if (!facts) return Response.json({ error: "The list is empty." }, { status: 400 });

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
      prompt: `Question: ${question}\n\nFacts for this list (calculated by code):\n${JSON.stringify(facts)}`,
      maxOutputTokens: 300,
    });
    return Response.json({ text: text.trim() });
  } catch (error) {
    console.error("Woo API local answer failed:", error);
    return Response.json({ error: "The answer could not be created. Please try again." }, { status: 502 });
  }
}