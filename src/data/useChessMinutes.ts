import { App, TFile } from "obsidian";
import { useCallback, useEffect, useState } from "react";

export interface ChessDayEntry {
  file: TFile;
  date: Date;
  minutes: number;
}

type ChessMinutesSnapshot = ChessDayEntry[];

function isJournalPath(path: string): boolean {
  return path.toLowerCase().startsWith("journal/");
}

function journalDate(file: TFile): Date | null {
  const match = file.basename.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function computeChessMinutes(app: App): ChessMinutesSnapshot {
  const entries: ChessDayEntry[] = [];

  for (const file of app.vault.getMarkdownFiles()) {
    if (!isJournalPath(file.path)) continue;

    const date = journalDate(file);
    if (!date) continue;

    const cache = app.metadataCache.getFileCache(file);
    const frontmatter = cache?.frontmatter as Record<string, unknown> | undefined;
    const raw = frontmatter?.chessMinutes;
    if (typeof raw !== "number" || !Number.isFinite(raw)) continue;

    entries.push({ file, date, minutes: raw });
  }

  entries.sort((a, b) => a.date.getTime() - b.date.getTime());
  return entries;
}

export function useChessMinutes(app: App): ChessMinutesSnapshot {
  const [entries, setEntries] = useState<ChessMinutesSnapshot>(() =>
    computeChessMinutes(app)
  );

  const refresh = useCallback(() => {
    setEntries(computeChessMinutes(app));
  }, [app]);

  useEffect(() => {
    refresh();

    const onChanged = () => refresh();
    const onVaultChange = () => refresh();

    app.metadataCache.on("changed", onChanged);
    app.vault.on("create", onVaultChange);
    app.vault.on("delete", onVaultChange);
    app.vault.on("rename", onVaultChange);
    app.vault.on("modify", onVaultChange);

    return () => {
      app.metadataCache.off("changed", onChanged);
      app.vault.off("create", onVaultChange);
      app.vault.off("delete", onVaultChange);
      app.vault.off("rename", onVaultChange);
      app.vault.off("modify", onVaultChange);
    };
  }, [app, refresh]);

  return entries;
}