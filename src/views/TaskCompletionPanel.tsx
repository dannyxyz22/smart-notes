import * as React from "react";
import { DashboardTask } from "../data/useDashboard";
import { TaskChartPreset } from "../settings";
import { TitleIcon } from "./TitleIcon";

interface TaskCompletionPanelProps {
  tasks: DashboardTask[];
  preset: TaskChartPreset;
  onPresetChange: (preset: TaskChartPreset) => Promise<void> | void;
}

interface ChartBucket {
  key: string;
  label: string;
  showLabel: boolean;
  fullLabel: string;
  tooltip: string;
  count: number;
  isCurrent: boolean;
}

const PERIOD_LABELS: Record<TaskChartPreset, string> = {
  week: "Última semana",
  month: "Último mês",
  year: "Último ano",
};

const PERIOD_PHRASES: Record<TaskChartPreset, string> = {
  week: "nos últimos 7 dias",
  month: "nos últimos 30 dias",
  year: "nos últimos 12 meses",
};

const WEEKDAY_FORMATTER = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
});

const DAY_FORMATTER = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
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

function formatWeekdayShort(date: Date): string {
  return WEEKDAY_FORMATTER.format(date).replace(/\.$/, "");
}

function formatMonthShort(date: Date): string {
  return MONTH_SHORT_FORMATTER.format(date).replace(/\.$/, "");
}

function countLabel(count: number): string {
  return count === 1 ? "1 tarefa" : `${count} tarefas`;
}

function buildTooltip(label: string, titles: string[]): string {
  if (titles.length === 0) {
    return `${label}: nenhuma tarefa concluída`;
  }

  const previewLimit = 5;
  const preview = titles.slice(0, previewLimit).join(", ");
  const remainder = titles.length - previewLimit;

  return `${label}: ${countLabel(titles.length)} — ${preview}${
    remainder > 0 ? ` e mais ${remainder}` : ""
  }`;
}

function collectCompletedByDay(
  tasks: DashboardTask[],
  today: Date
): Map<string, string[]> {
  const endOfToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
    23,
    59,
    59,
    999
  );
  const byDay = new Map<string, string[]>();

  for (const task of tasks) {
    if (!task.done || !task.dueDate) continue;
    if (task.dueDate.getTime() > endOfToday.getTime()) continue;

    const key = dayKey(task.dueDate);
    const titles = byDay.get(key);
    if (titles) {
      titles.push(task.title);
    } else {
      byDay.set(key, [task.title]);
    }
  }

  return byDay;
}

function buildBuckets(
  preset: TaskChartPreset,
  byDay: Map<string, string[]>,
  today: Date
): ChartBucket[] {
  const buckets: ChartBucket[] = [];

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
      const titles: string[] = [];
      const cursor = new Date(monthStart);

      while (cursor.getTime() <= rangeEnd.getTime()) {
        const dayTitles = byDay.get(dayKey(cursor));
        if (dayTitles) titles.push(...dayTitles);
        cursor.setDate(cursor.getDate() + 1);
      }

      const fullLabel = MONTH_FORMATTER.format(monthStart);
      buckets.push({
        key: `${monthStart.getFullYear()}-${monthStart.getMonth()}`,
        label: formatMonthShort(monthStart),
        showLabel: true,
        fullLabel,
        tooltip: buildTooltip(fullLabel, titles),
        count: titles.length,
        isCurrent: offset === 0,
      });
    }

    return buckets;
  }

  const days = preset === "week" ? 7 : 30;

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = addDays(today, -offset);
    const titles = byDay.get(dayKey(date)) ?? [];
    const fullLabel = DAY_FORMATTER.format(date);
    const isWeek = preset === "week";
    const index = buckets.length;

    buckets.push({
      key: dayKey(date),
      label: isWeek
        ? formatWeekdayShort(date)
        : String(date.getDate()),
      // No mês, mostra apenas algumas datas para não poluir o eixo.
      showLabel: isWeek || index % 5 === 0 || offset === 0,
      fullLabel,
      tooltip: buildTooltip(fullLabel, titles),
      count: titles.length,
      isCurrent: offset === 0,
    });
  }

  return buckets;
}

