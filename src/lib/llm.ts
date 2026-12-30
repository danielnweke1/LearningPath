import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import OpenAI from "openai";
import type { z } from "zod";

export type LLMProvider = "anthropic" | "openai";

const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-6";
const OPENAI_MODEL = "gpt-4o";

/** Reads a key, treating blanks and the .env.example placeholders as unset. */
function readKey(name: "ANTHROPIC_API_KEY" | "OPENAI_API_KEY"): string | null {
  const value = process.env[name]?.trim();
  if (!value || /^your_.*_here$/.test(value)) return null;
  return value;
}

/**
 * Picks the provider from server environment variables, or null to use the
 * local synthesizers. LLM_PROVIDER wins; otherwise whichever key is present,
 * with OpenAI first so existing setups keep their behaviour.
 */
export function getLLMProvider(): LLMProvider | null {
  const requested = process.env.LLM_PROVIDER?.trim().toLowerCase();
  // The Anthropic SDK can also authenticate without a key (`ant auth login`),
  // so an explicit choice is enough here.
  if (requested === "anthropic") return "anthropic";
  if (requested === "openai") return readKey("OPENAI_API_KEY") ? "openai" : null;
  if (requested) {
    console.warn(`Ignoring unknown LLM_PROVIDER "${requested}" (use "anthropic" or "openai").`);
  }

  if (readKey("OPENAI_API_KEY")) return "openai";
  if (readKey("ANTHROPIC_API_KEY")) return "anthropic";
  return null;
}

interface CompleteJSONParams<S extends z.ZodType = z.ZodType> {
  system: string;
  user: string;
  /** Shape Claude must return. Callers still validate the result themselves. */
  schema: S;
  /** Claude only: how much thinking the task deserves. */
  effort: "low" | "medium" | "high";
  /** OpenAI only: current Claude models reject sampling parameters. */
  temperature: number;
}

/**
 * Sends one prompt to the given provider and returns the parsed JSON reply.
 * Typed as partial because OpenAI's JSON mode does not enforce the schema.
 */
export async function completeJSON<S extends z.ZodType>(
  provider: LLMProvider,
  params: CompleteJSONParams<S>
): Promise<Partial<z.infer<S>>> {
  const reply =
    provider === "anthropic" ? await completeWithClaude(params) : await completeWithOpenAI(params);
  return reply as Partial<z.infer<S>>;
}

async function completeWithClaude(params: CompleteJSONParams): Promise<unknown> {
  const apiKey = readKey("ANTHROPIC_API_KEY");
  const client = apiKey ? new Anthropic({ apiKey }) : new Anthropic();

  // Streamed because a long curriculum can outlast a non-streaming request.
  const message = await client.beta.messages
    .stream({
      model: process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_ANTHROPIC_MODEL,
      max_tokens: 64000,
      system: params.system,
      messages: [{ role: "user", content: params.user }],
      output_config: {
        effort: params.effort,
        format: zodOutputFormat(params.schema),
      },
      // Retries a safety-classifier decline on another Claude model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    })
    .finalMessage();

  // Any other stop (max_tokens, refusal, schema_enforcement_failed) may be partial.
  if (message.stop_reason !== "end_turn") {
    throw new Error(`Claude returned no usable output (stop_reason: ${message.stop_reason})`);
  }

  const text = message.content.findLast((block) => block.type === "text");
  if (!text) throw new Error("Claude returned no text output");
  return JSON.parse(text.text);
}

async function completeWithOpenAI(params: CompleteJSONParams): Promise<unknown> {
  const client = new OpenAI({ apiKey: readKey("OPENAI_API_KEY") ?? undefined, maxRetries: 0 });
  const response = await client.chat.completions.create({
    model: OPENAI_MODEL,
    temperature: params.temperature,
    messages: [
      { role: "system", content: params.system },
      { role: "user", content: params.user },
    ],
    response_format: { type: "json_object" },
  });
  return JSON.parse(response.choices[0]?.message?.content || "{}");
}
