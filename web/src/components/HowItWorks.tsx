import { AudioLines, Mic, RotateCcw, ScanFace } from "lucide-react";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

const ICONS = [Mic, AudioLines, RotateCcw, ScanFace];

/** The four steps: a narrow card inside the app, `wide` across a page. */
export function HowItWorks({ wide = false }: { wide?: boolean }) {
  const t = useT().idle;
  return (
    <section className={wide ? undefined : "clinical-card p-5"} aria-label={t.how}>
      <h2 className={wide ? "font-stamp text-2xl sm:text-4xl" : "font-stamp text-lg mb-4"}>{t.how}</h2>
      <ol className={wide ? "mt-6 sm:mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" : "space-y-4"}>
        {t.howSteps.map(([name, what], i) => {
          const Icon = ICONS[i];
          return (
            <li key={name} className={cn("flex gap-4", wide && "clinical-card p-5 sm:flex-col sm:p-6")}>
              <span className={cn("grid place-items-center shrink-0 bg-fg text-bg", wide ? "h-12 w-12" : "h-9 w-9")}>
                <Icon className={wide ? "h-6 w-6" : "h-4 w-4"} aria-hidden />
              </span>
              <span className={cn("min-w-0 leading-relaxed", !wide && "text-sm")}>
                <span className={cn("font-semibold", wide && "block text-lg")}>{name}</span>{" "}
                <span className="text-fg/70">{what}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
