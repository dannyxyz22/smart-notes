import { IcsCalendarSource } from "./data/useIcsAgenda";

export type HabitsWindowPreset = "today" | "last3" | "week" | "month";
export type TaskChartPreset = "week" | "month" | "year";
export type ChessChartPreset = "month" | "3months" | "year" | "5years";

export interface SmartNotesSettings {
  agendaDaysAhead: number;
  icsCalendars: IcsCalendarSource[];
  habitsWindowPreset: HabitsWindowPreset;
  taskChartPreset: TaskChartPreset;
  chessChartPreset: ChessChartPreset;
  /** Abre Home, Agenda e Notas por tipo automaticamente ao iniciar o Obsidian. */
  openViewsOnStartup: boolean;
  morningPrayerNotePath: string;
  googleCalendarWebhookUrl: string;
  googleCalendarApiKey: string;
  googleCalendarCalendarId: string;
}

// Intencionalmente vazio: URLs ICS privadas não devem ficar no código-fonte.
// Adicione seus calendários em Configurações → Smart Notes.
export const DEFAULT_ICS_CALENDARS: IcsCalendarSource[] = [];

export const DEFAULT_GOOGLE_CALENDAR_WEBHOOK_URL =
  "https://script.google.com/macros/s/AKfycbxKRah1GVV9zQpkss-5T5YTN2XrHrMdNsCys_cDrEmHsdumzwTXlCoN2GmOsvY2HFvC/exec";

export const DEFAULT_SETTINGS: SmartNotesSettings = {
  agendaDaysAhead: 21,
  icsCalendars: DEFAULT_ICS_CALENDARS,
  habitsWindowPreset: "week",
  taskChartPreset: "month",
  chessChartPreset: "month",
  // Desligado por padrão: o Obsidian restaura o layout salvo e o plugin não
  // deve abrir nem ativar views por conta própria ao iniciar.
  openViewsOnStartup: false,
  morningPrayerNotePath: "",
  googleCalendarWebhookUrl: DEFAULT_GOOGLE_CALENDAR_WEBHOOK_URL,
  googleCalendarApiKey: "",
  googleCalendarCalendarId: "primary",
};
