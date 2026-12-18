import { useMemo, useState } from 'react';
import {
  BookOpen,
  Building2,
  ChevronDown,
  ChevronUp,
  Coins,
  ExternalLink,
  History,
  Landmark,
  Languages,
  MapPin,
  Sparkles,
  UserCheck,
  Utensils,
} from 'lucide-react';
import { STARTER_CITIES } from '../data/cities';
import { PAKISTAN_REFERENCE_CONTENT } from '../data/countries/pakistan';
import { POPULATION_MAP } from '../data/population';
import { getSourceById } from '../data/sources';
import { CityRecord, VerificationStatus } from '../types/content';
import { CameraViewMode } from '../utils/globeCameraController';
import { calculateYearsSinceDate } from '../utils/contentValidation';

interface PakistanReferenceProps {
  onFocusCoords?: (
    lat: number,
    lng: number,
    label?: string,
    options?: { view?: CameraViewMode; durationMs?: number; markerMode?: 'beacon' | 'mountain' },
  ) => void;
  onSelectCity?: (city: CityRecord) => void;
}

type SectionKey =
  | 'overview'
  | 'cities'
  | 'languages'
  | 'currency'
  | 'leadership'
  | 'food'
  | 'landmarks'
  | 'history'
  | 'facts'
  | 'sources';

