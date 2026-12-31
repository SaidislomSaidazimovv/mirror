import { AudioLines, Mic, RotateCcw, ScanFace } from "lucide-react";
import { useT } from "@/i18n";

const ICONS = [Mic, AudioLines, RotateCcw, ScanFace];

/** The four steps, for those who have not practised yet. */
export function HowItWorks() {
  const t = useT().idle;
  return (
    <section className="clinical-card p-5" aria-label={t.how}>
      <h2 className="font-stamp text-lg mb-4">{t.how}</h2>
      <ol className="space-y-4">
        {t.howSteps.map(([name, what], i) => {
          const Icon = ICONS[i];
          return (
            <li key={name} className="flex gap-4">
              <span className="grid place-items-center shrink-0 bg-fg text-bg h-9 w-9">
                <Icon className="h-4 w-4" aria-hidden />
              </span>
              <span className="min-w-0 leading-relaxed text-sm">
                <span className="font-semibold">{name}</span>{" "}
                <span className="text-fg/70">{what}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
