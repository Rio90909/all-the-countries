import { useMemo, useState } from 'react';
import { Globe2, History, Layers, MapPin } from 'lucide-react';
import { CONTINENT_ORIGINS, OLD_COUNTRIES, TIMELINE_MILESTONES } from '../data/history';
import { getMilestoneForYear } from '../utils/geoMath';

interface HistoryViewProps {
  onFocusCoords: (lat: number, lng: number, label?: string) => void;
}

type HistorySection = 'timeline' | 'old' | 'continents';

const QUICK_YEARS = [1026, 1200, 1453, 1492, 1648, 1776, 1947, 1991, 2026];

export function HistoryView({ onFocusCoords }: HistoryViewProps) {
  const [section, setSection] = useState<HistorySection>('timeline');
  const [year, setYear] = useState<number>(2026);
  const [selectedOldId, setSelectedOldId] = useState<string | null>(null);
  const [selectedContinentId, setSelectedContinentId] = useState<string | null>(null);

  const activeMilestone = useMemo(
    () => getMilestoneForYear(year, TIMELINE_MILESTONES),
    [year],
  );

  const activeEmpiresInYear = useMemo(
    () => OLD_COUNTRIES.filter((c) => year >= c.startYear && year <= c.endYear),
    [year],
  );

  const handleYearChange = (nextYear: number) => {
    setYear(nextYear);
    const milestone = getMilestoneForYear(nextYear, TIMELINE_MILESTONES);
    onFocusCoords(milestone.lat, milestone.lng, milestone.focusPlace);
  };

  return (
    <div className="flex flex-col gap-3.5">
      <div>
        <h2 className="font-display text-xl font-bold text-white">World & Name History</h2>
        <p className="text-xs text-slate-400 mt-1">
          Scrub 1,000 years of borders, vanished countries, and continent names.
        </p>
      </div>

      {/* Sub-mode Segmented Control */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-[#080E20] p-1">
        <button
          type="button"
          onClick={() => setSection('timeline')}
          aria-pressed={section === 'timeline'}
          className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            section === 'timeline' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
          }`}
        >
          <History className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Timeline</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('old')}
          aria-pressed={section === 'old'}
          className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            section === 'old' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
          }`}
        >
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Old Countries</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('continents')}
          aria-pressed={section === 'continents'}
          className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            section === 'continents' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
          }`}
        >
          <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Continents</span>
        </button>
      </div>

      {/* TIMELINE SECTION */}
      {section === 'timeline' && (
        <div className="flex flex-col gap-3">
          <div className="rounded-2xl border border-slate-700/60 bg-[#0C142B] p-4">
            <div className="flex items-baseline justify-between">
              <label htmlFor="history-year-slider" className="text-xs font-semibold text-slate-300">
                Timeline Year
              </label>
              <span
                data-testid="history-year-display"
                className="font-mono text-2xl font-bold text-sky-300 tabular-nums"
              >
                {year}
              </span>
            </div>

            <input
              id="history-year-slider"
              type="range"
              min={1026}
              max={2026}
              step={1}
              value={year}
              onChange={(e) => handleYearChange(Number(e.target.value))}
              className="mt-3 h-2 w-full cursor-pointer accent-sky-400"
            />

            <div className="mt-1.5 flex justify-between font-mono text-[11px] text-slate-400 tabular-nums">
              <span>1026</span>
              <span>1526</span>
              <span>2026</span>
            </div>

            {/* Quick Milestone Jump Buttons */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {QUICK_YEARS.map((qy) => {
                const isNear = activeMilestone.year === qy;
                return (
                  <button
                    key={qy}
                    type="button"
                    onClick={() => handleYearChange(qy)}
                    className={`min-h-[36px] rounded-lg px-2.5 py-1 font-mono text-xs font-semibold tabular-nums transition-colors ${
                      year === qy
                        ? 'bg-sky-500 text-slate-950'
                        : isNear
                          ? 'border border-sky-400/50 bg-sky-500/15 text-sky-200'
                          : 'border border-slate-800 bg-[#080E20] text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {qy}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Nearest Milestone Card */}
          <div className="rounded-2xl border border-slate-800 bg-[#0A1024] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold text-amber-300 tabular-nums">
                {activeMilestone.year} · {activeMilestone.focusPlace}
              </span>
              <button
                type="button"
                onClick={() =>
                  onFocusCoords(activeMilestone.lat, activeMilestone.lng, activeMilestone.focusPlace)
                }
                aria-label={`Locate ${activeMilestone.focusPlace} on globe`}
                className="flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-slate-700"
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Locate</span>
              </button>
            </div>
            <h3 className="font-display text-lg font-bold text-white mt-1.5">
              {activeMilestone.title}
            </h3>
            <p className="text-xs leading-relaxed text-slate-300 mt-1.5">{activeMilestone.fact}</p>

            {activeEmpiresInYear.length > 0 && (
              <div className="mt-3 border-t border-slate-800 pt-2.5">
                <p className="text-[11px] font-semibold text-slate-400 mb-1.5">
                  Historical powers active around {year}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeEmpiresInYear.map((emp) => (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => {
                        setSelectedOldId(emp.id);
                        setSection('old');
                        onFocusCoords(emp.lat, emp.lng, emp.name);
                      }}
                      className="rounded-lg border border-slate-700/80 bg-[#0D152E] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-sky-400/50"
                    >
                      {emp.symbol} {emp.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* OLD COUNTRIES SECTION */}
      {section === 'old' && (
        <div className="flex flex-col gap-2.5">
          {OLD_COUNTRIES.map((old) => {
            const active = selectedOldId === old.id;
            return (
              <button
                key={old.id}
                type="button"
                onClick={() => {
                  setSelectedOldId(old.id);
                  onFocusCoords(old.lat, old.lng, old.name);
                }}
                className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
                  active
                    ? 'border-sky-400 bg-sky-500/12'
                    : 'border-slate-800/90 bg-[#0A1024] hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="text-2xl leading-none" aria-hidden="true">
                      {old.symbol}
                    </span>
                    <div>
                      <h3 className="font-display font-bold text-base text-white">{old.name}</h3>
                      <p className="font-mono text-[11px] text-amber-300 tabular-nums">
                        {old.era} · {old.capital}
                      </p>
                    </div>
                  </div>
                  <MapPin className="h-4 w-4 text-sky-400 shrink-0 mt-1" aria-hidden="true" />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">{old.fact}</p>
                <p className="mt-1 text-[11px] text-slate-400">Region: {old.region}</p>
              </button>
            );
          })}
        </div>
      )}

      {/* CONTINENT NAME ORIGINS SECTION */}
      {section === 'continents' && (
        <div className="flex flex-col gap-2.5">
          {CONTINENT_ORIGINS.map((cont) => {
            const active = selectedContinentId === cont.id;
            return (
              <button
                key={cont.id}
                type="button"
                onClick={() => {
                  setSelectedContinentId(cont.id);
                  onFocusCoords(cont.lat, cont.lng, cont.name);
                }}
                className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
                  active
                    ? 'border-sky-400 bg-sky-500/12'
                    : 'border-slate-800/90 bg-[#0A1024] hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-base text-white">{cont.name}</h3>
                    <p className="text-xs text-sky-300 mt-0.5">
                      {cont.rootWord} · {cont.originLanguage}
                    </p>
                  </div>
                  <MapPin className="h-4 w-4 text-sky-400 shrink-0 mt-1" aria-hidden="true" />
                </div>
                <p className="mt-1.5 text-xs font-medium text-amber-200">
                  Meaning: {cont.meaning}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{cont.fact}</p>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