function VerificationBadge({ status }: { status: VerificationStatus }) {
  const styles: Record<VerificationStatus, string> = {
    verified: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    approximate: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
    'review-required': 'border-amber-500/40 bg-amber-500/15 text-amber-200',
    disputed: 'border-rose-500/40 bg-rose-500/15 text-rose-200',
    unavailable: 'border-slate-600 bg-slate-800 text-slate-300',
  };
  const labels: Record<VerificationStatus, string> = {
    verified: 'Verified',
    approximate: 'Approximate',
    'review-required': 'Review note',
    disputed: 'Disputed',
    unavailable: 'Unavailable',
  };

  return (
    <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${styles[status]}`}>
      {labels[status]}
    </span>
  );
}

export function PakistanReference({ onFocusCoords, onSelectCity }: PakistanReferenceProps) {
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    overview: true,
    cities: false,
    languages: false,
    currency: false,
    leadership: false,
    food: false,
    landmarks: false,
    history: false,
    facts: false,
    sources: false,
  });

  const data = PAKISTAN_REFERENCE_CONTENT;
  const yearsSinceIndependence = useMemo(
    () => calculateYearsSinceDate(data.overview.independenceDate),
    [data.overview.independenceDate],
  );
  const wbPop = POPULATION_MAP.get(data.overview.worldBankPopulation2023Id);

  const pakistanCities = useMemo(() => {
    const cityMap = new Map(STARTER_CITIES.map((c) => [c.id, c]));
    return data.cityIds.map((id) => cityMap.get(id)).filter((c): c is CityRecord => Boolean(c));
  }, [data.cityIds]);

  const referencedSources = useMemo(() => {
    const ids = new Set<string>();
    data.overview.officialCensusPopulation2023.sourceIds.forEach((s) => ids.add(s));
    wbPop?.sourceIds.forEach((s) => ids.add(s));
    data.languages.forEach((x) => x.sourceIds.forEach((s) => ids.add(s)));
    data.currencies.forEach((x) => x.sourceIds.forEach((s) => ids.add(s)));
    data.currencyHistory.forEach((x) => x.sourceIds.forEach((s) => ids.add(s)));
    data.leadership.forEach((x) => x.sourceIds.forEach((s) => ids.add(s)));
    data.facts.forEach((x) => x.sourceIds.forEach((s) => ids.add(s)));
    data.foods.forEach((x) => x.sourceIds.forEach((s) => ids.add(s)));
    data.recipes.forEach((x) => x.sourceIds.forEach((s) => ids.add(s)));
    data.landmarks.forEach((x) => x.sourceIds.forEach((s) => ids.add(s)));
    data.historyEvents.forEach((x) => x.sourceIds.forEach((s) => ids.add(s)));
    pakistanCities.forEach((c) => c.sourceIds.forEach((s) => ids.add(s)));

    return Array.from(ids)
      .map((id) => getSourceById(id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
  }, [data, wbPop, pakistanCities]);

  const toggle = (key: SectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderSection = (
    key: SectionKey,
    title: string,
    subtitle: string,
    Icon: typeof BookOpen,
    body: React.ReactNode,
  ) => {
    const isOpen = openSections[key];
    return (
      <div
        key={key}
        className="rounded-xl border border-slate-800/90 bg-[#080F23] overflow-hidden"
      >
        <button
          type="button"
          onClick={() => toggle(key)}
          aria-expanded={isOpen}
          data-testid={`pk-ref-toggle-${key}`}
          className="flex min-h-[46px] w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-800/40 transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Icon className="h-4 w-4 text-emerald-300 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">{title}</div>
              <div className="text-[11px] text-slate-400 truncate">{subtitle}</div>
            </div>
          </div>
          {isOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
          )}
        </button>

        {isOpen && (
          <div className="border-t border-slate-800/80 px-3 py-2.5 text-xs text-slate-200 space-y-2.5">
            {body}
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      aria-label="Pakistan Reference Atlas"
      data-testid="pakistan-reference-sections"
      className="mt-4 border-t border-slate-800/90 pt-3.5 space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="font-display text-sm font-bold text-emerald-200">
            Pakistan Deep Reference
          </h4>
          <p className="text-[11px] text-slate-400">
            Offline-readable cities, languages, money, leadership, food, landmarks &amp; sources.
          </p>
        </div>
      </div>

      {renderSection(
        'overview',
        'Overview & Population Figures',
        `${data.overview.officialCensusPopulation2023.value.toLocaleString()} (2023 Census)`,
        BookOpen,
        <>
          <p className="leading-relaxed text-slate-200">{data.overview.summary}</p>
          <dl className="grid grid-cols-1 gap-2 rounded-lg border border-slate-800 bg-[#050A18] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-400">Years since independence (1947-08-14)</dt>
              <dd className="font-mono font-bold text-emerald-300 tabular-nums">
                {yearsSinceIndependence !== null ? `${yearsSinceIndependence} years` : '1947-08-14'}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 border-t border-slate-800/70 pt-1.5">
              <dt className="text-slate-400">PBS National Census (2023)</dt>
              <dd className="flex items-center gap-1.5 font-mono text-white tabular-nums">
                <span>{data.overview.officialCensusPopulation2023.value.toLocaleString()}</span>
                <VerificationBadge status={data.overview.officialCensusPopulation2023.verification} />
              </dd>
            </div>
            {wbPop && wbPop.value !== null && (
              <div className="flex flex-wrap items-center justify-between gap-1 border-t border-slate-800/70 pt-1.5">
                <dt className="text-slate-400">World Bank SP.POP.TOTL (2023)</dt>
                <dd className="flex items-center gap-1.5 font-mono text-sky-200 tabular-nums">
                  <span>{wbPop.value.toLocaleString()}</span>
                  <VerificationBadge status={wbPop.verification} />
                </dd>
              </div>
            )}
          </dl>
          <p className="text-[11px] text-slate-400">
            Note: National census enumerations and annual international World Bank estimates use separate methodologies and are shown side-by-side rather than merged.
          </p>
        </>,
      )}

      {renderSection(
        'cities',
        `Cities (${pakistanCities.length})`,
        pakistanCities.map((c) => c.name).join(', '),
        Building2,
        <div className="space-y-2">
          {pakistanCities.map((city) => (
            <div
              key={city.id}
              className="flex items-start justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#050A18] p-2.5"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-semibold text-white">{city.name}</span>
                  {city.nativeName && (
                    <span
                      lang="ur"
                      dir={city.nativeDir ?? 'rtl'}
                      className="text-xs font-medium text-emerald-300"
                    >
                      {city.nativeName}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-300 leading-relaxed">{city.fact}</p>
                <p className="mt-1 font-mono text-[10px] text-slate-400 tabular-nums">
                  {city.lat.toFixed(4)}°, {city.lng.toFixed(4)}°
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  onSelectCity?.(city);
                  onFocusCoords?.(city.lat, city.lng, city.name, { view: 'city' });
                }}
                aria-label={`Locate ${city.name} on globe`}
                className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 text-[11px] font-semibold text-sky-300 hover:bg-slate-700"
              >
                <MapPin className="h-3 w-3" aria-hidden="true" />
                <span>Locate</span>
              </button>
            </div>
          ))}
        </div>,
      )}

      {renderSection(
        'languages',
        `Languages (${data.languages.length})`,
        'Urdu (National), English (Official) & regional scripts',
        Languages,
        <div className="space-y-2">
          {data.languages.map((lang) => (
            <div
              key={lang.id}
              className="rounded-lg border border-slate-800/80 bg-[#050A18] p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-semibold text-white">{lang.name}</span>
                  <span
                    lang={lang.languageId}
                    dir={lang.direction}
                    className="text-sm font-medium text-sky-300"
                  >
                    {lang.nativeName}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300 capitalize">
                    {lang.roles.join(', ')}
                  </span>
                  <VerificationBadge status={lang.verification} />
                </div>
              </div>
              <p className="mt-1 text-[11px] text-slate-300 leading-relaxed">{lang.note}</p>
              <p className="mt-0.5 text-[10px] text-slate-400">Script: {lang.script}</p>
            </div>
          ))}
        </div>,
      )}

      {renderSection(
        'currency',
        'Currency & Earlier Money',
        'Pakistani Rupee (PKR) & 1948 transitional notes',
        Coins,
        <div className="space-y-2">
          {data.currencies.map((cur) => (
            <div
              key={cur.id}
              className="rounded-lg border border-emerald-500/30 bg-[#050A18] p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white">
                  {cur.name} ({cur.code} · {cur.symbol})
                </span>
                <VerificationBadge status={cur.verification} />
              </div>
              <p className="mt-1 text-[11px] text-slate-300 leading-relaxed">{cur.note}</p>
            </div>
          ))}
          {data.currencyHistory.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-slate-800/80 bg-[#050A18] p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sky-200">{item.title}</span>
                <VerificationBadge status={item.verification} />
              </div>
              <p className="mt-1 text-[11px] text-slate-300 leading-relaxed">{item.description}</p>
            </div>
          ))}
        </div>,
      )}

      {renderSection(
        'leadership',
        `People & Leadership (${data.leadership.length})`,
        'Historical founders & constitutional officeholders',
        UserCheck,
        <div className="space-y-2">
          {data.leadership.map((ldr) => (
            <div
              key={ldr.id}
              className="rounded-lg border border-slate-800/80 bg-[#050A18] p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-white">{ldr.name}</span>
                  <span className="ml-2 text-[11px] text-emerald-300">{ldr.office}</span>
                </div>
                <VerificationBadge status={ldr.verification} />
              </div>
              <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                {ldr.startDate} to {ldr.endDate}
              </p>
              <p className="mt-1 text-[11px] text-slate-300 leading-relaxed">{ldr.note}</p>
            </div>
          ))}
        </div>,
      )}

      {renderSection(
        'food',
        `Food & 1 Home Recipe (${data.foods.length} dishes)`,
        'Chicken Karahi, Biryani, Chapli Kebab & 2-serving recipe',
        Utensils,
        <div className="space-y-2.5">
          {data.foods.map((food) => (
            <div
              key={food.id}
              className="rounded-lg border border-slate-800/80 bg-[#050A18] p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white">{food.name}</span>
                <span className="text-[10px] text-amber-200">{food.region}</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-300 leading-relaxed">{food.description}</p>
              <p className="mt-1 text-[10px] text-slate-400">{food.sharedHeritageNote}</p>
            </div>
          ))}

          {data.recipes.map((recipe) => (
            <div
              key={recipe.id}
              className="rounded-lg border border-amber-500/30 bg-[#070E20] p-2.5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-amber-200">{recipe.title}</span>
                <span className="text-[10px] text-slate-300">
                  Serves {recipe.servings} · {recipe.prepSummary}
                </span>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-white">Ingredients</p>
                <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[11px] text-slate-300">
                  {recipe.ingredients.map((ing) => (
                    <li key={ing}>{ing}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-white">Steps</p>
                <ol className="mt-1 list-decimal pl-4 space-y-0.5 text-[11px] text-slate-300">
                  {recipe.steps.map((st) => (
                    <li key={st}>{st}</li>
                  ))}
                </ol>
              </div>
              {recipe.allergens.length > 0 && (
                <p className="text-[10px] text-slate-400">Notes: {recipe.allergens.join(' · ')}</p>
              )}
            </div>
          ))}
        </div>,
      )}

      {renderSection(
        'landmarks',
        `Famous Places (${data.landmarks.length})`,
        'Faisal Mosque, K2, Badshahi Mosque & Minar-e-Pakistan',
        Landmark,
        <div className="space-y-2">
          {data.landmarks.map((lm) => (
            <div
              key={lm.id}
              className="flex items-start justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#050A18] p-2.5"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-white">{lm.name}</span>
                  {lm.elevationOrYear && (
                    <span className="text-[10px] font-mono text-sky-300">{lm.elevationOrYear}</span>
                  )}
                  <VerificationBadge status={lm.verification} />
                </div>
                <p className="mt-1 text-[11px] text-slate-300 leading-relaxed">{lm.summary}</p>
                <p className="mt-0.5 text-[10px] text-slate-400">{lm.coordNote}</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onFocusCoords?.(lm.lat, lm.lng, lm.name, {
                    view: 'landmark',
                    markerMode: lm.id === 'landmark-pk-k2' ? 'mountain' : 'beacon',
                  })
                }
                aria-label={`Locate ${lm.name} on globe`}
                className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 text-[11px] font-semibold text-sky-300 hover:bg-slate-700"
              >
                <MapPin className="h-3 w-3" aria-hidden="true" />
                <span>Locate</span>
              </button>
            </div>
          ))}
        </div>,
      )}

      {renderSection(
        'history',
        `History 1026–2026 (${data.historyEvents.length})`,
        'Distinguishes earlier polities from the 1947+ modern state',
        History,
        <div className="space-y-2">
          {data.historyEvents.map((ev) => (
            <div
              key={ev.id}
              className="rounded-lg border border-slate-800/80 bg-[#050A18] p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-mono text-xs font-bold text-emerald-300 tabular-nums">
                  {ev.date}
                </span>
                <div className="flex items-center gap-1">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      ev.scope === 'modern-state'
                        ? 'bg-sky-500/15 text-sky-200 border border-sky-500/35'
                        : 'bg-slate-800 text-slate-300 border border-slate-700'
                    }`}
                  >
                    {ev.scope === 'modern-state' ? 'Modern State' : 'Earlier Polity'}
                  </span>
                  <VerificationBadge status={ev.verification} />
                </div>
              </div>
              <p className="mt-1 font-semibold text-white">{ev.title}</p>
              <p className="mt-0.5 text-[11px] text-slate-300 leading-relaxed">{ev.summary}</p>
            </div>
          ))}
        </div>,
      )}

      {renderSection(
        'facts',
        `Interesting Facts (${data.facts.length})`,
        'Verified geography, census, craft & capital milestones',
        Sparkles,
        <div className="space-y-2">
          {data.facts.map((fact) => (
            <div
              key={fact.id}
              className="rounded-lg border border-slate-800/80 bg-[#050A18] p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white">{fact.title}</span>
                <VerificationBadge status={fact.verification} />
              </div>
              <p className="mt-1 text-[11px] text-slate-300 leading-relaxed">{fact.text}</p>
            </div>
          ))}
        </div>,
      )}

      {renderSection(
        'sources',
        `Sources & Verification (${referencedSources.length})`,
        'Offline-readable titles, publishers & status labels',
        ExternalLink,
        <div className="space-y-2">
          {referencedSources.map((src) => (
            <div
              key={src.id}
              className="rounded-lg border border-slate-800/80 bg-[#050A18] p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-semibold text-white">{src.publisher}</span>
                <VerificationBadge status={src.verification} />
              </div>
              <p className="mt-0.5 text-[11px] text-slate-200">{src.title}</p>
              {src.note && <p className="mt-0.5 text-[10px] text-slate-400">{src.note}</p>}
              {src.url && (
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-sky-300 hover:text-sky-200 underline"
                >
                  <span>Reference link (requires internet)</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          ))}
        </div>,
      )}
    </section>
  );
}
