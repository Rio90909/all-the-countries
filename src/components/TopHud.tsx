import { Flame, CheckCircle2 } from 'lucide-react';

interface TopHudProps {
  learnedCount: number;
  totalCount: number;
  currentStreak: number;
  highScore: number;
}

export function TopHud({ learnedCount, totalCount, currentStreak, highScore }: TopHudProps) {
  return (
    <header className="pointer-events-none fixed top-0 left-0 right-0 z-30 px-3 pt-2.5 sm:px-5 sm:pt-3.5">
      <div className="pointer-events-auto mx-auto flex max-w-7xl items-center justify-between gap-4 rounded-2xl border border-slate-700/45 bg-[#090E21]/92 px-3.5 py-2 shadow-lg shadow-black/40">
        <div className="flex items-center gap-2.5 shrink-0">
          <svg
            viewBox="0 0 28 28"
            className="h-7 w-7 shrink-0"
            aria-hidden="true"
          >
            <circle cx="14" cy="14" r="12" fill="#0E2A5C" stroke="#38BDF8" strokeWidth="1.6" />
            <path
              d="M9 9.5C11 7.5 15 8 16.5 10.5C18 13 21 12.5 22 14.5C21 18 17 20.5 13.5 20C11.5 19.7 11 17 9 15.5C7 14 7.5 11 9 9.5Z"
              fill="#34D399"
              opacity="0.88"
            />
            <ellipse
              cx="14"
              cy="14"
              rx="13.2"
              ry="4.8"
              transform="rotate(-22 14 14)"
              fill="none"
              stroke="#7DD3FC"
              strokeWidth="1.1"
              opacity="0.7"
            />
          </svg>
          <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap">
            EarthQuest
          </span>
        </div>

        <div className="flex items-center gap-3 sm:gap-5 text-xs sm:text-sm text-slate-300 tabular-nums">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="font-mono font-semibold text-white">{learnedCount}</span>
            <span className="text-slate-400">/ {totalCount}</span>
          </div>
          <span className="text-slate-700" aria-hidden="true">·</span>
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <Flame className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span data-testid="hud-streak" className="font-mono font-semibold text-white">
              {currentStreak}
            </span>
            <span className="hidden sm:inline text-slate-400">Streak</span>
          </div>
          <span className="hidden sm:inline text-slate-700" aria-hidden="true">·</span>
          <div className="hidden sm:flex items-center gap-1.5 whitespace-nowrap">
            <span className="text-slate-400">Best</span>
            <span className="font-mono font-semibold text-sky-300">{highScore}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
