import { Building2, MapPin, X } from 'lucide-react';
import { getSourceById } from '../data/sources';
import { CityRecord, CityRole } from '../types/content';
import { Place } from '../types/earthquest';
import { PLACE_MAP } from '../utils/placeRegistry';

interface CityDetailCardProps {
  city: CityRecord;
  onLocateCity: (city: CityRecord) => void;
  onSelectParentCountry?: (place: Place) => void;
  onClose: () => void;
}

const ROLE_LABELS: Record<CityRole, string> = {
  'national-capital': 'National Capital',
  'federal-capital': 'Federal Capital',
  'provincial-capital': 'Provincial Capital',
  'major-city': 'Major City',
  'cultural-center': 'Cultural Center',
  'port-city': 'Port City',
};

export function CityDetailCard({
  city,
  onLocateCity,
  onSelectParentCountry,
  onClose,
}: CityDetailCardProps) {
  const parentCountry = PLACE_MAP.get(city.placeId);
  const sources = city.sourceIds
    .map((id) => getSourceById(id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  return (
    <div
      data-testid="city-detail-card"
      className="rounded-2xl border border-emerald-500/45 bg-[#0C172B] p-4 shadow-xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-300">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h3 className="font-display text-lg font-bold text-white">{city.name}</h3>
              {city.nativeName && (
                <span
                  lang={city.nativeDir === 'rtl' ? 'ur' : undefined}
                  dir={city.nativeDir ?? 'auto'}
                  className="text-sm font-semibold text-emerald-200"
                >
                  {city.nativeName}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              {parentCountry ? (
                <span>
                  {parentCountry.flag} {parentCountry.name}
                </span>
              ) : (
                city.placeId
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${city.name} details`}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white shrink-0"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Roles */}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {city.roles.map((role) => (
          <span
            key={role}
            className="rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-200"
          >
            {ROLE_LABELS[role] ?? role}
          </span>
        ))}
      </div>

      {/* Population & Coordinates */}
      <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-800/80 pt-2.5 text-xs">
        <div>
          <dt className="text-slate-400">Population</dt>
          <dd className="font-mono font-medium text-white mt-0.5">
            {city.population !== null
              ? `${city.population.toLocaleString()}${city.populationYear ? ` (${city.populationYear})` : ''}`
              : 'Not in starter snapshot'}
          </dd>
        </div>
        <div>
          <dt className="text-slate-400">Coordinates</dt>
          <dd className="font-mono text-slate-200 mt-0.5 tabular-nums">
            {city.lat.toFixed(2)}°, {city.lng.toFixed(2)}°
          </dd>
        </div>
      </dl>

      {/* Fact */}
      <div className="mt-3 rounded-xl border border-sky-500/25 bg-sky-500/10 p-2.5 text-xs leading-relaxed text-sky-100">
        {city.fact}
      </div>

      {/* Attribution */}
      {sources.length > 0 && (
        <p className="mt-2 text-[11px] text-slate-400">
          Source: {sources.map((s) => `${s.publisher} (${s.verification})`).join(' · ')}
        </p>
      )}

      {/* Actions */}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onLocateCity(city)}
          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-300"
        >
          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Locate</span>
        </button>

        {parentCountry && onSelectParentCountry && (
          <button
            type="button"
            onClick={() => onSelectParentCountry(parentCountry)}
            className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-800/80 px-3 text-xs font-semibold text-sky-200 hover:bg-slate-700"
          >
            Open {parentCountry.name}
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] rounded-xl border border-slate-700 bg-[#080E20] px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          Close
        </button>
      </div>
    </div>
  );
}