function computeStreak(byDay: Map<string, string[]>, today: Date): number {
  const cursor = new Date(today);

  if ((byDay.get(dayKey(cursor))?.length ?? 0) === 0) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  while ((byDay.get(dayKey(cursor))?.length ?? 0) > 0) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

export function TaskCompletionPanel({
  tasks,
  preset,
  onPresetChange,
}: TaskCompletionPanelProps) {
  const todayKey = dayKey(new Date());

  const stats = React.useMemo(() => {
    const today = startOfDay(new Date());
    const byDay = collectCompletedByDay(tasks, today);
    const buckets = buildBuckets(preset, byDay, today);
    const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
    const maxCount = Math.max(1, ...buckets.map((bucket) => bucket.count));
    const best = buckets.reduce(
      (current, bucket) => (bucket.count > current.count ? bucket : current),
      buckets[0]
    );
    const bucketCount = preset === "year" ? 12 : preset === "week" ? 7 : 30;

    return {
      buckets,
      total,
      maxCount,
      best,
      average: total / bucketCount,
      streak: computeStreak(byDay, today),
    };
  }, [tasks, preset, todayKey]);

  const averageLabel = stats.average.toLocaleString("pt-BR", {
    maximumFractionDigits: 1,
  });
  const averageUnit = preset === "year" ? "/mês" : "/dia";
  const totalLabel =
    stats.total === 1 ? "tarefa concluída" : "tarefas concluídas";
  const chartAriaLabel = `${PERIOD_LABELS[preset]}: ${countLabel(
    stats.total
  )} ${PERIOD_PHRASES[preset]}. Média de ${averageLabel} por ${
    preset === "year" ? "mês" : "dia"
  }.`;

  return (
    <section
      className="smart-notes-panel smart-notes-panel-wide smart-notes-task-chart-panel"
      aria-labelledby="smart-notes-task-chart-title"
    >
      <div className="smart-notes-panel-header-inline">
        <h2
          id="smart-notes-task-chart-title"
          className="smart-notes-title-with-icon"
        >
          <TitleIcon icon="chart-column" />
          <span>Tarefas finalizadas</span>
        </h2>
        <select
          className="smart-notes-panel-select"
          value={preset}
          onChange={(event) =>
            void onPresetChange(event.target.value as TaskChartPreset)
          }
          aria-label="Período do gráfico de tarefas finalizadas"
          title="Período do gráfico de tarefas finalizadas"
        >
          <option value="week">Última semana</option>
          <option value="month">Último mês</option>
          <option value="year">Último ano</option>
        </select>
      </div>

      <div className="smart-notes-task-chart-summary">
        <div className="smart-notes-task-chart-hero">
          <span className="smart-notes-task-chart-hero-value">
            {stats.total}
          </span>
          <span className="smart-notes-task-chart-hero-label">
            {totalLabel}
            <span className="smart-notes-task-chart-hero-period">
              {PERIOD_PHRASES[preset]}
            </span>
          </span>
        </div>

        <dl className="smart-notes-task-chart-metrics">
          <div className="smart-notes-task-chart-metric">
            <dt>Média</dt>
            <dd>
              {averageLabel}
              <span className="smart-notes-task-chart-metric-unit">
                {averageUnit}
              </span>
            </dd>
          </div>

          <div
            className="smart-notes-task-chart-metric"
            title={
              preset === "year"
                ? "Mês com mais tarefas concluídas no período"
                : "Dia com mais tarefas concluídas no período"
            }
          >
            <dt>{preset === "year" ? "Melhor mês" : "Melhor dia"}</dt>
            <dd>
              {stats.best.count > 0 ? (
                <>
                  <strong>{stats.best.count}</strong>
                  <span className="smart-notes-task-chart-metric-unit">
                    {stats.best.count === 1 ? " tarefa" : " tarefas"}
                  </span>
                  <span className="smart-notes-task-chart-metric-detail">
                    {stats.best.fullLabel}
                  </span>
                </>
              ) : (
                <span className="smart-notes-task-chart-metric-empty">—</span>
              )}
            </dd>
          </div>

          <div
            className="smart-notes-task-chart-metric"
            title="Dias consecutivos com pelo menos uma tarefa concluída, contando a partir de hoje ou ontem"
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
        className={`smart-notes-task-chart smart-notes-task-chart-${preset}`}
        role="img"
        aria-label={chartAriaLabel}
      >
        {stats.buckets.map((bucket) => {
          const heightPercent =
            bucket.count === 0
              ? 0
              : Math.max(
                  4,
                  Math.round((bucket.count / stats.maxCount) * 100)
                );
          const isBest =
            stats.best.count > 0 && bucket.count === stats.best.count;
          const showCount = preset !== "month" && bucket.count > 0;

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
                    {bucket.count}
                  </span>
                ) : null}
                <span
                  className={`smart-notes-task-chart-bar${
                    bucket.count === 0 ? " is-empty" : ""
                  }${isBest ? " is-best" : ""}`}
                  style={
                    bucket.count > 0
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
        Considera tarefas com <code>Done: true</code>, agrupadas pela{" "}
        <code>Do date</code>. Passe o mouse sobre as barras para ver os detalhes.
      </p>
    </section>
  );
}
