import { z } from "zod";
import { SkillLevelSchema, VideoDurationRangeSchema } from "@/types/plan";

/**
 * Output shapes for Claude structured outputs, one per file in /prompts.
 * They are separate from the app schemas in types/plan.ts, which also carry
 * defaults and fields the model must not fill in (videos, theory, checkpoints).
 */

const PlanSessionOutput = z.object({
  id: z.string(),
  title: z.string(),
  objective: z.string(),
  estimated_minutes: z.number(),
  concepts: z.array(z.string()),
  search_queries: z.array(z.string()),
  target_video_minutes_range: VideoDurationRangeSchema,
  difficulty: SkillLevelSchema,
});

export const PlanOutput = z.object({
  refusal_reason: z.string().nullable(),
  clarifying_question: z.string().nullable(),
  version_summary: z.string(),
  plan: z
    .object({
      title: z.string(),
      summary: z.string(),
      assumptions: z.array(z.string()),
      phases: z.array(
        z.object({
          id: z.string(),
          title: z.string(),
          goal: z.string(),
          project: z.object({
            title: z.string(),
            brief: z.string(),
            acceptance_criteria: z.array(z.string()),
            stretch: z.string(),
          }),
          weeks: z.array(
            z.object({
              number: z.number(),
              theme: z.string(),
              sessions: z.array(PlanSessionOutput),
            })
          ),
        })
      ),
    })
    .nullable(),
});

export const RefinedPlanOutput = PlanOutput.extend({
  previous_summary: z.string(),
  video_rules: z.object({
    subject_terms: z.array(z.string()),
    avoid_terms: z.array(z.string()),
  }),
});

export const VideoSelectionOutput = z.object({
  primaryVideoId: z.string(),
  primaryWhy: z.string(),
  alternateVideoId: z.string(),
  alternateWhy: z.string(),
});

export const CheckpointsOutput = z.object({
  questions: z.array(
    z.object({
      id: z.string(),
      type: z.enum(["multiple_choice", "practical_task"]),
      question: z.string(),
      options: z.array(z.string()),
      correctIndex: z.number(),
      taskCriteria: z.string().optional(),
      explanation: z.string(),
    })
  ),
});

export const ReplanOutput = z.object({
  explanation: z.string(),
  modifications: z.array(
    z.object({
      type: z.enum(["modify", "add", "remove"]),
      phaseId: z.string(),
      weekNumber: z.number(),
      sessionId: z.string().optional(),
      changes: z.string(),
    })
  ),
});

export const DiagnosticOutput = z.object({
  questions: z.array(
    z.object({
      id: z.string(),
      levelTarget: SkillLevelSchema,
      question: z.string(),
      options: z.array(z.string()),
      correctIndex: z.number(),
      rationale: z.string(),
    })
  ),
});

export const DiscourseOutput = z.object({
  overview: z.string(),
  firstPrinciples: z.string(),
  mentalModel: z.string(),
  sections: z.array(
    z.object({
      heading: z.string(),
      body: z.string(),
      keyTakeaways: z.array(z.string()),
      codeExample: z
        .object({
          language: z.string(),
          title: z.string(),
          code: z.string(),
          explanation: z.string(),
        })
        .optional(),
    })
  ),
  pitfalls: z.array(
    z.object({ antipattern: z.string(), consequence: z.string(), solution: z.string() })
  ),
  systemDesignImplications: z.string(),
  reflectionPrompt: z.string(),
});
