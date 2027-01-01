import { ToneLine } from "@/components/ToneStaff";
import { useT } from "@/i18n";
import { toneShape } from "@/lib/tones";
import { cn } from "@/lib/utils";

/** How often each of the four tones came out right, with the weakest in red. */
export function ToneBars({ tones, weak }: { tones: Record<number, number[]>; weak: number | null }) {
  const t = useT();
  return (
    <ul className="grid grid-cols-2 gap-x-5 gap-y-3">
      {[1, 2, 3, 4].map((tone) => {
        const list = tones[tone];
        const ok = list.reduce((a, b) => a + b, 0);
        return (
          <li key={tone} className={cn("flex items-center gap-3", weak === tone && "text-signal-600")}>
            <ToneLine shape={toneShape(tone)} width={7} className="h-6 w-10 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate">{t.common.tones[tone].split(",")[0]}</span>
                <span className="tabular-nums text-fg/70">{list.length ? `${ok}/${list.length}` : "—"}</span>
              </div>
              <div className="mt-1 h-1 bg-fg/10" aria-hidden>
                <div className={cn("h-full", weak === tone ? "bg-signal" : "bg-fg")} style={{ width: `${list.length ? (ok / list.length) * 100 : 0}%` }} />
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
