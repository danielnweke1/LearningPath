import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import OpenAI from "openai";
import type { z } from "zod";
import { AIModeSchema, type AIMode } from "@/types/plan";

export type LLMProvider = "anthropic" | "openai";

/** "choose" tasks pick or quiz; "write" tasks produce the teaching content. */
type TaskKind = "choose" | "write";

const HAIKU = "claude-haiku-5-5";
const SONNET = "claude-sonnet-5-6";
/** Takes over if Sonnet's safety classifiers decline a request. Haiku has no fallback. */
const SONNET_FALLBACK = "claude-sonnet-5-5";

const CLAUDE_MODELS: Record<AIMode, Record<TaskKind, string>> = {
  economy: { choose: HAIKU, write: HAIKU },
  balanced: { choose: HAIKU, write: SONNET },
  best: { choose: SONNET, write: SONNET },
};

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

/** Server default for plans that did not pick a mode: CLAUDE_MODE, else balanced. */
function getDefaultMode(): AIMode {
  const configured = process.env.CLAUDE_MODE?.trim().toLowerCase();
  if (!configured) return "balanced";
  const parsed = AIModeSchema.safeParse(configured);
  if (parsed.success) return parsed.data;
  console.warn(`Ignoring unknown CLAUDE_MODE "${configured}" (use economy, balanced or best).`);
  return "balanced";
}

interface CompleteJSONParams<S extends z.ZodType = z.ZodType> {
  system: string;
  user: string;
  /** Shape Claude must return. Callers still validate the result themselves. */
  schema: S;
  /** Claude only: with the mode, decides between Haiku and Sonnet. */
  task: TaskKind;
  /** Claude only: the mode chosen for this plan, if any. */
  mode?: AIMode;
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

  const model = CLAUDE_MODELS[params.mode ?? getDefaultMode()][params.task];

  // Streamed because a long curriculum can outlast a non-streaming request.
  const message = await client.beta.messages
    .stream({
      model,
      max_tokens: 64000,
      system: params.system,
      messages: [{ role: "user", content: params.user }],
      output_config: {
        effort: params.effort,
        format: zodOutputFormat(params.schema),
      },
      ...(model === SONNET && {
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: [{ model: SONNET_FALLBACK }],
      }),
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
