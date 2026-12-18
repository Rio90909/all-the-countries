import { CityRecord, CountryReferenceContent, LandmarkRecord, SourceRecord } from '../types/content';
import { Place } from '../types/earthquest';
import { isValidCoordinates } from './globeCameraController';

export interface ContentValidationIssue {
  level: 'error' | 'warning';
  code: string;
  message: string;
}

export interface ContentValidationResult {
  ok: boolean;
  issues: ContentValidationIssue[];
}

export function calculateYearsSinceDate(isoDate: string, referenceDate: Date = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;

  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();

  let years = refYear - year;
  if (refMonth < month || (refMonth === month && refDay < day)) {
    years -= 1;
  }
  return years >= 0 ? years : null;
}

export function validateSourceRegistry(sources: SourceRecord[]): ContentValidationResult {
  const issues: ContentValidationIssue[] = [];
  const seen = new Set<string>();

  for (const s of sources) {
    if (!s.id || seen.has(s.id)) {
      issues.push({
        level: 'error',
        code: 'duplicate-source-id',
        message: `Duplicate or empty source ID: ${s.id}`,
      });
    }
    seen.add(s.id);

    if (s.verification === 'verified' && !s.accessedAt) {
      issues.push({
        level: 'error',
        code: 'verified-missing-access-date',
        message: `Verified source ${s.id} must declare accessedAt.`,
      });
    }
  }

  return {
    ok: issues.every((i) => i.level !== 'error'),
    issues,
  };
}

export function validateCitiesRegistry(
  cities: CityRecord[],
  places: Place[],
  sources: SourceRecord[],
): ContentValidationResult {
  const issues: ContentValidationIssue[] = [];
  const placeIds = new Set(places.map((p) => p.id));
  const sourceMap = new Map(sources.map((s) => [s.id, s]));
  const seenCities = new Set<string>();

  for (const city of cities) {
    if (!city.id || seenCities.has(city.id)) {
      issues.push({
        level: 'error',
        code: 'duplicate-city-id',
        message: `Duplicate or empty city ID: ${city.id}`,
      });
    }
    seenCities.add(city.id);

    if (!placeIds.has(city.placeId)) {
      issues.push({
        level: 'error',
        code: 'invalid-city-parent',
        message: `City ${city.id} references unknown placeId "${city.placeId}".`,
      });
    }

    if (!isValidCoordinates(city.lat, city.lng)) {
      issues.push({
        level: 'error',
        code: 'invalid-city-coords',
        message: `City ${city.id} has invalid coordinates (${city.lat}, ${city.lng}).`,
      });
    }

    if (city.verification === 'verified') {
      if (city.sourceIds.length === 0) {
        issues.push({
          level: 'error',
          code: 'verified-city-no-source',
          message: `Verified city ${city.id} must have at least one sourceId.`,
        });
      }
      for (const sid of city.sourceIds) {
        const src = sourceMap.get(sid);
        if (!src) {
          issues.push({
            level: 'error',
            code: 'unresolved-source',
            message: `City ${city.id} references unknown source "${sid}".`,
          });
        }
      }
    }
  }

  return {
    ok: issues.every((i) => i.level !== 'error'),
    issues,
  };
}

export function validateCountryReferenceContent(
  content: CountryReferenceContent,
  places: Place[],
  cities: CityRecord[],
  sources: SourceRecord[],
): ContentValidationResult {
  const issues: ContentValidationIssue[] = [];
  const placeIds = new Set(places.map((p) => p.id));
  const cityMap = new Map(cities.map((c) => [c.id, c]));
  const sourceMap = new Map(sources.map((s) => [s.id, s]));

  if (!placeIds.has(content.placeId)) {
    issues.push({
      level: 'error',
      code: 'unknown-place-id',
      message: `Country content references unknown placeId "${content.placeId}".`,
    });
  }

  const checkSources = (itemLabel: string, sourceIds: string[], verification: string) => {
    for (const sid of sourceIds) {
      const src = sourceMap.get(sid);
      if (!src) {
        issues.push({
          level: 'error',
          code: 'missing-source',
          message: `${itemLabel} references missing sourceId "${sid}".`,
        });
      } else if (verification === 'verified' && src.verification !== 'verified') {
        issues.push({
          level: 'warning',
          code: 'source-verification-mismatch',
          message: `${itemLabel} is marked verified but source "${sid}" is "${src.verification}".`,
        });
      }
    }
    if (verification === 'verified' && sourceIds.length === 0) {
      issues.push({
        level: 'error',
        code: 'verified-without-source',
        message: `${itemLabel} cannot be marked verified without sourceIds.`,
      });
    }
  };

  for (const cid of content.cityIds) {
    const city = cityMap.get(cid);
    if (!city || city.placeId !== content.placeId) {
      issues.push({
        level: 'error',
        code: 'invalid-city-ref',
        message: `City "${cid}" is missing or does not belong to "${content.placeId}".`,
      });
    }
  }

  const seenLandmarks = new Set<string>();
  const validateLandmark = (lm: LandmarkRecord) => {
    if (seenLandmarks.has(lm.id)) {
      issues.push({ level: 'error', code: 'dup-landmark', message: `Duplicate landmark ${lm.id}` });
    }
    seenLandmarks.add(lm.id);
    if (!placeIds.has(lm.placeId)) {
      issues.push({
        level: 'error',
        code: 'invalid-landmark-place',
        message: `Landmark ${lm.id} references unknown placeId "${lm.placeId}".`,
      });
    }
    if (!isValidCoordinates(lm.lat, lm.lng)) {
      issues.push({
        level: 'error',
        code: 'invalid-landmark-coords',
        message: `Landmark ${lm.id} has invalid coords (${lm.lat}, ${lm.lng}).`,
      });
    }
    checkSources(`landmark:${lm.id}`, lm.sourceIds, lm.verification);
  };
  content.landmarks.forEach(validateLandmark);

  for (const ev of content.historyEvents) {
    if (ev.year < 1026 || ev.year > 2026) {
      issues.push({
        level: 'error',
        code: 'history-out-of-range',
        message: `History event ${ev.id} year ${ev.year} is outside 1026–2026.`,
      });
    }
    checkSources(`history:${ev.id}`, ev.sourceIds, ev.verification);
  }

  for (const lang of content.languages) checkSources(`language:${lang.id}`, lang.sourceIds, lang.verification);
  for (const cur of content.currencies) checkSources(`currency:${cur.id}`, cur.sourceIds, cur.verification);
  for (const ch of content.currencyHistory) checkSources(`currencyHistory:${ch.id}`, ch.sourceIds, ch.verification);
  for (const ldr of content.leadership) {
    checkSources(`leadership:${ldr.id}`, ldr.sourceIds, ldr.verification);
    if (ldr.startDate > ldr.endDate) {
      issues.push({
        level: 'error',
        code: 'invalid-leadership-dates',
        message: `Leadership ${ldr.id} startDate ${ldr.startDate} is after endDate ${ldr.endDate}.`,
      });
    }
  }
  for (const f of content.facts) checkSources(`fact:${f.id}`, f.sourceIds, f.verification);
  for (const fd of content.foods) checkSources(`food:${fd.id}`, fd.sourceIds, fd.verification);
  for (const rec of content.recipes) checkSources(`recipe:${rec.id}`, rec.sourceIds, rec.verification);

  return {
    ok: issues.every((i) => i.level !== 'error'),
    issues,
  };
}
