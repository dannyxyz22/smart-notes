# Smart Notes

Plugin de Obsidian com quatro funcionalidades integradas:

1. **Home Dashboard** — painel central com métricas do vault, tarefas, inbox e atalhos para notas importantes.
2. **Agenda ICS** — painel lateral com os próximos compromissos lidos diretamente de feeds `.ics` do Google Calendar (sem iframe, sem dependência de sessão).
3. **Galeria de Livros** — view em grid de todas as notas com `type: book` no frontmatter.
4. **Reminder `@remind`** — escreva `@remind` em qualquer nota para abrir um modal e criar um evento no Google Calendar via Google Apps Script.

O Markdown continua sendo a única fonte de verdade. O plugin nunca escreve nos arquivos.

---

## Estrutura do projeto

```
smart-notes/
├── manifest.json
├── package.json
├── tsconfig.json
├── esbuild.config.mjs        # empacota src/ → main.js
├── styles.css
└── src/
    ├── main.tsx              # Plugin: registra views, comandos e settings
    ├── settings.ts           # Tipo SmartNotesSettings + defaults
    ├── types.ts              # BookRecord
    ├── data/
    │   ├── useBooks.ts       # Hook: lê notas type:book via metadataCache
    │   ├── useDashboard.ts   # Hook: agrega tarefas, inbox e notas recentes
    │   └── useIcsAgenda.ts   # Hook: busca e parseia feeds ICS
    ├── reminder/
│   │   ├── ReminderManager.ts    # Detecção de @remind + criação de evento
│   │   ├── ReminderModal.tsx     # Modal de data/hora (React)
│   │   └── googleCalendarAppsScript.ts  # Cliente POST para Apps Script
│   └── views/
        ├── HomeItemView.tsx  # ItemView bridge → HomeView
        ├── HomeView.tsx      # Dashboard principal (tab do editor)
        ├── AgendaItemView.tsx # ItemView bridge → AgendaView (sidebar)
        ├── AgendaView.tsx    # Lista de compromissos estilo Google Calendar
        ├── BooksItemView.tsx # ItemView bridge → BooksView
        ├── BooksView.tsx     # Galeria com busca e ordenação
        ├── BookCard.tsx      # Card individual de livro
        ├── TaskCompletionPanel.tsx # Gráfico de ritmo de conclusão
        └── TitleIcon.tsx     # Ícone de título reutilizável
```

---

## Views e comandos

| Ação | Como acessar |
|---|---|
| Abrir Home dashboard | Ícone 🏠 no ribbon · Command Palette |
| Abrir painel de Agenda | Command Palette → "Abrir painel de Agenda" |
| Abrir view de Livros | Command Palette → "Abrir view de Livros" |

O **Home dashboard** abre como aba no editor principal. A **Agenda** abre como painel na sidebar direita.

---

## Home Dashboard

Seções exibidas:

- **Santo do Dia** — destaque offline do principal santo da data, baseado no calendário do Vatican News.
- **Métricas rápidas** — contagem de livros, tarefas abertas, tarefas finalizadas hoje, notas na inbox e dias desde a última confissão.
- Arquivos dentro da pasta `templates/` são ignorados em todo o dashboard.
- **Próximos compromissos** — tarefas com `Do date` no futuro, lidas do vault.
- **Finalizadas hoje** — tarefas com `Done: true` e `Do date` igual à data de hoje.
- **Tarefas finalizadas** — gráfico de conclusões por dia ou mês, com total,
  média, melhor dia/mês e dias seguidos.
- **Inbox e triagem rápida** — notas da pasta `inbox/`, ordenadas por data de modificação.
- **Pessoas e hábitos** — atalhos para `processed/Pessoas.base`, `processed/Journal.base` e `processed/CalendarView`.
- **Livros** — atalhos para `processed/Wishlist...` e `processed/Biblioteca.base`.
- **Notas recentes** — últimas 8 notas modificadas no vault.

Clicar em qualquer link abre o arquivo na **mesma aba** (substitui o dashboard).

O calendário do **Santo do Dia** tem 366 entradas incorporadas ao plugin e não
precisa de internet para mostrar o nome. O link da história é opcional e abre a
página de referência do Vatican News. Para revisar a lista em uma nova versão:

```bash
npm run saints:update
npm run saints:validate
```

### Dias desde a última confissão

