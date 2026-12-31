"use client";

import { useEffect } from "react";
import { Plan, PlanProgress } from "@/types/plan";
import { getFamily, getVersion } from "@/lib/versions";
import { BookOpen, X } from "lucide-react";

export interface SavedPlan {
  plan: Plan;
  progress: PlanProgress;
}

interface PlansModalProps {
  /** Every saved plan, most recently used first. */
  saved: SavedPlan[];
  currentPlanId?: string;
  onClose: () => void;
  onOpen: (plan: Plan) => void;
}

export function PlansModal({ saved, currentPlanId, onClose, onOpen }: PlansModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // One entry per plan; its versions are listed inside it
  const plans = saved.map((s) => s.plan);
  const seen = new Set<string>();
  const entries = saved.filter(({ plan }) => {
    const { rootId } = getVersion(plan);
    if (seen.has(rootId)) return false;
    seen.add(rootId);
    return true;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="plans-title"
        className="w-full max-w-2xl max-h-[85vh] flex flex-col bg-[var(--surface)] border border-[var(--line)] rounded-xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--line)]">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[var(--accent)] stroke-[1.5]" />
            <h3 id="plans-title" className="font-serif text-base font-medium text-[var(--ink)]">
              My plans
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

        {entries.length === 0 ? (
          <p className="p-6 text-sm text-[var(--ink-muted)]">
            No plans yet. Plans you create are saved in this browser and listed here.
          </p>
        ) : (
          <ul className="overflow-y-auto divide-y divide-[var(--line)]">
            {entries.map(({ plan, progress }) => {
              const family = getFamily(plan, plans);
              const sessions = plan.phases.flatMap((p) => p.weeks.flatMap((w) => w.sessions)).length;
              return (
                <li key={plan.id} className="px-6 py-4 flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <div className="text-sm font-serif font-medium text-[var(--ink)]">{plan.title}</div>
                    <div className="text-[11px] text-[var(--ink-muted)]">
                      {plan.isDemo ? "Demo" : `Created ${new Date(plan.created_at).toLocaleDateString()}`} ·{" "}
                      {plan.intake.targetWeeks} weeks · {plan.intake.currentLevel} ·{" "}
                      {progress.completedSessionIds.length} of {sessions} sessions done
                    </div>
                    {family.length > 1 && (
                      <ul className="pt-1 space-y-1">
                        {family.map((p) => (
                          <li key={p.id}>
                            <button
                              onClick={() => onOpen(p)}
                              className="text-left text-xs text-[var(--ink)] hover:underline cursor-pointer"
                            >
                              <span className="font-mono font-semibold text-[var(--accent)]">
                                v{getVersion(p).number}
                              </span>{" "}
                              {getVersion(p).summary}
                              {p.id === currentPlanId && (
                                <span className="text-[var(--ink-muted)]"> (current)</span>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <button
                    onClick={() => onOpen(plan)}
                    aria-label={`Open ${plan.title}`}
                    className="flex-shrink-0 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--line)] bg-[var(--surface-2)] text-[var(--ink)] hover:bg-[var(--line)] cursor-pointer"
                  >
                    Open{family.length > 1 && ` v${getVersion(plan).number}`}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
