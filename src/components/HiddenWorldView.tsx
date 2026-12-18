import { useMemo, useState } from 'react';
import { CheckCircle2, MapPin } from 'lucide-react';
import { Place, RecognitionStatus } from '../types/earthquest';
import { PlaceDetailCard } from './PlaceDetailCard';

interface HiddenWorldViewProps {
  hiddenPlaces: Place[];
  selectedPlace: Place | null;
  learnedIds: string[];
  onSelectPlace: (place: Place | null) => void;
  onToggleLearned: (id: string) => void;
  onFocusGlobe: (place: Place) => void;
}

const FILTERS: (RecognitionStatus | 'All')[] = [
  'All',
  'Partly Recognized',
  'Territory',
  'Special Administrative Region',
  'Disputed',
];

const BADGE_CLASS: Record<RecognitionStatus, string> = {
  Recognized: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  'Partly Recognized': 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  Territory: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  'Special Administrative Region': 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
  Disputed: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  'Special Continent': 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
};

export function HiddenWorldView({
  hiddenPlaces,
  selectedPlace,
  learnedIds,
  onSelectPlace,
  onToggleLearned,
  onFocusGlobe,
}: HiddenWorldViewProps) {
  const [statusFilter, setStatusFilter] = useState<RecognitionStatus | 'All'>('All');
  const learnedSet = useMemo(() => new Set(learnedIds), [learnedIds]);

  const list = useMemo(() => {
    if (statusFilter === 'All') return hiddenPlaces;
    return hiddenPlaces.filter((p) => p.status === statusFilter);
  }, [hiddenPlaces, statusFilter]);

  const activeHidden = selectedPlace && hiddenPlaces.some((h) => h.id === selectedPlace.id)
    ? selectedPlace
    : null;

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h2 className="font-display text-xl font-bold text-white">Hidden World & Territories</h2>
        <p className="text-xs text-slate-400 mt-1">
          Places missing from standard country lists—explained in plain English.
        </p>
      </div>

      <div role="group" aria-label="Filter hidden places by status" className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => {
          const active = statusFilter === f;
          const label = f === 'Special Administrative Region' ? 'SAR (Hong Kong)' : f;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setStatusFilter(f)}
              aria-pressed={active}
              className={`min-h-[38px] shrink-0 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-amber-400 text-slate-950'
                  : 'border border-slate-800 bg-[#0C142B] text-slate-300 hover:border-slate-700 hover:text-white'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {activeHidden && (
        <PlaceDetailCard
          place={activeHidden}
          isLearned={learnedSet.has(activeHidden.id)}
          onToggleLearned={onToggleLearned}
          onClose={() => onSelectPlace(null)}
          onFocusGlobe={onFocusGlobe}
        />
      )}

      <div className="flex flex-col gap-2.5">
        {list.map((place) => {
          const isSelected = activeHidden?.id === place.id;
          const isLearned = learnedSet.has(place.id);
          return (
            <button
              key={place.id}
              type="button"
              onClick={() => {
                onSelectPlace(place);
                onFocusGlobe(place);
              }}
              className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
                isSelected
                  ? 'border-amber-400/70 bg-amber-500/10'
                  : 'border-slate-800/90 bg-[#0A1024] hover:border-slate-700 hover:bg-slate-900/80'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-2xl leading-none shrink-0" aria-hidden="true">
                    {place.flag}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-bold text-base text-white">
                        {place.name}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-semibold border ${BADGE_CLASS[place.status]}`}
                      >
                        {place.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {place.capital} · {place.continent}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 text-slate-400">
                  {isLearned && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                  <MapPin className="h-4 w-4 text-sky-400" aria-hidden="true" />
                </div>
              </div>

              {place.whyHidden && (
                <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                  {place.whyHidden}
                </p>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
