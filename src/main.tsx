import {
  AbstractInputSuggest,
  App,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
  WorkspaceLeaf,
} from "obsidian";
import { BooksItemView, VIEW_TYPE_BOOKS } from "./views/BooksItemView";
import { HomeItemView, VIEW_TYPE_HOME } from "./views/HomeItemView";
import { AgendaItemView, VIEW_TYPE_AGENDA } from "./views/AgendaItemView";
import {
  TypeFoldersItemView,
  VIEW_TYPE_TYPE_FOLDERS,
} from "./views/TypeFoldersItemView";
import {
  DEFAULT_ICS_CALENDARS,
  DEFAULT_GOOGLE_CALENDAR_WEBHOOK_URL,
  DEFAULT_SETTINGS,
  ChessChartPreset,
  HabitsWindowPreset,
  SmartNotesSettings,
  TaskChartPreset,
} from "./settings";
import { ReminderManager } from "./reminder/ReminderManager";

export default class SmartNotesBooksPlugin extends Plugin {
  settings: SmartNotesSettings = DEFAULT_SETTINGS;
  reminderManager: ReminderManager | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.reminderManager = new ReminderManager(this, () => this.settings);
    this.reminderManager.registerAutoDetect();

    this.registerView(
      VIEW_TYPE_HOME,
      (leaf: WorkspaceLeaf) =>
        new HomeItemView(
          leaf,
          () => this.settings,
          async (preset) => {
            this.settings.habitsWindowPreset = this.normalizeHabitsWindowPreset(preset);
            await this.saveSettings();
          },
          async (preset) => {
            this.settings.taskChartPreset = this.normalizeTaskChartPreset(preset);
            await this.saveSettings();
          },
          async (preset) => {
            this.settings.chessChartPreset = this.normalizeChessChartPreset(preset);
            await this.saveSettings();
          }
        )
    );

    this.registerView(
      VIEW_TYPE_AGENDA,
      (leaf: WorkspaceLeaf) => new AgendaItemView(leaf, () => this.settings)
    );

    this.registerView(
      VIEW_TYPE_BOOKS,
      (leaf: WorkspaceLeaf) => new BooksItemView(leaf)
    );

    this.registerView(
      VIEW_TYPE_TYPE_FOLDERS,
      (leaf: WorkspaceLeaf) => new TypeFoldersItemView(leaf)
    );

    this.addRibbonIcon("home", "Abrir dashboard (Smart Notes)", () => {
      this.activateHomeView();
    });

    this.addCommand({
      id: "smart-notes-open-home-view",
      name: "Abrir Home dashboard",
      callback: () => this.activateHomeView(),
    });

    this.addCommand({
      id: "smart-notes-open-agenda-view",
      name: "Abrir painel de Agenda",
      callback: () => this.activateAgendaView(),
    });

    this.addCommand({
      id: "smart-notes-open-books-view",
      name: "Abrir view de Livros",
      callback: () => this.activateBooksView(),
    });

    this.addCommand({
      id: "smart-notes-open-type-folders-view",
      name: "Abrir painel Notas por tipo",
      callback: () => this.activateTypeFoldersView(),
    });

    this.addCommand({
      id: "smart-notes-create-reminder",
      name: "Criar lembrete da nota atual",
      callback: async () => {
        const file = this.app.workspace.getActiveFile();
        if (!file) {
          new Notice("Nenhuma nota aberta.");
          return;
        }
        if (!this.reminderManager) return;
        await this.reminderManager.openManualModal(file);
      },
    });

    this.addSettingTab(new SmartNotesSettingTab(this.app, this));

