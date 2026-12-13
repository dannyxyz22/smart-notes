import * as React from "react";
import { ChessDayEntry } from "../data/useChessMinutes";
import { ChessChartPreset } from "../settings";
import { TitleIcon } from "./TitleIcon";

interface ChessMinutesPanelProps {
  entries: ChessDayEntry[];
  preset: ChessChartPreset;
  onPresetChange: (preset: ChessChartPreset) => Promise<void> | void;
}

interface ChessBucket {
  key: string;
  label: string;
  showLabel: boolean;
  fullLabel: string;
  tooltip: string;
  /** Maior valor diario de chessMinutes dentro do bucket (pico do periodo). */
  value: number;
  isCurrent: boolean;
}

const PERIOD_LABELS: Record<ChessChartPreset, string> = {
  month: "Último mês",
  "3months": "Últimos 3 meses",
  year: "Último ano",
  "5years": "Últimos 5 anos",
};

const PERIOD_PHRASES: Record<ChessChartPreset, string> = {
  month: "nos últimos 30 dias",
  "3months": "nos últimos 3 meses",
  year: "nos últimos 12 meses",
  "5years": "nos últimos 5 anos",
};

// O painel reaproveita as classes do grafico de tarefas para manter o mesmo
// visual; o mapeia preset -> classe apenas escolhe a largura das barras.
const CHART_CLASS: Record<ChessChartPreset, string> = {
  month: "month",
  "3months": "week",
  year: "year",
  "5years": "year",
};

const DAY_FORMATTER = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
});

const DAY_MONTH_FORMATTER = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
});

const DAY_FULL_FORMATTER = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const MONTH_SHORT_FORMATTER = new Intl.DateTimeFormat("pt-BR", {
  month: "short",
});

const MONTH_FORMATTER = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
});

function startOfDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

function addDays(value: Date, days: number): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate() + days);
}

function dayKey(value: Date): string {
  return `${value.getFullYear()}-${value.getMonth()}-${value.getDate()}`;
}

function formatMonthShort(date: Date): string {
  return MONTH_SHORT_FORMATTER.format(date).replace(/\.$/, "");
}

function formatMinutes(minutes: number): string {
  return `${minutes} min`;
}

interface PeriodRange {
  start: Date;
  end: Date;
}

function periodRange(preset: ChessChartPreset, today: Date): PeriodRange {
  if (preset === "month") {
    return { start: addDays(today, -29), end: today };
  }
  if (preset === "3months") {
    return { start: addDays(today, -90), end: today };
  }
  if (preset === "year") {
    return {
      start: new Date(today.getFullYear(), today.getMonth() - 11, 1),
      end: today,
    };
  }
  return {
    start: new Date(today.getFullYear() - 4, 0, 1),
    end: today,
  };
}

interface BucketPeak {
  value: number;
  peakDate: Date | null;
}

