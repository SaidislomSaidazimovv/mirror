import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

/**
 * One voice at a time: a recording, or a film that has its own sound.
 * It is started within the tap: iOS plays nothing else.
 */
export function usePlayer() {
  const voice = useRef<HTMLMediaElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  useEffect(() => () => voice.current?.pause(), []);
  const toggle = (name: string, film?: HTMLVideoElement | null) => {
    const last = voice.current;
    if (last) {
      last.onended = last.onpause = null;
      last.pause();
      voice.current = null;
      setPlaying(null);
      if (playing === name) return;
    }
    const next = film ?? new Audio(name);
    if (film) {
      film.currentTime = 0;
      film.muted = false;
    }
    next.onended = next.onpause = () => {
      if (voice.current === next) voice.current = null;
      setPlaying((now) => (now === name ? null : now));
    };
    voice.current = next;
    setPlaying(name);
    next.play().catch(() => setPlaying(null));
  };
  return { playing, toggle };
}
export type Player = ReturnType<typeof usePlayer>;

export function Listen({ on, onClick, className }: { on: boolean; onClick: () => void; className?: string }) {
  const w = useT().welcome;
  const Icon = on ? Pause : Play;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("group inline-flex items-center gap-3 min-h-12 pr-2 font-semibold", className)}
    >
      <span className="grid place-items-center h-12 w-12 rounded-full bg-signal-deep text-white transition-transform duration-150 group-active:scale-95">
        <Icon className="h-5 w-5" fill="currentColor" aria-hidden />
      </span>
      {on ? w.stop : w.listen}
    </button>
  );
}