    // O layout do workspace é persistido pelo Obsidian: views que já estavam
    // abertas voltam sozinhas. Só abrimos por conta própria quando o usuário
    // pede em Configurações → Smart Notes (desligado por padrão).
    this.app.workspace.onLayoutReady(() => {
      if (!this.settings.openViewsOnStartup) return;
      void this.initializeViews();
    });
  }

  onunload(): void {
    this.reminderManager?.onunload();
  }

  private async activateHomeView(): Promise<void> {
    await this.activateViewType(VIEW_TYPE_HOME);
  }

  private async initializeViews(): Promise<void> {
    // Mantém a Agenda disponível no painel lateral, mas deixa o dashboard
    // como a última view ativada — especialmente importante no Obsidian Mobile.
    // Chamado apenas quando openViewsOnStartup está ligado.
    await this.activateAgendaView(false);
    await this.activateTypeFoldersView(false);
    await this.activateHomeView();
  }

  private async activateTypeFoldersView(reveal = true): Promise<void> {
    const { workspace } = this.app;
    const existing = workspace.getLeavesOfType(VIEW_TYPE_TYPE_FOLDERS);
    if (existing.length > 0) {
      if (reveal) workspace.revealLeaf(existing[0]);
      return;
    }

    const leaf = workspace.getLeftLeaf(true);
    if (!leaf) return;
    await leaf.setViewState({ type: VIEW_TYPE_TYPE_FOLDERS, active: reveal });
    if (reveal) workspace.revealLeaf(leaf);
  }

  private async activateAgendaView(reveal = true): Promise<void> {
    const { workspace } = this.app;
    const existing = workspace.getLeavesOfType(VIEW_TYPE_AGENDA);
    if (existing.length > 0) {
      if (reveal) {
        workspace.revealLeaf(existing[0]);
      }
      return;
    }
    const leaf = workspace.getRightLeaf(false);
    if (!leaf) return;
    await leaf.setViewState({ type: VIEW_TYPE_AGENDA, active: reveal });
    if (reveal) {
      workspace.revealLeaf(leaf);
    }
  }

  private async activateBooksView(): Promise<void> {
    await this.activateViewType(VIEW_TYPE_BOOKS);
  }

  private async activateViewType(viewType: string): Promise<void> {
    const { workspace } = this.app;

    const existing = workspace.getLeavesOfType(viewType);
    if (existing.length > 0) {
      workspace.revealLeaf(existing[0]);
      return;
    }

    const leaf = workspace.getLeaf("tab") ?? workspace.getLeaf();
    await leaf.setViewState({ type: viewType, active: true });
    workspace.revealLeaf(leaf);
  }

  async saveSettings(): Promise<void> {
    // Cria nova referência de array para que useMemo em HomeView detecte a mudança.
    this.settings = {
      ...this.settings,
      icsCalendars: this.settings.icsCalendars.map((cal) => ({ ...cal })),
    };
    await this.saveData(this.settings);
    this.refreshHomeViews();
  }

  private async loadSettings(): Promise<void> {
    const data = (await this.loadData()) as Partial<SmartNotesSettings> | null;

    const agendaDaysAhead = this.normalizeDays(data?.agendaDaysAhead);
    const icsCalendars = this.normalizeCalendars(data?.icsCalendars);
    const habitsWindowPreset = this.normalizeHabitsWindowPreset(data?.habitsWindowPreset);
    const taskChartPreset = this.normalizeTaskChartPreset(data?.taskChartPreset);
    const chessChartPreset = this.normalizeChessChartPreset(data?.chessChartPreset);
    const openViewsOnStartup =
      typeof data?.openViewsOnStartup === "boolean"
        ? data.openViewsOnStartup
        : DEFAULT_SETTINGS.openViewsOnStartup;
    const morningPrayerNotePath =
      typeof data?.morningPrayerNotePath === "string"
        ? data.morningPrayerNotePath
        : DEFAULT_SETTINGS.morningPrayerNotePath;
    const googleCalendarWebhookUrl =
      typeof data?.googleCalendarWebhookUrl === "string"
        ? data.googleCalendarWebhookUrl
        : DEFAULT_SETTINGS.googleCalendarWebhookUrl;
    const googleCalendarApiKey =
      typeof data?.googleCalendarApiKey === "string"
        ? data.googleCalendarApiKey
        : DEFAULT_SETTINGS.googleCalendarApiKey;
    const googleCalendarCalendarId =
      typeof data?.googleCalendarCalendarId === "string"
        ? data.googleCalendarCalendarId
        : DEFAULT_SETTINGS.googleCalendarCalendarId;

    this.settings = {
      agendaDaysAhead,
      icsCalendars,
      habitsWindowPreset,
      taskChartPreset,
      chessChartPreset,
      openViewsOnStartup,
      morningPrayerNotePath,
      googleCalendarWebhookUrl,
      googleCalendarApiKey,
      googleCalendarCalendarId,
    };
  }

  normalizeHabitsWindowPreset(value: unknown): HabitsWindowPreset {
    if (
      value === "today" ||
      value === "last3" ||
      value === "week" ||
      value === "month"
    ) {
      return value;
    }
    return DEFAULT_SETTINGS.habitsWindowPreset;
  }

  normalizeTaskChartPreset(value: unknown): TaskChartPreset {
    if (value === "week" || value === "month" || value === "year") {
      return value;
    }
    return DEFAULT_SETTINGS.taskChartPreset;
  }

  normalizeChessChartPreset(value: unknown): ChessChartPreset {
    if (
      value === "month" ||
      value === "3months" ||
      value === "year" ||
      value === "5years"
    ) {
      return value;
    }
    return DEFAULT_SETTINGS.chessChartPreset;
  }

  private normalizeDays(value: unknown): number {
    if (typeof value !== "number" || Number.isNaN(value)) {
      return DEFAULT_SETTINGS.agendaDaysAhead;
    }

    return Math.min(90, Math.max(1, Math.round(value)));
  }

  private normalizeCalendars(value: unknown): SmartNotesSettings["icsCalendars"] {
    // Primeira instalação: ainda sem data.json salvo.
    if (value === null || value === undefined) {
      return DEFAULT_ICS_CALENDARS.map((item) => ({ ...item }));
    }
    if (!Array.isArray(value)) {
      return [];
    }

    return value
      .map((entry) => {
        if (!entry || typeof entry !== "object") return null;
        const source = entry as Record<string, unknown>;
        const name = typeof source.name === "string" ? source.name.trim() : "";
        const url = typeof source.url === "string" ? source.url.trim() : "";
        const colorRaw = typeof source.color === "string" ? source.color.trim() : "";

        // Descarta entradas completamente vazias (nome E url ausentes).
        if (!name && !url) return null;

        const color = /^#[0-9a-fA-F]{6}$/.test(colorRaw) ? colorRaw : "#039BE5";
        return { name, url, color };
      })
      .filter((item): item is SmartNotesSettings["icsCalendars"][number] =>
        Boolean(item)
      );
  }

  private refreshHomeViews(): void {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_HOME)) {
      if (leaf.view instanceof HomeItemView) leaf.view.refresh();
    }
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_AGENDA)) {
      if (leaf.view instanceof AgendaItemView) leaf.view.refresh();
    }
  }
}