function peakWithin(
  byDay: Map<string, number>,
  startDate: Date,
  endDate: Date
): BucketPeak {
  let value = -Infinity;
  let peakDate: Date | null = null;
  const cursor = new Date(startDate);

  while (cursor.getTime() <= endDate.getTime()) {
    const minutes = byDay.get(dayKey(cursor));
    if (minutes !== undefined && minutes > value) {
      value = minutes;
      peakDate = new Date(cursor);
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return { value: value === -Infinity ? 0 : value, peakDate };
}

function buildAggregatedTooltip(
  fullLabel: string,
  peak: BucketPeak,
  peakFormatter: Intl.DateTimeFormat
): string {
  if (!peak.peakDate) return `${fullLabel}: sem registro`;
  if (peak.value <= 0) return `${fullLabel}: sem jogo registrado`;
  return `${fullLabel}: pico de ${formatMinutes(
    peak.value
  )} em ${peakFormatter.format(peak.peakDate)}`;
}

function buildBuckets(
  preset: ChessChartPreset,
  byDay: Map<string, number>,
  today: Date
): ChessBucket[] {
  const buckets: ChessBucket[] = [];

  if (preset === "month") {
    for (let offset = 29; offset >= 0; offset -= 1) {
      const date = addDays(today, -offset);
      const minutes = byDay.get(dayKey(date));
      const value = minutes ?? 0;
      const fullLabel = DAY_FORMATTER.format(date);

      buckets.push({
        key: dayKey(date),
        label: String(date.getDate()),
        // No mes, mostra apenas algumas datas para nao poluir o eixo.
        showLabel: buckets.length % 5 === 0 || offset === 0,
        fullLabel,
        tooltip:
          minutes === undefined
            ? `${fullLabel}: sem registro`
            : `${fullLabel}: ${formatMinutes(value)}`,
        value,
        isCurrent: offset === 0,
      });
    }
    return buckets;
  }

  if (preset === "3months") {
    // 13 semanas moveis de 7 dias; a mais recente termina hoje.
    for (let week = 12; week >= 0; week -= 1) {
      const weekEnd = addDays(today, -7 * week);
      const weekStart = addDays(today, -7 * week - 6);
      const peak = peakWithin(byDay, weekStart, weekEnd);
      const startLabel = DAY_MONTH_FORMATTER.format(weekStart);
      const endLabel = DAY_MONTH_FORMATTER.format(weekEnd);
      const fullLabel = `${startLabel} – ${endLabel}`;

      buckets.push({
        key: `week-${week}`,
        label: startLabel,
        showLabel: week % 2 === 0 || week === 0,
        fullLabel,
        tooltip: buildAggregatedTooltip(fullLabel, peak, DAY_MONTH_FORMATTER),
        value: peak.value,
        isCurrent: week === 0,
      });
    }
    return buckets;
  }

  if (preset === "year") {
    for (let offset = 11; offset >= 0; offset -= 1) {
      const monthStart = new Date(
        today.getFullYear(),
        today.getMonth() - offset,
        1
      );
      const monthLastDay = new Date(
        monthStart.getFullYear(),
        monthStart.getMonth() + 1,
        0
      );
      const rangeEnd =
        monthLastDay.getTime() > today.getTime() ? today : monthLastDay;
      const peak = peakWithin(byDay, monthStart, rangeEnd);
      const fullLabel = MONTH_FORMATTER.format(monthStart);

      buckets.push({
        key: `${monthStart.getFullYear()}-${monthStart.getMonth()}`,
        label: formatMonthShort(monthStart),
        showLabel: true,
        fullLabel,
        tooltip: buildAggregatedTooltip(fullLabel, peak, DAY_MONTH_FORMATTER),
        value: peak.value,
        isCurrent: offset === 0,
      });
    }
    return buckets;
  }

  for (let offset = 4; offset >= 0; offset -= 1) {
    const year = today.getFullYear() - offset;
    const yearStart = new Date(year, 0, 1);
    const yearLastDay = new Date(year, 11, 31);
    const rangeEnd =
      yearLastDay.getTime() > today.getTime() ? today : yearLastDay;
    const peak = peakWithin(byDay, yearStart, rangeEnd);
    const fullLabel = String(year);

    buckets.push({
      key: `year-${year}`,
      label: fullLabel,
      showLabel: true,
      fullLabel,
      tooltip: buildAggregatedTooltip(fullLabel, peak, DAY_FULL_FORMATTER),
      value: peak.value,
      isCurrent: offset === 0,
    });
  }
  return buckets;
}

function computeStreak(byDay: Map<string, number>, today: Date): number {
  const cursor = new Date(today);

  if ((byDay.get(dayKey(cursor)) ?? 0) <= 0) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  while ((byDay.get(dayKey(cursor)) ?? 0) > 0) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

export function ChessMinutesPanel({
  entries,
  preset,
  onPresetChange,
}: ChessMinutesPanelProps) {
  const todayKey = dayKey(new Date());

  const stats = React.useMemo(() => {
    const today = startOfDay(new Date());
    const byDay = new Map<string, number>();
    for (const entry of entries) {
      const key = dayKey(entry.date);
      const existing = byDay.get(key);
      if (existing === undefined || entry.minutes > existing) {
        byDay.set(key, entry.minutes);
      }
    }

    const buckets = buildBuckets(preset, byDay, today);
    const peak = buckets.reduce(
      (current, bucket) => Math.max(current, bucket.value),
      0
    );
    const maxCount = Math.max(
      1,
      ...buckets.map((bucket) => Math.max(0, bucket.value))
    );

    const range = periodRange(preset, today);
    let recorded = 0;
    let sum = 0;
    let daysPlayed = 0;
    for (const entry of entries) {
      const time = entry.date.getTime();
      if (time < range.start.getTime() || time > range.end.getTime()) continue;
      recorded += 1;
      sum += entry.minutes;
      if (entry.minutes > 0) daysPlayed += 1;
    }

    return {
      buckets,
      peak,
      maxCount,
      recorded,
      average: recorded > 0 ? sum / recorded : 0,
      daysPlayed,
      streak: computeStreak(byDay, today),
    };
  }, [entries, preset, todayKey]);

  const averageLabel = stats.average.toLocaleString("pt-BR", {
    maximumFractionDigits: 1,
  });
  const chartAriaLabel = `${PERIOD_LABELS[preset]}: pico de ${
    stats.peak
  } minutos ${PERIOD_PHRASES[preset]}. Média de ${averageLabel} minutos por dia com registro.`;

  return (
    <section
      className="smart-notes-panel smart-notes-panel-wide smart-notes-task-chart-panel"
      aria-labelledby="smart-notes-chess-chart-title"
    >
      <div className="smart-notes-panel-header-inline">
        <h2
          id="smart-notes-chess-chart-title"
          className="smart-notes-title-with-icon"
        >
          <TitleIcon icon="timer" />
          <span>Minutos de xadrez</span>
        </h2>
        <select
          className="smart-notes-panel-select"
          value={preset}
          onChange={(event) =>
            void onPresetChange(event.target.value as ChessChartPreset)
          }
          aria-label="Período do gráfico de minutos de xadrez"
          title="Período do gráfico de minutos de xadrez"
        >
          <option value="month">Último mês</option>
          <option value="3months">Últimos 3 meses</option>
          <option value="year">Último ano</option>
          <option value="5years">Últimos 5 anos</option>
        </select>
      </div>

      <div className="smart-notes-task-chart-summary">
        <div className="smart-notes-task-chart-hero">
          <span className="smart-notes-task-chart-hero-value">
            {stats.peak}
          </span>
          <span className="smart-notes-task-chart-hero-label">
            pico de minutos
            <span className="smart-notes-task-chart-hero-period">
              {PERIOD_PHRASES[preset]}
            </span>
          </span>
        </div>

        <dl className="smart-notes-task-chart-metrics">
          <div
            className="smart-notes-task-chart-metric"
            title="Média dos dias com registro de chessMinutes no período"
          >
            <dt>Média</dt>
            <dd>
              {stats.recorded > 0 ? (
                <>
                  {averageLabel}
                  <span className="smart-notes-task-chart-metric-unit">
                    min/dia
                  </span>
                </>
              ) : (
                <span className="smart-notes-task-chart-metric-empty">—</span>
              )}
            </dd>
          </div>

          <div
            className="smart-notes-task-chart-metric"
            title="Dias com pelo menos um minuto jogado no período"
          >
            <dt>Dias jogados</dt>
            <dd>
              {stats.daysPlayed > 0 ? (
                <>
                  <strong>{stats.daysPlayed}</strong>
                  <span className="smart-notes-task-chart-metric-unit">
                    {stats.daysPlayed === 1 ? " dia" : " dias"}
                  </span>
                </>
              ) : (
                <span className="smart-notes-task-chart-metric-empty">—</span>
              )}
            </dd>
          </div>

          <div
            className="smart-notes-task-chart-metric"
            title="Dias consecutivos com minutos jogados, contando a partir de hoje ou ontem"
          >
            <dt>Dias seguidos</dt>
            <dd>
              {stats.streak > 0 ? (
                <>
                  <strong>{stats.streak}</strong>
                  <span className="smart-notes-task-chart-metric-unit">
                    {stats.streak === 1 ? " dia" : " dias"}
                  </span>
                </>
              ) : (
                <span className="smart-notes-task-chart-metric-empty">—</span>
              )}
            </dd>
          </div>
        </dl>
      </div>

      <div
        className={`smart-notes-task-chart smart-notes-task-chart-${CHART_CLASS[preset]}`}
        role="img"
        aria-label={chartAriaLabel}
      >
        {stats.buckets.map((bucket) => {
          const displayValue = Math.max(0, bucket.value);
          const heightPercent =
            displayValue === 0
              ? 0
              : Math.max(
                  4,
                  Math.round((displayValue / stats.maxCount) * 100)
                );
          const isBest =
            stats.peak > 0 && bucket.value === stats.peak;
          const showCount = preset !== "month" && bucket.value > 0;

          return (
            <div
              key={bucket.key}
              className={`smart-notes-task-chart-bucket${
                bucket.isCurrent ? " is-current" : ""
              }`}
            >
              <div
                className="smart-notes-task-chart-track"
                title={bucket.tooltip}
              >
                {showCount ? (
                  <span
                    className="smart-notes-task-chart-count"
                    style={{ bottom: `calc(${heightPercent}% + 3px)` }}
                  >
                    {bucket.value}
                  </span>
                ) : null}
                <span
                  className={`smart-notes-task-chart-bar${
                    displayValue === 0 ? " is-empty" : ""
                  }${isBest ? " is-best" : ""}`}
                  style={
                    displayValue > 0
                      ? { height: `${heightPercent}%` }
                      : undefined
                  }
                />
              </div>
              <span
                className={`smart-notes-task-chart-label${
                  bucket.isCurrent ? " is-current" : ""
                }`}
              >
                {bucket.showLabel ? bucket.label : "\u00A0"}
              </span>
            </div>
          );
        })}
      </div>

      <p className="smart-notes-muted smart-notes-task-chart-caption">
        Considera o campo <code>chessMinutes</code> das diárias em{" "}
        <code>journal/</code>. Cada barra mostra o pico (maior valor) do
        período, não a soma. Passe o mouse sobre as barras para ver os detalhes.
      </p>
    </section>
  );
}