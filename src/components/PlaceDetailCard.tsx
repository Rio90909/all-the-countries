import { Check, Compass, MapPin, X } from 'lucide-react';
import { POPULATION_MAP } from '../data/population';
import { CityRecord } from '../types/content';
import { Place, RecognitionStatus } from '../types/earthquest';
import { CameraViewMode } from '../utils/globeCameraController';
import { PakistanReference } from './PakistanReference';

interface PlaceDetailCardProps {
  place: Place;
  isLearned: boolean;
  onToggleLearned: (id: string) => void;
  onClose: () => void;
  onFocusGlobe: (place: Place) => void;
  onFocusCoords?: (
    lat: number,
    lng: number,
    label?: string,
    options?: { view?: CameraViewMode; durationMs?: number; markerMode?: 'beacon' | 'mountain' },
  ) => void;
  onSelectCity?: (city: CityRecord) => void;
  onStartPakistanJourney?: () => void;
}

const STATUS_STYLES: Record<RecognitionStatus, string> = {
  Recognized: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  'Partly Recognized': 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  Territory: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  'Special Administrative Region': 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
  Disputed: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  'Special Continent': 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
};

export function PlaceDetailCard({
  place,
  isLearned,
  onToggleLearned,
  onClose,
  onFocusGlobe,
  onFocusCoords,
  onSelectCity,
  onStartPakistanJourney,
}: PlaceDetailCardProps) {
  const popRecord = POPULATION_MAP.get(place.id);
  const popDisplay =
    popRecord && popRecord.value !== null
      ? popRecord.value.toLocaleString()
      : place.id === 'antarctica'
        ? place.population
        : 'No verified data';

  const popSublabel =
    popRecord && popRecord.value !== null
      ? `${popRecord.year} · World Bank`
      : popRecord?.coverageNote ?? 'Unavailable in 2023 World Bank series';

  return (
    <div
      data-testid="place-detail-card"
      className="rounded-2xl border border-slate-700/60 bg-[#0D142B] p-4 shadow-xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-4xl leading-none select-none shrink-0" role="img" aria-label={`${place.name} flag`}>
            {place.flag}
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-xl font-bold text-white truncate">{place.name}</h3>
            <p className="text-xs text-slate-400">
              {place.continent} · <span className={STATUS_STYLES[place.status] + ' inline-block rounded px-1.5 py-0.5 text-[11px] font-medium border'}>{place.status}</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${place.name} details`}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white transition-colors shrink-0"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-800/90 pt-3.5 text-sm">
        <div>
          <dt className="text-xs text-slate-400">Capital</dt>
          <dd className="font-medium text-white mt-0.5">{place.capital}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-400">Population</dt>
          <dd className="font-mono font-medium text-white tabular-nums mt-0.5">{popDisplay}</dd>
          <dd className="text-[10px] text-slate-400 mt-0.5 leading-snug">{popSublabel}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-400">Language</dt>
          <dd className="font-medium text-slate-200 mt-0.5">{place.language}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-400">Currency</dt>
          <dd className="font-medium text-slate-200 mt-0.5">{place.currency}</dd>
        </div>
      </dl>

      {place.funFact && (
        <div className="mt-3.5 rounded-xl border border-sky-500/25 bg-sky-500/10 p-3 text-xs leading-relaxed text-sky-100">
          <p className="font-semibold text-sky-300 mb-0.5">Quick Fact</p>
          <p>{place.funFact}</p>
        </div>
      )}

      {place.whyHidden && (
        <div className="mt-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
          <p className="font-semibold text-amber-300 mb-1">Why it is {place.status.toLowerCase()}</p>
          <p>{place.whyHidden}</p>
          {place.sovereigntyNote && (
            <p className="mt-1.5 text-[11px] text-amber-200/80">{place.sovereigntyNote}</p>
          )}
        </div>
      )}

      {place.id === 'pakistan' && onStartPakistanJourney && (
        <button
          type="button"
          onClick={onStartPakistanJourney}
          data-testid="start-pakistan-journey-detail"
          className="mt-3.5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/20 px-4 py-2.5 text-sm font-bold text-emerald-200 hover:bg-emerald-500/30 transition-colors"
        >
          <Compass className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          <span>Start Pakistan Journey</span>
        </button>
      )}

      <div className="mt-3.5 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => onToggleLearned(place.id)}
          className={`flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
            isLearned
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
              : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
          }`}
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          <span>{isLearned ? 'Learned' : 'Mark Learned'}</span>
        </button>

        <button
          type="button"
          onClick={() => onFocusGlobe(place)}
          className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap"
        >
          <MapPin className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <span>Locate</span>
        </button>
      </div>

      {place.id === 'pakistan' && (
        <PakistanReference onFocusCoords={onFocusCoords} onSelectCity={onSelectCity} />
      )}
    </div>
  );
}
