// Consolida os minutos de xadrez das notas diárias do vault no campo
// `chessMinutes` (inteiro) do frontmatter.
//
// Regras de extração (na ordem):
//   1. Expressão aritmética limpa no corpo da nota (fora de code fences):
//      `235+ 16 -> 251` ou `26 - 30 → -4`  →  valor = número após a seta.
//      Se houver mais de uma expressão na nota, a última vence.
//   2. Fallback para a era antiga (notas antes de 2024-12-01), formato
//      "acum": `35 + 13 = 48 → acum 8`  →  valor = último número da última
//      linha que menciona "acum" (ex.: "Acum → 77 + 19 = 96" → 96).
//   3. Sem expressão e sem "acum" → nota é pulada (campo não é escrito).
//
// Uso:
//   node scripts/update-chess-minutes.mjs            # dry-run (só relata)
//   node scripts/update-chess-minutes.mjs --apply    # grava no vault
//   node scripts/update-chess-minutes.mjs --list     # dry-run + lista tudo
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const JOURNAL_DIR = path.join("C:", "vault", "obsidian-vault-main", "journal");
const DATE_FILE_RE = /^\d{4}-\d{2}-\d{2}\.md$/;
const FENCE_RE = /^\s*(```|~~~)/;
const EXPR_RE = /(-?\d+)\s*([+\-])\s*(-?\d+)\s*(?:->|→)\s*(-?\d+)/;
const ACUM_RE = /acum/i;
const HAS_NUMBER_RE = /-?\d+/;
const NUMBER_RE = /-?\d+/g;
// Era antiga: notas com formato "acum" só existem antes desta data.
const ACUM_ERA_CUTOFF = "2024-12-01";

const args = new Set(process.argv.slice(2));
const applyMode = args.has("--apply");
const listMode = args.has("--list");

/**
 * Varre o corpo de uma nota (já sem frontmatter) e devolve o valor extraído.
 * Retorna { value, source } ou null quando não há expressão.
 */
function extractChessMinutes(bodyLines, fileName) {
  let inFence = false;
  let fenceChar = "";
  let lastClean = null;
  const acumLines = [];

  for (const line of bodyLines) {
    const fence = line.match(FENCE_RE);
    if (fence) {
      if (!inFence) {
        inFence = true;
        fenceChar = fence[1];
      } else if (line.trim().startsWith(fenceChar)) {
        inFence = false;
      }
      continue;
    }
    if (inFence) continue;

    const expr = line.match(EXPR_RE);
    if (expr) {
      // Última expressão da nota vence (ex.: 2026-06-29 tem duas, iguais).
      lastClean = { value: Number.parseInt(expr[4], 10), line: line.trim() };
    }

    // NB: HAS_NUMBER_RE sem flag g — NUMBER_RE é global e .test() seria
    // stateful (lastIndex).
    if (fileName < ACUM_ERA_CUTOFF && ACUM_RE.test(line) && HAS_NUMBER_RE.test(line)) {
      acumLines.push(line.trim());
    }
  }

  if (lastClean) {
    return { value: lastClean.value, source: "expressão", line: lastClean.line };
  }

  // Fallback "acum": última linha com número, último número da linha.
  for (let i = acumLines.length - 1; i >= 0; i -= 1) {
    const numbers = acumLines[i].match(NUMBER_RE);
    if (numbers && numbers.length > 0) {
      const value = Number.parseInt(numbers[numbers.length - 1], 10);
      return { value, source: "acum", line: acumLines[i] };
    }
  }

  return null;
}

/**
 * Divide o conteúdo em frontmatter + corpo. Retorna null se não houver
 * frontmatter delimitado por `---`.
 */
function splitFrontmatter(content) {
  const lines = content.split(/\r?\n/);
  if (lines[0].trim() !== "---") return null;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === "---") {
      return { frontmatter: lines.slice(1, i), body: lines.slice(i + 1), closingIndex: i };
    }
  }
  return null;
}

function existingChessMinutes(frontmatterLines) {
  for (const line of frontmatterLines) {
    const match = line.match(/^chessMinutes:\s*(-?\d+)\s*$/);
    if (match) return Number.parseInt(match[1], 10);
  }
  return null;
}

async function main() {
  const fileNames = (await fs.readdir(JOURNAL_DIR))
    .filter((name) => DATE_FILE_RE.test(name))
    .sort();

  if (fileNames.length === 0) {
    console.error(`Nenhuma nota diária encontrada em ${JOURNAL_DIR}`);
    process.exit(1);
  }

  const stats = {
    total: fileNames.length,
    clean: 0,
    acum: 0,
    inserted: 0,
    updated: 0,
    unchanged: 0,
    skipped: 0,
    noFrontmatter: [],
  };
  const plannedChanges = [];
  const skippedNotes = [];

  for (const fileName of fileNames) {
    const filePath = path.join(JOURNAL_DIR, fileName);
    const original = await fs.readFile(filePath, "utf8");
    const eol = original.includes("\r\n") ? "\r\n" : "\n";
    const parsed = splitFrontmatter(original);

    if (!parsed) {
      stats.noFrontmatter.push(fileName);
      continue;
    }

    const extracted = extractChessMinutes(parsed.body, fileName);
    if (!extracted) {
      stats.skipped += 1;
      skippedNotes.push(fileName);
      continue;
    }

    if (extracted.source === "expressão") stats.clean += 1;
    else stats.acum += 1;

    const existing = existingChessMinutes(parsed.frontmatter);
    if (existing === extracted.value) {
      stats.unchanged += 1;
      continue;
    }

    let frontmatter;
    if (existing === null) {
      // Insere antes do `---` de fechamento (última linha do frontmatter).
      frontmatter = [...parsed.frontmatter, `chessMinutes: ${extracted.value}`];
      stats.inserted += 1;
    } else {
      // Campo já existe com valor diferente: substitui no lugar.
      frontmatter = parsed.frontmatter.map((line) =>
        /^chessMinutes:\s*-?\d+\s*$/.test(line)
          ? `chessMinutes: ${extracted.value}`
          : line
      );
      stats.updated += 1;
    }

    plannedChanges.push({
      fileName,
      value: extracted.value,
      source: extracted.source,
      line: extracted.line,
      previous: existing,
    });
  }

  // Relatórios
  console.log(`Modo: ${applyMode ? "APLICAR" : "DRY-RUN"}${listMode ? " (lista completa)" : ""}`);
  console.log(`Notas diárias varridas: ${stats.total}`);
  console.log(`Com expressão limpa (a op b -> c): ${stats.clean}`);
  console.log(`Com formato antigo "acum": ${stats.acum}`);
  console.log(`Serão gravadas: ${stats.inserted} inserções + ${stats.updated} atualizações`);
  console.log(`Já corretas (sem alteração): ${stats.unchanged}`);
  console.log(`Sem expressão (puladas): ${stats.skipped}`);
  if (stats.noFrontmatter.length > 0) {
    console.log(`AVISO: sem frontmatter (${stats.noFrontmatter.length}): ${stats.noFrontmatter.join(", ")}`);
  }

  if (listMode || !applyMode) {
    const limit = listMode ? plannedChanges.length : 12;
    console.log(`\nAmostra de gravações (${Math.min(limit, plannedChanges.length)} de ${plannedChanges.length}):`);
    for (const change of plannedChanges.slice(0, limit)) {
      const prev = change.previous === null ? "novo" : `antes=${change.previous}`;
      console.log(`  ${change.fileName}  chessMinutes: ${change.value}  [${prev}] (${change.source}: ${change.line})`);
    }
  }

  if (!applyMode) {
    console.log("\nDry-run concluído. Use --apply para gravar.");
    return;
  }

  // Aplica as gravações.
  for (const change of plannedChanges) {
    const filePath = path.join(JOURNAL_DIR, change.fileName);
    const original = await fs.readFile(filePath, "utf8");
    const eol = original.includes("\r\n") ? "\r\n" : "\n";
    const parsed = splitFrontmatter(original);
    if (!parsed) continue;

    const existing = existingChessMinutes(parsed.frontmatter);
    let frontmatter;
    if (existing === null) {
      frontmatter = [...parsed.frontmatter, `chessMinutes: ${change.value}`];
    } else {
      frontmatter = parsed.frontmatter.map((line) =>
        /^chessMinutes:\s*-?\d+\s*$/.test(line)
          ? `chessMinutes: ${change.value}`
          : line
      );
    }

    const newContent =
      "---" + eol + frontmatter.join(eol) + eol + "---" + eol + parsed.body.join(eol);
    await fs.writeFile(filePath, newContent, "utf8");
  }

  console.log(`\n✓ ${plannedChanges.length} nota(s) atualizada(s) em ${JOURNAL_DIR}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
