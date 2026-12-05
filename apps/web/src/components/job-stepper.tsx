import type { JobStage } from "@study/shared";
import { STEPS, stepIndex } from "@/lib/stages";

export function JobStepper({ stage, failedStage }: { stage: JobStage; failedStage: JobStage | null }) {
  const failed = stage === "FAILED";
  const current = stepIndex(failed && failedStage ? failedStage : stage);

  return (
    <ol className="mt-6 flex flex-wrap items-center gap-2 text-xs font-medium">
      {STEPS.map((step, index) => {
        const done = index < current || stage === "DONE";
        const active = index === current && stage !== "DONE";
        const tone =
          active && failed
            ? "border-red-300 bg-red-50 text-red-800"
            : active
              ? "border-neutral-900 bg-neutral-900 text-white"
              : done
                ? "border-green-300 bg-green-50 text-green-800"
                : "border-neutral-200 bg-white text-neutral-400";
        return (
          <li key={step.label} className="flex items-center gap-2">
            <span className={`rounded-full border px-3 py-1 ${tone}`}>
              {done && !active ? "✓ " : ""}
              {step.label}
            </span>
            {index < STEPS.length - 1 && <span className="text-neutral-300">→</span>}
          </li>
        );
      })}
    </ol>
  );
}
