import { useT } from "@/i18n";

export function HowItWorks() {
  const t = useT().idle;
  return (
    <div className="clinical-card clinical-card-interactive p-5">
      <h2 className="font-data text-[11px] uppercase tracking-[0.2em] text-fg/60 mb-3">{t.how}</h2>
      <ol className="space-y-2 text-sm font-data text-fg/60 leading-relaxed">
        {t.howSteps.map(([name, what], i) => (
          <li key={name} className="flex gap-3">
            <span className="w-5">0{i + 1}</span>
            <span>
              <span className="text-fg">{name}</span> {what}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
