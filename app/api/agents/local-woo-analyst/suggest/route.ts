// Asks the local model for follow-up questions with a required tool call, so the local agent's buttons use LocalAI and not OpenRouter.
import { generateText, tool, jsonSchema } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

export const runtime = "nodejs";
export const maxDuration = 60;

// The only tool the model can call here. It returns up to five short questions.
const suggestFollowupsTool = tool({
    description: "Suggest up to 3 short follow-up questions that the store reports can answer.",
    inputSchema: jsonSchema<{ suggestions: string[] }>({
        type: "object",
        properties: { suggestions: { type: "array", items: { type: "string" }, maxItems: 3 } },
        required: ["suggestions"],
    }),
    execute: async ({ suggestions }) => ({ suggestions: suggestions.slice(0, 3) }),
});

export async function POST(request: Request) {
    const baseURL = process.env.LITELLM_BASE_URL;
    if (!baseURL) return Response.json({ suggestions: [] }, { status: 500 });

    let body: { question?: string; answer?: string; reportData?: string };
    try {
        body = (await request.json()) as typeof body;
    } catch {
        return Response.json({ suggestions: [] }, { status: 400 });
    }

    // Uses the same local model as the agent's chat, set by LOCAL_LITELLM_MODEL.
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
    })(process.env.LOCAL_LITELLM_MODEL ?? "phi4-mini");

    try {
        // The tool choice is forced, so the model must call suggest_followups.
        const result = await generateText({
            model,
            system: "You suggest follow-up questions for a store report. The report only contains order counts and percentages by status (pending, processing, completed, on hold, cancelled). Only suggest questions that these numbers can answer. Do not suggest questions about stores, averages, revenue, customers, or processing time. Keep each question short and plain. Call the suggest_followups tool with up to 3 questions.",
            prompt: `Question asked: ${body.question ?? ""}\n\nAnswer given: ${body.answer ?? ""}\n\nReport data:\n${body.reportData ?? ""}`,
            tools: { suggest_followups: suggestFollowupsTool },
            toolChoice: { type: "tool", toolName: "suggest_followups" },
            maxOutputTokens: 2000,
        });
        const call: any = result.toolCalls[0];
        const suggestions: unknown[] = call?.input?.suggestions ?? call?.args?.suggestions ?? [];
        return Response.json({ suggestions: suggestions.filter((s): s is string => typeof s === "string").slice(0, 3) });
    } catch (error) {
        console.error("Local Woo AI suggestions failed:", error);
        return Response.json({ suggestions: [] });
    }
}