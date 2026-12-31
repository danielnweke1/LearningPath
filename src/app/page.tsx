"use client";

import { useEffect, useRef, useState, useMemo } from "react";
import {
  AIMode,
  Plan,
  PlanProgress,
  IntakeInput,
  SkillLevel,
  Session,
} from "@/types/plan";
import { Header } from "@/components/Header";
import { HomePage } from "@/components/HomePage";
import { LandingIntake } from "@/components/LandingIntake";
import { PlanRoadmap } from "@/components/PlanRoadmap";
import { GenerationProgress } from "@/components/GenerationProgress";
import { DiagnosticModal } from "@/components/DiagnosticModal";
import { CommandPalette, ShortcutsModal } from "@/components/CommandPalette";
import { ExportModal } from "@/components/ExportModal";
import { PlansModal, SavedPlan } from "@/components/PlansModal";
import { VersionsModal } from "@/components/VersionsModal";
import { buildRevision, getFamily, getVersion } from "@/lib/versions";
import { planStorage } from "@/lib/storage";
import { DemoItem } from "@/lib/demos";
import { AlertCircle } from "lucide-react";

export default function Home() {
  const [activePlan, setActivePlan] = useState<Plan | null>(null);
  const [view, setView] = useState<"home" | "intake" | "roadmap">("home");
  const [initialGoalForIntake, setInitialGoalForIntake] = useState<string>("");

  const [progress, setProgress] = useState<PlanProgress>({
    planId: "",
    completedSessionIds: [],
    sessionFeedback: {},
    checkpointAnswers: {},
    projectCompletedPhases: [],
    currentWeekNumber: 1,
    streakDays: 1,
    startedAt: "",
    lastActiveAt: "",
  });

  const [isGenerating, setIsGenerating] = useState(false);
  const [generationParams, setGenerationParams] = useState<{
    goal: string;
    targetWeeks: number;
    hoursPerWeek: number;
  }>({
    goal: "",
    targetWeeks: 8,
    hoursPerWeek: 6,
  });

  const [isDiagnosticOpen, setIsDiagnosticOpen] = useState(false);
  const [diagnosticTopic, setDiagnosticTopic] = useState("");
  const [diagnosticMode, setDiagnosticMode] = useState<AIMode | undefined>();
  const [diagnosticVerdict, setDiagnosticVerdict] = useState<{
    level: SkillLevel;
    reason: string;
    score: number;
  } | null>(null);

  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Versions of the open plan; null while the panel is closed
  const [versionFamily, setVersionFamily] = useState<Plan[] | null>(null);
  // Every saved plan; null while the list is closed
  const [savedPlans, setSavedPlans] = useState<SavedPlan[] | null>(null);
  const [feedbackDraft, setFeedbackDraft] = useState("");

  // Lets late updates tell whether their plan is still the open one
  const activePlanIdRef = useRef<string | null>(null);
  useEffect(() => {
    activePlanIdRef.current = activePlan?.id ?? null;
  }, [activePlan]);

  // Load existing plan from localStorage on startup
  useEffect(() => {
    async function initStorage() {
      const activeId = planStorage.getActivePlanId();
      if (activeId) {
        const storedPlan = await planStorage.getPlan(activeId);
        if (storedPlan) {
          setActivePlan(storedPlan);
          const p = await planStorage.getProgress(activeId);
          setProgress(p);
        }
      }
    }
    initStorage();
  }, []);

  // Compute total sessions
  const totalSessions = useMemo(() => {
    if (!activePlan) return 0;
    let count = 0;
    for (const phase of activePlan.phases) {
      for (const week of phase.weeks) {
        count += week.sessions.length;
      }
    }
    return count;
  }, [activePlan]);

  const handleUpdateProgress = async (newProgress: PlanProgress) => {
    setProgress(newProgress);
    await planStorage.saveProgress(newProgress);
  };

  const handleUpdatePlan = async (newPlan: Plan) => {
    // Theory can finish loading after the learner has switched versions. Save it
    // to its own plan without pulling them back.
    const openId = activePlanIdRef.current;
    if (openId === newPlan.id) setActivePlan(newPlan);
    await planStorage.savePlan(newPlan);
    if (openId && openId !== newPlan.id) planStorage.setActivePlanId(openId);
  };

  const handleOpenVersions = async () => {
    if (!activePlan) return;
    setVersionFamily(getFamily(activePlan, await planStorage.listPlans()));
  };

  const handleOpenVersion = async (plan: Plan) => {
    planStorage.setActivePlanId(plan.id);
    setProgress(await planStorage.getProgress(plan.id));
    setActivePlan(plan);
    setVersionFamily(null);
    setSavedPlans(null);
    setErrorMessage(null);
    setView("roadmap");
  };

  const handleOpenPlans = async () => {
    const plans = await planStorage.listPlans();
    setSavedPlans(
      await Promise.all(
        plans.map(async (plan) => ({ plan, progress: await planStorage.getProgress(plan.id) }))
      )
    );
  };

  const handleSelectDemo = async (demo: DemoItem) => {
    setErrorMessage(null);
    const demoPlan = demo.plan;
    await planStorage.savePlan(demoPlan);
    const initialProgress: PlanProgress = {
      planId: demoPlan.id,
      completedSessionIds: [],
      sessionFeedback: {},
      checkpointAnswers: {},
      projectCompletedPhases: [],
      currentWeekNumber: 1,
      streakDays: 1,
      startedAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };
    await planStorage.saveProgress(initialProgress);
    setActivePlan(demoPlan);
    setProgress(initialProgress);
    setView("roadmap");
  };

  const handleStartCustomGeneration = async (input: IntakeInput, source?: Plan) => {
    const feedback = feedbackDraft.trim();
    setVersionFamily(null);
    setErrorMessage(null);
    setIsGenerating(true);
    setGenerationParams({
      goal: input.goal,
      targetWeeks: input.targetWeeks,
      hoursPerWeek: input.hoursPerWeek,
    });

    try {
      const revision = source
        ? buildRevision(source, await planStorage.getProgress(source.id), feedback)
        : undefined;

      const res = await fetch("/api/plan/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, revision }),
      });

      const data = await res.json();

      const errorMsg = data.refusal || data.error || (!res.ok ? "Failed to generate learning path." : null);
      if (errorMsg) {
        throw new Error(errorMsg);
      }

      if (data.clarifying_question) {
        throw new Error(
          `Please provide more detail: ${data.clarifying_question}`
        );
      }

      if (data.plan) {
        const newPlan: Plan = data.plan;
        if (source) {
          const parent = getVersion(source);
          const family = getFamily(source, await planStorage.listPlans());
          newPlan.version = {
            number: Math.max(...family.map((p) => getVersion(p).number)) + 1,
            rootId: parent.rootId,
            parentId: source.id,
            summary: data.version_summary || feedback.slice(0, 80),
            feedback: [...parent.feedback, feedback],
          };
          // Plans made before versions existed get their short summary now
          if (!source.version) {
            const stored = (await planStorage.getPlan(source.id)) ?? source;
            await planStorage.savePlan({
              ...stored,
              version: { ...parent, summary: data.previous_summary || parent.summary },
            });
          }
          setFeedbackDraft("");
        } else if (data.version_summary) {
          newPlan.version = { ...getVersion(newPlan), summary: data.version_summary };
        }

        await planStorage.savePlan(newPlan);
        const newProgress: PlanProgress = {
          planId: newPlan.id,
          completedSessionIds: [],
          sessionFeedback: {},
          checkpointAnswers: {},
          projectCompletedPhases: [],
          currentWeekNumber: 1,
          streakDays: 1,
          startedAt: new Date().toISOString(),
          lastActiveAt: new Date().toISOString(),
        };
        await planStorage.saveProgress(newProgress);
        setActivePlan(newPlan);
        setProgress(newProgress);
        setView("roadmap");
      }
    } catch (err: any) {
      console.warn("Generation notice:", err?.message || err);
      setErrorMessage(err.message || "Failed to generate plan. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleNewPlan = () => {
    setInitialGoalForIntake("");
    setView("intake");
    setErrorMessage(null);
  };

  const handleGoHome = () => {
    setView("home");
    setErrorMessage(null);
  };

  const handleResumePlan = () => {
    if (activePlan) {
      setView("roadmap");
    }
  };

  const handleSelectSessionFromCommand = (session: Session) => {
    // If command palette selects a session, jump to roadmap
    if (activePlan) {
      setView("roadmap");
    }
    setIsCommandPaletteOpen(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)]">
      {/* Persistent Header */}
      <Header
        plan={activePlan}
        totalSessions={totalSessions}
        completedSessionsCount={progress.completedSessionIds.length}
        streakDays={progress.streakDays}
        onGoHome={handleGoHome}
        onNewPlan={handleNewPlan}
        onResumePlan={handleResumePlan}
        isViewingHome={view === "home"}
        hasActivePlan={!!activePlan}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        onOpenShortcuts={() => setIsShortcutsOpen(true)}
        onOpenExport={() => setIsExportOpen(true)}
        onOpenPlans={handleOpenPlans}
        isDemo={activePlan?.isDemo}
      />

      {/* Error alert if any */}
      {errorMessage && (
        <div className="max-w-4xl mx-auto px-4 mt-4 w-full">
          <div className="p-4 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] text-xs text-[var(--danger)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              onClick={() => setErrorMessage(null)}
              className="px-2.5 py-1 text-[11px] rounded border border-[var(--danger)] hover:opacity-80 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main View Router */}
      {isGenerating ? (
        <GenerationProgress
          goal={generationParams.goal}
          targetWeeks={generationParams.targetWeeks}
          hoursPerWeek={generationParams.hoursPerWeek}
        />
      ) : view === "roadmap" && activePlan ? (
        <PlanRoadmap
          key={activePlan.id}
          plan={activePlan}
          progress={progress}
          onUpdateProgress={handleUpdateProgress}
          onUpdatePlan={handleUpdatePlan}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onOpenShortcuts={() => setIsShortcutsOpen(true)}
          onOpenVersions={handleOpenVersions}
          isDemo={activePlan.isDemo}
        />
      ) : view === "intake" ? (
        <LandingIntake
          onSubmit={(input) => handleStartCustomGeneration(input)}
          onSelectDemo={handleSelectDemo}
          onOpenDiagnostic={(topic, aiMode) => {
            setDiagnosticTopic(topic);
            setDiagnosticMode(aiMode);
            setIsDiagnosticOpen(true);
          }}
          diagnosticVerdict={diagnosticVerdict}
          isSubmitting={isGenerating}
          initialGoal={initialGoalForIntake}
          onBackToHome={handleGoHome}
        />
      ) : (
        <HomePage
          activePlan={activePlan}
          progress={progress}
          onResumePlan={handleResumePlan}
          onStartCustom={(initialGoal) => {
            setInitialGoalForIntake(initialGoal || "");
            setView("intake");
          }}
          onSelectDemo={handleSelectDemo}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onOpenShortcuts={() => setIsShortcutsOpen(true)}
        />
      )}

      {/* All saved plans */}
      {savedPlans && (
        <PlansModal
          saved={savedPlans}
          currentPlanId={activePlan?.id}
          onClose={() => setSavedPlans(null)}
          onOpen={handleOpenVersion}
        />
      )}

      {/* Versions and feedback */}
      {activePlan && versionFamily && (
        <VersionsModal
          family={versionFamily}
          currentPlanId={activePlan.id}
          feedback={feedbackDraft}
          onFeedbackChange={setFeedbackDraft}
          onClose={() => setVersionFamily(null)}
          onOpenVersion={handleOpenVersion}
          onImprove={(source, intake) => handleStartCustomGeneration(intake, source)}
        />
      )}

      {/* Diagnostic Modal */}
      <DiagnosticModal
        topic={diagnosticTopic || "Software Engineering"}
        aiMode={diagnosticMode}
        isOpen={isDiagnosticOpen}
        onClose={() => setIsDiagnosticOpen(false)}
        onApplyVerdict={(verdict, reason, score) => {
          setDiagnosticVerdict({ level: verdict, reason, score });
        }}
      />

      {/* Command Palette */}
      <CommandPalette
        plan={activePlan}
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onSelectSession={handleSelectSessionFromCommand}
        completedSessionIds={progress.completedSessionIds}
      />

      {/* Shortcuts Modal */}
      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {/* Export Modal */}
      {activePlan && (
        <ExportModal
          plan={activePlan}
          isOpen={isExportOpen}
          onClose={() => setIsExportOpen(false)}
          onImportSuccess={(imported) => {
            setActivePlan(imported);
          }}
        />
      )}
    </div>
  );
}
