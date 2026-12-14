import type { DomainType, EngineId, ResponseState } from './catalog';

// Rows the page reads. The ingest writes more columns. Excerpts stay in the
// table and are not loaded onto the page.

export type PromptRow = {
  id: string;
  prompt: string;
  active: boolean;
};

export type RunRow = {
  engine: EngineId;
  promptId: string;
  runAt: string;
  responseState: ResponseState;
  mentioned: boolean | null;
  position: number | null;
  citedUrls: string[];
};

export type CitationRow = {
  domain: string;
  period: string;
  engine: EngineId | 'all';
  citations: number;
  promptsCitedFor: number;
  mentionsCedargrowth: boolean | null;
  domainType: DomainType;
};

export type AeoBundle = {
  prompts: PromptRow[];
  runs: RunRow[];
  citations: CitationRow[];
};

export type RangeKey = 7 | 30 | 90 | 'all';
export type MetricKey = 'mention' | 'citation';

export type AnalyticsQuery = {
  range: RangeKey;
  engines: EngineId[];
  metric: MetricKey;
};

export type KpiModel = {
  id: string;
  label: string;
  value: string | null;
  delta: string | null;
  caption: string;
};

export type EngineModel = {
  id: EngineId;
  label: string;
  mark: string;
  empty: boolean;
  mention: string | null;
  citations: string | null;
  lastRun: string | null;
  spark: { t: number; rate: number }[];
  caption: string;
  unmeasured: string | null;
};

export type LinePoint = {
  dayIndex: number;
  t: number;
  rate: number;
  label: string;
};

export type LineSeries = {
  id: EngineId;
  mark: string;
  points: LinePoint[];
};

export type AxisTick = { t: number; label: string };

export type BarModel = {
  key: string;
  label: string;
  mark: string;
  value: number;
  width: number;
};

export type HeatStep = 0 | 1 | 2 | 3 | 4 | null;

export type HeatCell = { text: string; step: HeatStep };

export type HeatRow = { id: string; label: string; cells: HeatCell[] };

export type AeoModel = {
  unread: boolean;
  emptyCaption: string;
  kpis: KpiModel[];
  engines: EngineModel[];
  allEnginesEmpty: boolean;
  lineTitle: string;
  line: LineSeries[];
  ticks: AxisTick[];
  share: BarModel[];
  citations: BarModel[];
  heat: HeatRow[];
};

export type WeekSummary = {
  week: string;
  engine: EngineId;
  runs: number;
  answered: number;
  refused: number;
  hedged: number;
  mentionRate: number | null;
  citationRate: number | null;
  averagePosition: number | null;
};
