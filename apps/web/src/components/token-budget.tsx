import { formatTokens } from "@/lib/format";

export function TokenBudget({ total, max }: { total: number; max: number }) {
  const over = total > max;
  const percent = Math.min(100, (total / max) * 100);

  return (
    <div className="mt-4">
      <div className="flex justify-between text-sm">
        <span className="text-neutral-600">Knowledge base size</span>
        <span className={over ? "font-medium text-red-700" : "text-neutral-600"}>
          {formatTokens(total)} / {formatTokens(max)} tokens
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-200">
        <div className={`h-full ${over ? "bg-red-500" : "bg-neutral-800"}`} style={{ width: `${percent}%` }} />
      </div>
      {over && (
        <p className="mt-2 text-sm text-red-700">
          Over the limit. Answers may be slower, costlier or less accurate. Consider removing documents.
        </p>
      )}
    </div>
  );
}
