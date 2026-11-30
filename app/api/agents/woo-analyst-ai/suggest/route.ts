// Asks the model for follow-up questions with a required tool call, so the suggestion buttons always get questions to show.
import { generateText, tool, jsonSchema } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";

export const runtime = "nodejs";
export const maxDuration = 30;

// The only tool the model can call here. It returns up to five short questions.
const suggestFollowupsTool = tool({
  description: "Suggest up to 5 short follow-up questions that the report can answer, using only the numbers in the report.",
  inputSchema: jsonSchema<{ suggestions: string[] }>({
    type: "object",
    properties: { suggestions: { type: "array", items: { type: "string" }, maxItems: 5 } },
    required: ["suggestions"],
  }),
  execute: async ({ suggestions }) => ({ suggestions: suggestions.slice(0, 5) }),
});

export async function POST(request: Request) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return Response.json({ suggestions: [] }, { status: 500 });

  let body: { question?: string; answer?: string; reportData?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ suggestions: [] }, { status: 400 });
  }

  const model = createOpenRouter({ apiKey })(process.env.OPENROUTER_MODEL ?? "qwen/qwen3.6-flash");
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
    return Response.json({ suggestions: suggestions.filter((s): s is string => typeof s === "string").slice(0, 5) });
  } catch (error) {
    console.error("Woo AI suggestions failed:", error);
    return Response.json({ suggestions: [] });
  }
}