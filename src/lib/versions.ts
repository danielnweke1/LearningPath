import type { Plan, PlanProgress, PlanVersion, RevisionRequest } from "@/types/plan";

/** Version details for any plan; plans made before versions existed count as v1. */
export function getVersion(plan: Plan): PlanVersion {
  return (
    plan.version ?? {
      number: 1,
      rootId: plan.id,
      parentId: null,
      summary: `Original: ${plan.intake.targetWeeks} weeks, ${plan.intake.currentLevel}`,
      feedback: [],
    }
  );
}

/** All versions of the same plan, oldest first. */
export function getFamily(plan: Plan, all: Plan[]): Plan[] {
  const { rootId } = getVersion(plan);
  const others = all.filter((p) => p.id !== plan.id && getVersion(p).rootId === rootId);
  return [...others, plan].sort((a, b) => getVersion(a).number - getVersion(b).number);
}

export interface TreeNode {
  plan: Plan;
  version: PlanVersion;
  /** Column: steps from the original. */
  depth: number;
  /** Row: leaves take whole rows, parents sit level with their first child. */
  row: number;
  parentId: string | null;
}

/** Lays the family out left to right. A version whose parent is missing becomes a root. */
export function layoutTree(family: Plan[]): { nodes: TreeNode[]; columns: number; rows: number } {
  const ids = new Set(family.map((p) => p.id));
  const children = new Map<string | null, Plan[]>();
  for (const plan of family) {
    const { parentId } = getVersion(plan);
    const key = parentId && ids.has(parentId) ? parentId : null;
    children.set(key, [...(children.get(key) ?? []), plan]);
  }

  const nodes: TreeNode[] = [];
  let rows = 0;
  let columns = 0;
  const place = (plan: Plan, depth: number, parentId: string | null) => {
    columns = Math.max(columns, depth + 1);
    const kids = children.get(plan.id) ?? [];
    nodes.push({ plan, version: getVersion(plan), depth, row: rows, parentId });
    if (kids.length === 0) rows++;
    for (const kid of kids) place(kid, depth + 1, plan.id);
  };
  for (const root of children.get(null) ?? []) place(root, 0, null);
  return { nodes, columns, rows };
}

/** What the server needs to know about the version being improved. */
export function buildRevision(plan: Plan, progress: PlanProgress, feedback: string): RevisionRequest {
  return {
    feedback,
    earlierFeedback: getVersion(plan).feedback.slice(-20),
    previousPlan: {
      title: plan.title,
      summary: plan.summary,
      weeks: plan.phases.flatMap((phase) =>
        phase.weeks.map((week) => ({
          number: week.number,
          theme: week.theme,
          sessions: week.sessions.map((s) => ({
            title: s.title,
            completed: progress.completedSessionIds.includes(s.id),
            video: s.video && !s.video.isFallback ? `${s.video.title} (${s.video.channel})` : undefined,
          })),
        }))
      ),
    },
  };
}