O card **Desde a última confissão** consulta diretamente os metadados Markdown
pelo `metadataCache` do Obsidian. O arquivo `.base` é uma configuração de
visualização, não um banco de dados separado; por isso, as notas continuam sendo
a fonte da verdade.

Uma nota entra no cálculo quando:

- possui a propriedade `type: confession`;
- possui a propriedade `Data da confissão` com uma data válida;
- a data não está no futuro;
- não está dentro da pasta `templates/`.

Formato esperado:

```yaml
---
tags:
  - confissão
type: confession
Data da confissão: 2026-07-11
---
```

O hook `useDashboard` percorre as notas elegíveis e mantém aquela com a maior
`Data da confissão`. A Home compara essa data com o dia local atual, considerando
somente as datas do calendário, sem horários. A diferença é calculada em UTC a
partir dos componentes ano, mês e dia para evitar resultados incorretos em
mudanças de fuso horário ou horário de verão. Por exemplo, entre `2026-07-11` e
`2026-08-08` são exibidos **28 dias**.

O número é recalculado após a meia-noite e quando uma nota é criada, modificada,
renomeada ou excluída. O título do card abre `processed/Confissões.md`. Se nenhuma
nota válida for encontrada, o card exibe `—` e a mensagem “Nenhuma data
encontrada”.

### Tarefas

O hook `useDashboard` detecta tarefas pela propriedade `type: task`. Campos relevantes:

```yaml
---
tags: [task]
type: task
title: Título da tarefa
Done: true          # ou false
Do date: "2026-08-10"
modified: 2026-08-01T20:00:00-03:00
---
```

Somente notas com `type: task` e `Done`/`done` booleano entram nos totais de
tarefas. Arquivos da pasta `templates/` são ignorados.

O botão **Nova** no card “Tarefas abertas” usa o Templater e o arquivo
`templates/Tarefa.md`. A nota é criada no local padrão configurado no Obsidian,
aberta no editor e deixada pronta para ser renomeada.

### Tarefas finalizadas

O painel **Tarefas finalizadas** mostra quantas tarefas foram concluídas
recentemente. Como a `Do date` também representa o dia em que a tarefa foi
concluída, o plugin considera **tarefas com `Done: true` e uma `Do date`
válida**, agrupadas pelo dia dessa data.

O seletor do painel alterna entre:

- **Última semana** — 7 barras diárias.
- **Último mês** — 30 barras diárias.
- **Último ano** — 12 barras mensais.

Além do gráfico, o painel resume o período:

- **Total** de tarefas concluídas.
- **Média** por dia (ou por mês, no último ano).
- **Melhor dia** (ou melhor mês) do período.
- **Dias seguidos** — sequência de dias consecutivos com pelo menos uma tarefa
  concluída, contando a partir de hoje ou de ontem.

Passar o mouse sobre uma barra mostra a data e os títulos das tarefas. O
período padrão pode ser alterado na Home ou em **Configurações → Smart Notes →
Janela do gráfico de tarefas finalizadas**; a escolha fica salva nas
configurações do plugin.

Tarefas com `Do date` no futuro não entram no gráfico, mesmo que estejam
marcadas como concluídas.

---

## Agenda ICS

O painel lateral lê diretamente feeds `.ics` privados do Google Calendar via `requestUrl` (API do Obsidian — sem CORS, sem iframe).

### Configurar calendários

Acesse **Configurações → Smart Notes** e:

1. Cole a URL ICS de cada calendário (Google Calendar: Configurações do calendário → "Endereço secreto no formato iCal").
2. Defina nome e cor (hex `#RRGGBB`).
3. Ajuste "Dias para mostrar" (padrão: 21, máximo: 90).
4. Use **Adicionar calendário** para incluir novos feeds.

> ⚠️ URLs ICS são chaves privadas de acesso. **Não as inclua em repositórios públicos.** Elas são salvas no `data.json` do plugin dentro do vault (não no código-fonte).

### Visual

Layout inspirado no Google Calendar Agenda:

```
[ 1 ]  AGO., SAB.
  ●  Dia todo   Aniversário Akira         Pessoal
  ●  13:00      Santa Missa em Latim      Rotina
  ●  20:00      Week plan                 Rotina

[ 3 ]  AGO., SEG.
  ●  08:00      Márcio Jardim             Pessoal
```

- Número do dia em círculo (azul quando é hoje).
- Eventos do dia agrupados abaixo, ordenados por horário.
- Eventos all-day exibem "Dia todo".
- Coluna do nome do calendário omitida em telas estreitas.

