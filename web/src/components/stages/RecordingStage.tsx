import { Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useMemo } from "react";
import { VoiceInk } from "@/components/VoiceInk";
import { liveContour, type VoiceSample } from "@/lib/pitch";
import { SentencePrompt } from "@/components/SentencePrompt";
import { formatSeconds } from "@/lib/utils";
import { useT } from "@/i18n";

interface Props {
  liveVoice: VoiceSample[];
  elapsed: number;
  maxSeconds: number;
  onStop: () => void;
}

export function RecordingStage({ liveVoice, elapsed, maxSeconds, onStop }: Props) {
  const t = useT();
  // Most readings take 2-4 s, so the sheet starts at 4 s and widens if needed.
  const span = Math.min(maxSeconds, Math.max(4, elapsed * 1.05));
  const strokes = useMemo(() => [{ points: liveContour(liveVoice, span) }], [liveVoice, span]);
  const remaining = Math.max(0, maxSeconds - elapsed);

  return (
    <div className="container py-6 sm:py-10 grid place-items-center grid-cols-[minmax(0,1fr)]">
      <div className="w-full">
        <div className="flex items-center justify-between mb-8">
          <Badge variant="live">
            <span className="inline-block w-2 h-2 rounded-full bg-fg animate-pulse" />
            {t.recording.live}
          </Badge>
          <div className="font-data text-xs text-fg/60 uppercase tracking-[0.2em]">
            <span className="text-signal">{formatSeconds(elapsed)}</span>
            <span className="text-fg/60"> / {formatSeconds(maxSeconds)}</span>
            <span className="text-fg/60 mx-2">·</span>
            <span>−{formatSeconds(remaining)}</span>
          </div>
        </div>

        <SentencePrompt allowSwitch={false} />

        {/* The learner's own voice, written as they speak: pitch is the
            height of the stroke and loudness its thickness. */}
        <div className="mt-8 relative">
          <VoiceInk
            strokes={strokes}
            gap={0.02}
            label={t.recording.ink}
            className="h-52 sm:h-64"
          />
          <span
            className="absolute inset-y-0 w-px bg-signal"
            style={{ left: `${Math.min(100, (elapsed / span) * 100)}%` }}
            aria-hidden
          />
          {strokes[0].points.length === 0 && (
            <p className="absolute inset-0 grid place-items-center text-fg/60">
              {t.recording.brush}
            </p>
          )}
        </div>
        <div className="mt-3 flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-fg/60">
          <span>{t.recording.height}</span>
          <span>{t.recording.thickness}</span>
        </div>

        <div className="mt-8 flex flex-col items-center gap-3">
          <Button variant="outline" size="lg" onClick={onStop}>
            <Square className="h-4 w-4" fill="currentColor" /> {t.recording.stop}
          </Button>
          <div className="font-data text-[11px] uppercase tracking-[0.22em] text-fg/60">
            {t.recording.release} <kbd className="px-1.5 py-0.5 border border-line text-fg/60 font-data">SPACE</kbd> {t.recording.toStop}
          </div>
        </div>
      </div>
    </div>
  );
}
