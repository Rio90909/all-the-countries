import { SourceRecord } from '../types/content';

/**
 * Central source registry for EarthQuest V4 offline reference & starter layer datasets.
 * All titles, publishers, URLs, and verification states reflect actual checked availability:
 * never fabricate URLs or claim verified URL access when blocked/unavailable.
 */
export const SOURCE_REGISTRY: SourceRecord[] = [
  {
    id: 'worldbank-sp-pop-totl-2023',
    publisher: 'World Bank Open Data',
    title: 'Population, total (SP.POP.TOTL, 2023 annual series)',
    url: 'https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?date=2023',
    referenceYear: 2023,
    accessedAt: '2026-12-17',
    license: 'CC BY-4.0',
    verification: 'verified',
    note: 'Fetched JSON API series for year 2023 during V4 build preparation; territories absent from series are marked No verified data.',
  },
  {
    id: 'pbs-census-2023',
    publisher: 'Pakistan Bureau of Statistics',
    title: '7th Population & Housing Census 2023 — Announcement of Results (241,499,431)',
    url: 'https://www.pbs.gov.pk/wp-content/uploads/2020/07/National-Census-Report-2023.pdf',
    referenceYear: 2023,
    accessedAt: '2026-12-17',
    license: null,
    verification: 'verified',
    note: 'Official Pakistan national census figure; kept separate from the World Bank SP.POP.TOTL international series.',
  },
  {
    id: 'tdap-travel-guide',
    publisher: 'Trade Development Authority of Pakistan',
    title: 'Pakistan Travel Guide',
    url: 'https://tdap.gov.pk/travel-guide/',
    referenceYear: 2024,
    accessedAt: '2026-12-17',
    license: null,
    verification: 'verified',
    note: 'Reachable official reference used for Pakistan travel & cultural overview context.',
  },
  {
    id: 'ungegn-islamabad',
    publisher: 'United Nations Group of Experts on Geographical Names (UNGEGN)',
    title: 'World Geographical Names — Islamabad (Details #99)',
    url: 'https://ungegn.un.org/dashboard/cities/details?id=99',
    referenceYear: 2024,
    accessedAt: '2026-12-17',
    license: null,
    verification: 'verified',
    note: 'Provides Islamabad place name and Urdu script reference.',
  },
  {
    id: 'getty-tgn-lahore',
    publisher: 'Getty Research Institute — Thesaurus of Geographic Names',
    title: 'TGN Record 7001560: Lahore, Pakistan',
    url: 'https://www.getty.edu/vow/TGNFullDisplay?english=Y&find=&nation=&place=&subjectid=7001560',
    referenceYear: 2024,
    accessedAt: '2026-12-17',
    license: null,
    verification: 'verified',
    note: 'Reachable geographic authority entry for Lahore.',
  },
  {
    id: 'sbp-currency-history',
    publisher: 'State Bank of Pakistan Museum',
    title: 'History of Pakistani Currency & 1948 Overprinted Notes',
    url: 'https://archive.sbp.org.pk/Museum/crncy_pakistan.htm',
    referenceYear: 1948,
    accessedAt: null,
    license: null,
    verification: 'review-required',
    note: 'Original URL returned HTTP 403 from the build container; curated note requires direct physical/browser check.',
  },
  {
    id: 'presidency-former-presidents',
    publisher: 'Office of the President of Pakistan',
    title: 'Former Presidents of Pakistan',
    url: 'https://www.president.gov.pk/former-presidents',
    referenceYear: null,
    accessedAt: null,
    license: null,
    verification: 'review-required',
    note: 'Official URL timed out from container; historical leadership entries are marked review-required until browser verification.',
  },
  {
    id: 'auqaf-badshahi-mosque',
    publisher: 'Auqaf & Religious Affairs Department, Government of Punjab',
    title: 'Badshahi Mosque Lahore',
    url: 'https://auqaf.punjab.gov.pk/badshahi-mosque',
    referenceYear: null,
    accessedAt: null,
    license: null,
    verification: 'review-required',
    note: 'Official URL unreachable from container; retained as attributed reference requiring direct check.',
  },
  {
    id: 'natural-earth-world-atlas',
    publisher: 'Natural Earth / world-atlas',
    title: 'world-atlas countries-110m TopoJSON (bundled)',
    url: 'https://github.com/topojson/world-atlas',
    referenceYear: 2023,
    accessedAt: '2026-12-17',
    license: 'Public Domain (Natural Earth)',
    verification: 'verified',
    note: 'Bundled locally inside node_modules/world-atlas for 100% offline boundary and geometry rendering.',
  },
  {
    id: 'earthquest-culinary-original',
    publisher: 'EarthQuest Editorial Compilation',
    title: 'Original Educational Overview & Recipe Adaptation (South Asian Heritage)',
    url: null,
    referenceYear: 2026,
    accessedAt: '2026-12-17',
    license: 'Original Educational Text',
    verification: 'review-required',
    note: 'Original wording written for EarthQuest; regional dishes reflect shared South Asian culinary traditions.',
  },
];

export const SOURCE_MAP = new Map<string, SourceRecord>(
  SOURCE_REGISTRY.map((src) => [src.id, src]),
);

export function getSourceById(id: string): SourceRecord | undefined {
  return SOURCE_MAP.get(id);
}