### Suporte a recorrência

Regras `RRULE` são expandidas pela biblioteca [`rrule`](https://github.com/jakubroztocil/rrule). Exceções `EXDATE` são respeitadas.

---

## Galeria de Livros

Detecta automaticamente todas as notas com `type: book` no frontmatter. O
campo também pode ser uma lista YAML que contenha `book`.

### Formato de nota esperado

```yaml
---
type: book
# Também aceito:
# type:
#   - book
title: O Hobbit
author: J.R.R. Tolkien
status: lendo          # lendo | lido | quero ler
progress: 42           # 0–100
rating: 5              # 0–5
cover: "https://..."   # opcional
---
```

Todos os campos além de `type` são opcionais.
Os aliases em português `autor` e `capa` também são reconhecidos.

### Funcionalidades da view

- Busca por título ou autor.
- Ordenação por título, autor, avaliação ou progresso.
- Barra de progresso e estrelas de avaliação no card.
- Clicar no card abre a nota no editor.

---

## Reminder `@remind`

Escreva `@remind` em qualquer lugar de uma nota Markdown aberta (ou use a Command Palette) e o plugin abrirá uma janela modal para definir data e hora do compromisso. O evento é criado no Google Calendar via Google Apps Script com notificação (popup reminder) de 5 minutos antes e link direto de volta para a nota no Obsidian.

### Como usar

1. Abra uma nota Markdown no editor.
2. Digite `@remind` (opcionalmente seguido do título, ex: `@remind Reunião com cliente`).
3. O modal se abre automaticamente com o título pré-preenchido e data/hora sugerida (horário local atual + 1 hora).
4. Ajuste data/hora se necessário e clique em **Criar lembrete** (ou pressione `Enter`).
5. O evento é criado no Google Calendar com:
   - **Alerta de 5 minutos antes** (popup reminder) configurado automaticamente.
   - **Link clicável** na descrição do evento (`obsidian://open?vault=...&file=...`) para abrir a nota no Obsidian com um clique.

> **Cancelamento:** Se fechar o modal ou clicar em **Cancelar**, a tag `@remind` recém-digitada é removida automaticamente da nota, sem poluir o seu texto.

---

### Registro no Markdown

Após criar o lembrete com sucesso, o plugin insere automaticamente uma linha limpa de registro na nota, logo abaixo do `@remind` (ou abaixo do cursor):

```markdown
Minha reunião importante @remind Reunião com cliente

> 📅 Lembrete criado para 20/10/2026, 14:00
```

Esse registro serve para:
- **Lembrete visual limpo**: você identifica na nota a data e hora do compromisso agendado.
- **Detecção e persistência**: ao reabrir o Obsidian, o plugin reconhece o registro `📅 Lembrete criado` nas linhas seguintes e **não reabre o modal** novamente.

#### Edição, movimentação e exclusão do `@remind`
- **Pode apagar o `@remind`?** Sim, com total segurança. O compromisso já foi criado no Google Calendar. Se você quiser limpar o texto e deixar apenas a nota com a linha `> 📅 Lembrete criado para...`, o plugin não fará nada e o evento continuará salvo na sua agenda.
- **Mover o `@remind` de lugar:** O plugin procura o registro `📅 Lembrete criado` nas **5 linhas imediatamente abaixo** da tag. Se você mover o `@remind`, mova a linha de registro junto. Se você mover apenas a palavra `@remind` para longe (mais de 5 linhas de distância do registro), o plugin entenderá que se trata de um **novo compromisso não agendado** e abrirá o modal para agendá-lo.
- **Apagar a linha `> 📅 Lembrete criado`:** Se você apagar a linha de registro mas mantiver a palavra `@remind`, o plugin entenderá que a nota ainda precisa de agendamento e abrirá o modal novamente.

#### Proteção do Frontmatter YAML
O plugin possui proteção nativa de metadados:
- Se você criar um lembrete manualmente via Command Palette enquanto estiver no topo da nota ou dentro do bloco de propriedades/frontmatter (`---`), o registro é inserido **estritamente após o fechamento do frontmatter** (`---`), garantindo que suas propriedades YAML nunca sejam corrompidas.

---

### Convivência com o Natural Language Dates Redux

O plugin foi desenhado para conviver harmoniosamente com plugins de data em linguagem natural como o **Natural Language Dates Redux**:
- O caractere `@` isolado continua reservado para o autocomplete de datas do Natural Language Dates (`@today`, `@tomorrow`, `@yesterday`, etc.).
- Ao digitar `@remind` (seguido de `Enter`, `Tab`, `Espaço` ou pausa na digitação), o Smart Notes detecta a intenção de agendamento, dispensa o menu de datas concorrente e abre o modal de criação de compromisso sem qualquer conflito.

---

### Configurar o Google Calendar (Google Apps Script)

A integração utiliza um Web App do **Google Apps Script** conectado ao Google Calendar da sua conta Google.

#### 1. Script pronto incluído no projeto (`src/reminder/index.gs`)
O arquivo [`src/reminder/index.gs`](file:///c:/Users/danny/code/smart-notes-books/src/reminder/index.gs) neste repositório contém a versão completa do script (baseada no fork do AnythingLLM Calendar Bridge com suporte a reminders de popup).

1. Acesse o [Google Apps Script](https://script.google.com/) e crie um novo projeto (ex.: `Obsidian Calendar Bridge`).
2. Cole o conteúdo de [`src/reminder/index.gs`](file:///c:/Users/danny/code/smart-notes-books/src/reminder/index.gs) no editor.
3. No topo do script, altere a constante `API_KEY` para uma chave secreta e segura de sua escolha:
   ```javascript
   const API_KEY = "SUA_CHAVE_SECRETA_AQUI";
   ```
4. Clique em **Implantar (Deploy)** → **Nova implantação (New deployment)**:
   - **Tipo:** Aplicativo da Web (Web app).
   - **Executar como (Execute as):** Eu (sua conta Google).
   - **Quem tem acesso (Who has access):** Qualquer pessoa (Anyone).
5. Autorize as permissões de acesso ao Google Calendar solicitadas pelo Google.
6. Copie a **URL do Web App** gerada (terminada em `/exec`).

#### 2. Configurar no Obsidian
No Obsidian, acesse **Configurações → Smart Notes → Google Calendar (Apps Script)** e preencha:
- **URL do Webhook:** Cole a URL do Web App (`https://script.google.com/macros/s/.../exec`).
- **API Key:** Digite a mesma chave secreta que você definiu na constante `API_KEY` do script.
- **ID do Calendário:** `primary` (calendário principal) ou o ID de um calendário específico (ex: `...@group.calendar.google.com`).

> ⚠️ As credenciais são armazenadas com segurança no arquivo `data.json` do plugin dentro da pasta `.obsidian/` do seu vault local. Nunca compartilhe esse arquivo publicamente.

---

## Comandos

| Ação | Como acessar |
|---|---|
| Abrir Home dashboard | Ícone 🏠 no ribbon · Command Palette |
| Abrir painel de Agenda | Command Palette → "Abrir painel de Agenda" |
| Abrir view de Livros | Command Palette → "Abrir view de Livros" |
| Abrir painel Notas por tipo | Command Palette → "Abrir painel Notas por tipo" |
| Criar lembrete da nota atual | Command Palette → "Criar lembrete da nota atual" |

O **Home dashboard** abre como aba no editor principal. A **Agenda** abre como painel na sidebar direita.

---

## Instalar no vault (modo desenvolvimento)

1. Crie a pasta do plugin no vault:
   ```
   <SeuVault>/.obsidian/plugins/smart-notes/
   ```
2. Copie `manifest.json`, `styles.css` e `main.js` para essa pasta.
3. No Obsidian: **Configurações → Plugins da comunidade** → desativar "Modo seguro" (se necessário) → recarregar → ativar **Smart Notes**.

O script `npm run build` faz o build e copia os arquivos automaticamente para
todas as pastas `.obsidian*` do vault configurado em `scripts/copy.js` —
incluindo configurações específicas de cada dispositivo, como
`.obsidian-desktop-avell` e `.obsidian-desktop-samsung`.

---

## Desenvolver

```bash
npm install
npm run dev     # watch mode — regenera main.js a cada mudança
npm run build   # build de produção + cópia para o vault
```

`main.js` é sempre gerado a partir de `src/`. Não edite diretamente.

---

## Fluxo de dados

```
Vault (.md files)
  └─ metadataCache  ──► useBooks()      ──► BooksView
  └─ vault events   ──► useDashboard()  ──► HomeView

Google Calendar ICS feeds
  └─ requestUrl()   ──► useIcsAgenda()  ──► AgendaView
```

Todos os hooks são somente leitura. O vault nunca é modificado pelo plugin.
