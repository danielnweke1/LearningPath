"use client";

import { useEffect, useState } from "react";
import { AIMode, IntakeInput, Plan, PlanProgress, SkillLevel } from "@/types/plan";
import { planStorage } from "@/lib/storage";
import { getVersion, layoutTree } from "@/lib/versions";
import { AI_MODES, SKILL_LEVELS } from "./LandingIntake";
import { GitBranch, Sparkles, X } from "lucide-react";

interface VersionsModalProps {
  /** Every version of the plan, including the open one. */
  family: Plan[];
  currentPlanId: string;
  feedback: string;
  onFeedbackChange: (feedback: string) => void;
  onClose: () => void;
  onOpenVersion: (plan: Plan) => void;
  onImprove: (source: Plan, intake: IntakeInput) => void;
}

const NODE_W = 200;
const NODE_H = 72;
const GAP_X = 48;
const GAP_Y = 16;

const FIELD =
  "w-full px-2.5 py-2 rounded-md border border-[var(--line)] bg-[var(--bg)] text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]";

export function VersionsModal({
  family,
  currentPlanId,
  feedback,
  onFeedbackChange,
  onClose,
  onOpenVersion,
  onImprove,
}: VersionsModalProps) {
  const [selectedId, setSelectedId] = useState(currentPlanId);
  const selected = family.find((p) => p.id === selectedId) ?? family[family.length - 1];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const { nodes, columns, rows } = layoutTree(family);
  const byId = new Map(nodes.map((n) => [n.plan.id, n]));
  const left = (depth: number) => depth * (NODE_W + GAP_X);
  const top = (row: number) => row * (NODE_H + GAP_Y);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
      onKeyDown={(e) => {
        // Keep the roadmap's shortcuts (arrows, j, k, x) away from this form
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="versions-title"
        className="w-full max-w-3xl max-h-[90vh] flex flex-col bg-[var(--surface)] border border-[var(--line)] rounded-xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--line)]">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-[var(--accent)] stroke-[1.5]" />
            <h3 id="versions-title" className="font-serif text-base font-medium text-[var(--ink)]">
              Versions of this plan
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[1.5]" />
          </button>
        </div>

        <div className="overflow-y-auto">
          {/* Version tree */}
          <div className="p-6 overflow-x-auto border-b border-[var(--line)] bg-[var(--surface-2)]">
            <div
              className="relative"
              style={{
                width: columns * NODE_W + (columns - 1) * GAP_X,
                height: rows * NODE_H + (rows - 1) * GAP_Y,
              }}
            >
              <svg className="absolute inset-0 w-full h-full" aria-hidden="true">
                {nodes.map((node) => {
                  const parent = node.parentId ? byId.get(node.parentId) : undefined;
                  if (!parent) return null;
                  const x1 = left(parent.depth) + NODE_W;
                  const y1 = top(parent.row) + NODE_H / 2;
                  const x2 = left(node.depth);
                  const y2 = top(node.row) + NODE_H / 2;
                  const mid = (x1 + x2) / 2;
                  return (
                    <path
                      key={node.plan.id}
                      d={`M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`}
                      fill="none"
                      stroke="var(--ink-muted)"
                      strokeWidth={1.5}
                    />
                  );
                })}
              </svg>
              {nodes.map((node) => {
                const isSelected = node.plan.id === selected.id;
                return (
                  <button
                    key={node.plan.id}
                    onClick={() => setSelectedId(node.plan.id)}
                    aria-pressed={isSelected}
                    title={node.version.summary}
                    className={`absolute px-3 py-2 rounded-lg border text-left bg-[var(--surface)] cursor-pointer transition-colors ${
                      isSelected
                        ? "border-[var(--accent)] ring-2 ring-[var(--accent-soft)]"
                        : "border-[var(--line)] hover:border-[var(--ink-muted)]"
                    }`}
                    style={{
                      left: left(node.depth),
                      top: top(node.row),
                      width: NODE_W,
                      height: NODE_H,
                    }}
                  >
                    <span className="flex items-center justify-between text-[11px] font-mono">
                      <span className="font-semibold text-[var(--accent)]">v{node.version.number}</span>
                      {node.plan.id === currentPlanId && (
                        <span className="text-[var(--ink-muted)]">open now</span>
                      )}
                    </span>
                    <span className="mt-0.5 text-xs leading-snug text-[var(--ink)] line-clamp-2">
                      {node.version.summary}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <VersionDetails
            key={selected.id}
            plan={selected}
            isOpenNow={selected.id === currentPlanId}
            feedback={feedback}
            onFeedbackChange={onFeedbackChange}
            onOpen={() => onOpenVersion(selected)}
            onImprove={(intake) => onImprove(selected, intake)}
          />
        </div>
      </div>
    </div>
  );
}

function VersionDetails({
  plan,
  isOpenNow,
  feedback,
  onFeedbackChange,
  onOpen,
  onImprove,
}: {
  plan: Plan;
  isOpenNow: boolean;
  feedback: string;
  onFeedbackChange: (feedback: string) => void;
  onOpen: () => void;
  onImprove: (intake: IntakeInput) => void;
}) {
  const version = getVersion(plan);
  const { intake } = plan;
  const [progress, setProgress] = useState<PlanProgress | null>(null);
  const [level, setLevel] = useState<SkillLevel>(intake.currentLevel);
  const [weeks, setWeeks] = useState(intake.targetWeeks);
  const [hours, setHours] = useState(intake.hoursPerWeek);
  const [aiMode, setAiMode] = useState<AIMode | "">(intake.aiMode ?? "");

  useEffect(() => {
    let cancelled = false;
    planStorage.getProgress(plan.id).then((p) => {
      if (!cancelled) setProgress(p);
    });
    return () => {
      cancelled = true;
    };
  }, [plan.id]);

  const sessionCount = plan.phases.flatMap((p) => p.weeks.flatMap((w) => w.sessions)).length;
  const modeLabel = AI_MODES.find((m) => m.value === (intake.aiMode ?? ""))?.label ?? "";
  const facts: [string, string][] = [
    ["Created", new Date(plan.created_at).toLocaleString()],
    ["Pace", `${intake.targetWeeks} weeks, ${intake.hoursPerWeek} hrs/week`],
    ["Level", intake.currentLevel],
    ["Completed", `${progress?.completedSessionIds.length ?? 0} of ${sessionCount} sessions`],
    ["AI mode", modeLabel.split(":")[0].split(" (")[0]],
  ];
  const canImprove = feedback.trim().length >= 3;

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-sm font-serif text-[var(--ink)]">
            v{version.number}: {plan.title}
          </div>
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[11px]">
            {facts.map(([name, value]) => (
              <div key={name} className="flex gap-1.5">
                <dt className="text-[var(--ink-muted)]">{name}</dt>
                <dd className="text-[var(--ink)]">{value}</dd>
              </div>
            ))}
          </dl>
          {version.feedback.length > 0 && (
            <p className="mt-2 text-xs text-[var(--ink-muted)]">
              Made from your feedback: &ldquo;{version.feedback[version.feedback.length - 1]}&rdquo;
            </p>
          )}
        </div>
        {!isOpenNow && (
          <button
            onClick={onOpen}
            className="flex-shrink-0 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer"
          >
            Open v{version.number}
          </button>
        )}
      </div>

      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!canImprove) return;
          onImprove({
            ...intake,
            currentLevel: level,
            targetWeeks: weeks,
            hoursPerWeek: hours,
            aiMode: aiMode || undefined,
          });
        }}
      >
        <div>
          <label htmlFor="feedback-input" className="block text-sm font-medium text-[var(--ink)] mb-1.5">
            What should change from v{version.number}?
          </label>
          <textarea
            id="feedback-input"
            autoFocus
            rows={3}
            maxLength={1000}
            value={feedback}
            onChange={(e) => onFeedbackChange(e.target.value)}
            placeholder="e.g. Use Pashto from Pakistan, not Afghanistan. Videos should teach English to Pashto, with no Urdu."
            className="w-full px-3.5 py-2.5 rounded-md border border-[var(--line)] bg-[var(--bg)] text-sm text-[var(--ink)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px] text-[var(--ink-muted)]">
          <label className="space-y-1">
            <span>Level</span>
            <select value={level} onChange={(e) => setLevel(e.target.value as SkillLevel)} className={FIELD}>
              {SKILL_LEVELS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span>Weeks</span>
            <input
              type="number"
              required
              min={1}
              max={52}
              value={weeks || ""}
              onChange={(e) => setWeeks(Number(e.target.value))}
              className={FIELD}
            />
          </label>
          <label className="space-y-1">
            <span>Hours per week</span>
            <input
              type="number"
              required
              min={1}
              max={60}
              value={hours || ""}
              onChange={(e) => setHours(Number(e.target.value))}
              className={FIELD}
            />
          </label>
          <label className="space-y-1">
            <span>AI mode</span>
            <select value={aiMode} onChange={(e) => setAiMode(e.target.value as AIMode | "")} className={FIELD}>
              {AI_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center justify-between gap-4">
          <p className="text-[11px] text-[var(--ink-muted)]">
            v{version.number} and its progress are kept. The new version starts with its own progress.
          </p>
          <button
            type="submit"
            disabled={!canImprove}
            className="flex-shrink-0 px-4 py-2 text-xs font-medium rounded-md bg-[var(--accent)] text-white hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Create new version
          </button>
        </div>
      </form>
    </div>
  );
}
