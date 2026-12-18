import { useEffect, useRef } from 'react';
import { Globe2, Layers, RotateCcw, X } from 'lucide-react';
import { POPULATION_BINS, POPULATION_SERIES_META } from '../data/population';
import { ContinentFilter } from '../types/earthquest';
import { GlobeLayersState, LearningFilterMode } from '../types/layers';

interface LayersPanelProps {
  open: boolean;
  layers: GlobeLayersState;
  totalPlacesCount: number;
  filteredPlacesCount: number;
  starterCitiesCount: number;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  onUpdateLayers: (updater: (prev: GlobeLayersState) => GlobeLayersState) => void;
  onResetLayers: () => void;
  onClose: () => void;
}

const CONTINENTS: ContinentFilter[] = [
  'All',
  'Asia',
  'Europe',
  'Africa',
  'North America',
  'South America',
  'Oceania',
  'Antarctica',
];

const LEARNING_FILTERS: { id: LearningFilterMode; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'learned', label: 'Learned' },
  { id: 'weak', label: 'Weak' },
];

export function LayersPanel({
  open,
  layers,
  totalPlacesCount,
  filteredPlacesCount,
  starterCitiesCount,
  triggerRef,
  onUpdateLayers,
  onResetLayers,
  onClose,
}: LayersPanelProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      window.setTimeout(() => closeButtonRef.current?.focus(), 0);
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      window.setTimeout(() => triggerRef.current?.focus(), 0);
    }
  }, [open, triggerRef]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const toggleOverlay = (key: 'borders' | 'countryNames' | 'flags' | 'cities') => {
    onUpdateLayers((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  return (
    <section
      role="region"
      aria-label="Globe Layers and Filters"
      data-testid="layers-panel"
      className="rounded-2xl border border-sky-500/35 bg-[#0A1229] p-3.5 shadow-xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Layers className="h-4 w-4 text-sky-300 shrink-0" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-white">Globe Layers</h3>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Map context: <span className="text-sky-200 font-medium">Modern World</span>
          </p>
        </div>

        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          aria-label="Close Layers panel"
          data-testid="layers-close-btn"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700/80 bg-[#0D1631] text-slate-300 hover:border-sky-400/60 hover:text-white shrink-0"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Map Style */}
      <div className="mt-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
          Map Style
        </p>
        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Map style">
          <button
            type="button"
            onClick={() => onUpdateLayers((prev) => ({ ...prev, mapStyle: 'classic' }))}
            aria-pressed={layers.mapStyle === 'classic'}
            data-testid="layer-style-classic"
            className={`min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              layers.mapStyle === 'classic'
                ? 'border-sky-400 bg-sky-500 text-slate-950'
                : 'border-slate-800 bg-[#080E20] text-slate-200 hover:border-slate-700'
            }`}
          >
            <Globe2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Classic Earth</span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateLayers((prev) => ({ ...prev, mapStyle: 'population' }))}
            aria-pressed={layers.mapStyle === 'population'}
            data-testid="layer-style-population"
            className={`min-h-[44px] flex items-center justify-center rounded-xl border px-3 text-xs font-semibold transition-colors ${
              layers.mapStyle === 'population'
                ? 'border-emerald-400 bg-emerald-400 text-slate-950'
                : 'border-slate-800 bg-[#080E20] text-slate-200 hover:border-slate-700'
            }`}
          >
            <span>Population (2023)</span>
          </button>
        </div>
      </div>

      {/* Population Legend (visible whenever Population style active) */}
      {layers.mapStyle === 'population' && (
        <div
          data-testid="population-legend"
          className="mt-2.5 rounded-xl border border-emerald-500/30 bg-[#070E20] p-2.5"
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-emerald-200">Total Population (2023)</span>
            <span className="text-slate-400">Not density</span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-slate-200">
            {POPULATION_BINS.map((bin) => (
              <div key={bin.id} className="flex items-center gap-1.5 min-w-0">
                <span
                  className="h-3 w-3 rounded-sm border border-white/20 shrink-0"
                  style={{ backgroundColor: bin.color }}
                  aria-hidden="true"
                />
                <span className="truncate">{bin.label}</span>
              </div>
            ))}
            <div className="flex items-center gap-1.5 min-w-0 col-span-2">
              <span
                className="h-3 w-3 rounded-sm border border-white/20 shrink-0"
                style={{ backgroundColor: POPULATION_SERIES_META.missingColor }}
                aria-hidden="true"
              />
              <span>No verified data (neutral gray)</span>
            </div>
          </div>
          <p className="mt-1.5 text-[10px] text-slate-400">
            Source: {POPULATION_SERIES_META.publisher} ({POPULATION_SERIES_META.seriesId},{' '}
            {POPULATION_SERIES_META.year})
          </p>
        </div>
      )}

      {/* Overlays */}
      <div className="mt-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
          Overlays
        </p>
        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Globe overlay toggles">
          <button
            type="button"
            onClick={() => toggleOverlay('borders')}
            aria-pressed={layers.borders}
            data-testid="layer-toggle-borders"
            className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
              layers.borders
                ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                : 'border-slate-800 bg-[#080E20] text-slate-400 hover:text-slate-200'
            }`}
          >
            Borders: {layers.borders ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={() => toggleOverlay('countryNames')}
            aria-pressed={layers.countryNames}
            data-testid="layer-toggle-names"
            className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
              layers.countryNames
                ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                : 'border-slate-800 bg-[#080E20] text-slate-400 hover:text-slate-200'
            }`}
          >
            Names: {layers.countryNames ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={() => toggleOverlay('flags')}
            aria-pressed={layers.flags}
            data-testid="layer-toggle-flags"
            className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
              layers.flags
                ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                : 'border-slate-800 bg-[#080E20] text-slate-400 hover:text-slate-200'
            }`}
          >
            Flags: {layers.flags ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={() => toggleOverlay('cities')}
            aria-pressed={layers.cities}
            data-testid="layer-toggle-cities"
            className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
              layers.cities
                ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                : 'border-slate-800 bg-[#080E20] text-slate-400 hover:text-slate-200'
            }`}
          >
            Cities: {layers.cities ? 'On' : 'Off'}
          </button>
        </div>

        {layers.cities && (
          <p className="mt-1.5 text-[11px] text-emerald-200/85">
            Starter Cities layer active ({starterCitiesCount} reviewed cities: 5 in Pakistan + 6 international capitals). Country count stays {totalPlacesCount}.
          </p>
        )}
      </div>

      {/* Filters */}
      <div className="mt-3">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Learning Status
          </p>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {filteredPlacesCount}/{totalPlacesCount} places
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Learning progress filter">
          {LEARNING_FILTERS.map((item) => {
            const active = layers.learningFilter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  onUpdateLayers((prev) => ({
                    ...prev,
                    learningFilter: item.id,
                  }))
                }
                aria-pressed={active}
                data-testid={`layer-learning-${item.id}`}
                className={`min-h-[40px] rounded-xl border px-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-amber-400/70 bg-amber-400 text-slate-950'
                    : 'border-slate-800 bg-[#080E20] text-slate-300 hover:border-slate-700'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <p className="mt-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
          Continent Filter
        </p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Layer continent filter">
          {CONTINENTS.map((cont) => {
            const active = layers.continent === cont;
            return (
              <button
                key={cont}
                type="button"
                onClick={() =>
                  onUpdateLayers((prev) => ({
                    ...prev,
                    continent: cont,
                  }))
                }
                aria-pressed={active}
                className={`min-h-[36px] rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-sky-400 bg-sky-500 text-slate-950'
                    : 'border-slate-800 bg-[#080E20] text-slate-300 hover:border-slate-700'
                }`}
              >
                {cont}
              </button>
            );
          })}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="mt-3 flex items-center gap-2 border-t border-slate-800/80 pt-3">
        <button
          type="button"
          onClick={onResetLayers}
          data-testid="layers-reset-btn"
          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0D1631] px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset Layers</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400"
        >
          Done
        </button>
      </div>
    </section>
  );
}