class MarkdownNoteSuggest extends AbstractInputSuggest<TFile> {
  private readonly onChoose: (file: TFile) => void;

  constructor(
    app: App,
    inputEl: HTMLInputElement,
    onChoose: (file: TFile) => void
  ) {
    super(app, inputEl);
    this.onChoose = onChoose;
    this.limit = 50;
  }

  protected getSuggestions(query: string): TFile[] {
    const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR");
    return this.app.vault
      .getMarkdownFiles()
      .filter(
        (file) =>
          !normalizedQuery ||
          file.path.toLocaleLowerCase("pt-BR").includes(normalizedQuery)
      )
      .sort((left, right) => left.path.localeCompare(right.path, "pt-BR"));
  }

  renderSuggestion(file: TFile, el: HTMLElement): void {
    el.setText(file.path);
  }

  selectSuggestion(file: TFile): void {
    this.setValue(file.path);
    this.onChoose(file);
    this.close();
  }
}

class SmartNotesSettingTab extends PluginSettingTab {
  private readonly plugin: SmartNotesBooksPlugin;

  constructor(app: App, plugin: SmartNotesBooksPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Smart Notes" });

    containerEl.createEl("h3", { text: "Home dashboard" });

    new Setting(containerEl)
      .setName("Abrir views ao iniciar o Obsidian")
      .setDesc(
        "Abre e ativa a Home, a Agenda e o painel Notas por tipo automaticamente na abertura do Obsidian. Desligado, nada é aberto — use o ícone da faixa ou a paleta de comandos."
      )
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.openViewsOnStartup);
        toggle.onChange(async (value) => {
          this.plugin.settings.openViewsOnStartup = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Janela do card de hábitos")
      .setDesc("Define quantos dias o card de hábitos mostra na Home.")
      .addDropdown((dropdown) => {
        dropdown
          .addOption("today", "Hoje")
          .addOption("last3", "Últimos 3 dias")
          .addOption("week", "Última semana")
          .addOption("month", "Último mês");

        dropdown.setValue(this.plugin.settings.habitsWindowPreset);
        dropdown.onChange(async (value) => {
          this.plugin.settings.habitsWindowPreset =
            this.plugin.normalizeHabitsWindowPreset(value);
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Janela do gráfico de tarefas finalizadas")
      .setDesc(
        "Período padrão do gráfico de tarefas finalizadas na Home (semana, mês ou ano)."
      )
      .addDropdown((dropdown) => {
        dropdown
          .addOption("week", "Última semana")
          .addOption("month", "Último mês")
          .addOption("year", "Último ano");

        dropdown.setValue(this.plugin.settings.taskChartPreset);
        dropdown.onChange(async (value) => {
          this.plugin.settings.taskChartPreset =
            this.plugin.normalizeTaskChartPreset(value);
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Janela do gráfico de minutos de xadrez")
      .setDesc(
        "Período padrão do gráfico de minutos de xadrez na Home (mês, 3 meses, ano ou 5 anos)."
      )
      .addDropdown((dropdown) => {
        dropdown
          .addOption("month", "Último mês")
          .addOption("3months", "Últimos 3 meses")
          .addOption("year", "Último ano")
          .addOption("5years", "Últimos 5 anos");

        dropdown.setValue(this.plugin.settings.chessChartPreset);
        dropdown.onChange(async (value) => {
          this.plugin.settings.chessChartPreset =
            this.plugin.normalizeChessChartPreset(value);
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Nota de Oração Matinal")
      .setDesc(
        "Digite para buscar a nota aberta ao clicar no ícone de Oração Matinal."
      )
      .addSearch((search) => {
        search.setPlaceholder("Digite o nome ou caminho da nota");
        search.setValue(this.plugin.settings.morningPrayerNotePath);
        search.onChange(async (value) => {
          this.plugin.settings.morningPrayerNotePath = value;
          await this.plugin.saveSettings();
        });

        new MarkdownNoteSuggest(this.app, search.inputEl, (file) => {
          this.plugin.settings.morningPrayerNotePath = file.path;
          void this.plugin.saveSettings();
        });
      });

    containerEl.createEl("h3", { text: "Agenda ICS" });

    new Setting(containerEl)
      .setName("Dias para mostrar")
      .setDesc("Quantidade de dias futuros exibidos na Agenda (1 a 90).")
      .addText((text) => {
        text.inputEl.type = "number";
        text.inputEl.min = "1";
        text.inputEl.max = "90";
        text.setValue(String(this.plugin.settings.agendaDaysAhead));
        text.onChange(async (value) => {
          const parsed = Number(value);
          if (!Number.isFinite(parsed)) return;

          this.plugin.settings.agendaDaysAhead = Math.min(
            90,
            Math.max(1, Math.round(parsed))
          );
          await this.plugin.saveSettings();
          this.display();
        });
      });

    containerEl.createEl("h3", { text: "Calendarios" });
    containerEl.createEl("p", {
      text: "Adicione feeds ICS do Google Calendar (url private-.../basic.ics).",
    });

    const listEl = containerEl.createDiv();

    const renderCalendarList = () => {
      listEl.empty();

      this.plugin.settings.icsCalendars.forEach((calendar, index) => {
        const block = listEl.createDiv();
        block.addClass("smart-notes-settings-calendar");

        new Setting(block)
          .setName(`Calendario ${index + 1}`)
          .setDesc("Nome exibido na agenda")
          .addText((text) => {
            text.setPlaceholder("Ex.: Trabalho");
            text.setValue(calendar.name);
            text.onChange(async (value) => {
              this.plugin.settings.icsCalendars[index].name = value;
              await this.plugin.saveSettings();
            });
          })
          .addExtraButton((button) => {
            button.setIcon("trash");
            button.setTooltip("Remover calendario");
            button.onClick(async () => {
              this.plugin.settings.icsCalendars.splice(index, 1);
              await this.plugin.saveSettings();
              renderCalendarList();
            });
          });

        new Setting(block).setName("URL ICS").addText((text) => {
          text.setPlaceholder("https://calendar.google.com/calendar/ical/.../basic.ics");
          text.setValue(calendar.url);
          text.onChange(async (value) => {
            this.plugin.settings.icsCalendars[index].url = value;
            await this.plugin.saveSettings();
          });
        });

        new Setting(block).setName("Cor").setDesc("Hex #RRGGBB").addText((text) => {
          text.setPlaceholder("#009688");
          text.setValue(calendar.color);
          text.onChange(async (value) => {
            this.plugin.settings.icsCalendars[index].color = value;
            await this.plugin.saveSettings();
          });
        });

        block.createEl("hr");
      });
    };

    renderCalendarList();

    new Setting(containerEl)
      .setName("Adicionar calendario")
      .setDesc("Cria uma nova entrada para configurar outro feed ICS.")
      .addButton((button) => {
        button.setButtonText("Adicionar");
        button.onClick(async () => {
          this.plugin.settings.icsCalendars.push({
            name: "Novo calendario",
            url: "",
            color: "#039BE5",
          });
          await this.plugin.saveSettings();
          renderCalendarList();
        });
      });

    containerEl.createEl("h3", { text: "Google Calendar (Apps Script)" });
    containerEl.createEl("p", {
      text: "Configure a URL do Web App do Google Apps Script e a API Key para criar lembretes no Google Calendar.",
    });

    new Setting(containerEl)
      .setName("URL do Webhook")
      .setDesc("URL do Google Apps Script (doPost).")
      .addText((text) => {
        text.setPlaceholder(
          "https://script.google.com/macros/s/.../exec"
        );
        text.setValue(this.plugin.settings.googleCalendarWebhookUrl);
        text.onChange(async (value) => {
          this.plugin.settings.googleCalendarWebhookUrl = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("API Key")
      .setDesc("Chave de autenticação do Apps Script.")
      .addText((text) => {
        text.inputEl.type = "password";
        text.setPlaceholder("••••••••");
        text.setValue(this.plugin.settings.googleCalendarApiKey);
        text.onChange(async (value) => {
          this.plugin.settings.googleCalendarApiKey = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("ID do Calendário")
      .setDesc("ID do calendário de destino (ex: primary).")
      .addText((text) => {
        text.setPlaceholder("primary");
        text.setValue(this.plugin.settings.googleCalendarCalendarId);
        text.onChange(async (value) => {
          this.plugin.settings.googleCalendarCalendarId = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Restaurar padrao")
      .setDesc("Restaura os calendarios iniciais, 21 dias de janela, os gráficos de tarefas e xadrez e as configurações do Google Calendar.")
      .addButton((button) => {
        button.setWarning();
        button.setButtonText("Restaurar");
        button.onClick(async () => {
          this.plugin.settings = {
            agendaDaysAhead: DEFAULT_SETTINGS.agendaDaysAhead,
            icsCalendars: DEFAULT_ICS_CALENDARS.map((entry) => ({ ...entry })),
            habitsWindowPreset: DEFAULT_SETTINGS.habitsWindowPreset,
            taskChartPreset: DEFAULT_SETTINGS.taskChartPreset,
            chessChartPreset: DEFAULT_SETTINGS.chessChartPreset,
            openViewsOnStartup: DEFAULT_SETTINGS.openViewsOnStartup,
            morningPrayerNotePath: DEFAULT_SETTINGS.morningPrayerNotePath,
            googleCalendarWebhookUrl:
              DEFAULT_SETTINGS.googleCalendarWebhookUrl,
            googleCalendarApiKey: DEFAULT_SETTINGS.googleCalendarApiKey,
            googleCalendarCalendarId:
              DEFAULT_SETTINGS.googleCalendarCalendarId,
          };
          await this.plugin.saveSettings();
          this.display();
        });
      });
  }
}
