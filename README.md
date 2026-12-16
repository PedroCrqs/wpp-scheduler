# wpp-scheduler

**Motor Distribuído de Divulgação Imobiliária Multi-Conta no WhatsApp com Coordenação Transacional em PostgreSQL, Segmentação Geográfica (RJ) e Engenharia Anti-Ban.**

[🇧🇷 Português](#-português) | [🇺🇸 English](#-english)

---

## 🇧🇷 Português

### Visão Geral

O **wpp-scheduler** é o motor de distribuição ativa (*outbound*) do ecossistema imobiliário **Majesto**. Sua função é transformar o inventário estruturado do banco central em uma cadência diária contínua de divulgações em grupos de corretores parceiros no WhatsApp — operando **3 contas independentes simultaneamente** sem colisões, sem repetições no mesmo dia e respeitando rigorosamente a segmentação regional do Rio de Janeiro.

Em vez de depender de agendamentos manuais ou filas isoladas, cada instância consulta diretamente o PostgreSQL compartilhado, reserva imóveis de forma atômica, aplica formatação visual diferenciada por conta, classifica o bairro do anúncio para selecionar apenas os grupos compatíveis e executa os envios com múltiplas camadas de humanização e autorrecuperação de sessões Chromium.

---

### Papel no Ecossistema Majesto

O `wpp-scheduler` atua acoplado via PostgreSQL ao sistema de registro `imoveis-database`, dividindo a mesma base viva com os módulos de vitrine e inteligência de mercado:

```mermaid
flowchart LR
    PG[("PostgreSQL 16 (Imoveis, Dispatched_Today, Dispatch_Cycle)")] -->|"Reserva Transacional Atômica"| A1["Worker account1 (Chromium)"]
    PG -->|"Reserva Transacional Atômica"| A2["Worker account2 (Chromium)"]
    PG -->|"Reserva Transacional Atômica"| A3["Worker account3 (Chromium)"]
    A1 -->|"Segmentação + Anti-Ban"| G["Grupos Gerais (com excludeClasses) & Grupos Regionais RJ"]
    A2 -->|"Segmentação + Anti-Ban"| G
    A3 -->|"Segmentação + Anti-Ban"| G
```

- **`imoveis-database`:** Detém a tabela `Imoveis` (lida em modo somente leitura com filtro `ImovelStatus = 'Disponível'`), as tabelas de coordenação (`Dispatched_Today`, `Dispatch_Cycle`) e o `docker-compose.yml` que orquestra o banco junto às 3 instâncias (`wpp-account1`, `wpp-account2`, `wpp-account3`). Assim que um imóvel é vendido ou retirado no `imoveis-database`, deixa automaticamente de entrar nas próximas reservas.
- **`sentinel_bot` & `site-de-parcerias`:** Consomem o mesmo inventário central — enquanto o `wpp-scheduler` empurra oferta ativa para grupos de corretores, o `sentinel_bot` monitora demandas entrantes e o `site-de-parcerias` provê o catálogo web sob demanda.

---

### Arquitetura e Fluxo de Dados

A aplicação (~1.712 linhas em Node.js CommonJS) separa responsabilidades em 12 módulos coesos sob `src/`, eliminando acoplamento entre sessão WhatsApp, banco de dados, agendamento e envio:

```text
wpp-scheduler/
├── index.js                 # Bootstrap da aplicação
├── Dockerfile               # Imagem node:18-slim + Chromium de sistema (usuário não-root node)
├── src/
│   ├── client.js            # Ciclo de vida whatsapp-web.js, LocalAuth, watchdogs e roteador de eventos
│   ├── auto-scheduler.js    # Seleção transacional no PostgreSQL, deduplicação diária e rotação de ciclo
│   ├── scheduler.js         # Grade de 14 slots com jitter, node-cron, reset à meia-noite e watchdog
│   ├── dispatcher.js        # Fila serializada FIFO, Fisher-Yates, delays anti-ban e fail-fast
│   ├── neighborhood.js      # Extração de bairro por regex, normalização NFD e resolução de grupos/exclusões
│   ├── config.js            # Carregamento em 3 camadas de contas/grupos e catálogo geográfico RJ
│   ├── commands.js          # Plano de controle administrativo autenticado via self-chat
│   ├── persistence.js       # Estado local em JSON (fila, agenda, logs rotativos) e recuperação de boot
│   ├── format.js            # Transformações visuais por conta (mergeFormat, mergeFormat2)
│   ├── helpers.js           # Primitivas anti-ban (sleep, Fisher-Yates shuffle, microVary)
│   ├── state.js             # Singleton de estado em memória da instância
│   └── db.js                # Pool pg conectado ao PostgreSQL compartilhado
└── tests/
    └── neighborhood.test.js # Testes unitários de roteamento e excludeClasses (node:test)
```

#### Coordenação Transacional Multi-Instância (`src/auto-scheduler.js`)

O algoritmo resolve dois requisitos simultâneos: **nenhum imóvel pode ser anunciado por duas contas no mesmo dia** (`Dispatched_Today`) e **cada conta deve percorrer toda a carteira antes de repetir um imóvel** (`Dispatch_Cycle`).

1. **Limpeza e Transação Única (`BEGIN`..`COMMIT`):** Remove reservas de dias anteriores (`America/Sao_Paulo`), consulta os imóveis disponíveis fora do ciclo atual da instância e, caso o ciclo tenha se esgotado, reinicia apenas as linhas daquela instância em `Dispatch_Cycle`.
2. **Reserva Atômica sem Locks Externos:** Seleciona até 14 candidatos e executa `INSERT INTO Dispatched_Today ... ON CONFLICT (ImovelID, Reserved_At) DO NOTHING RETURNING ImovelID`.
3. **Segunda Passagem de Complemento:** Se outra conta tiver reservado concorrentemente algum candidato na mesma janela, uma segunda consulta complementa os slots restantes dentro da mesma transação.
4. **Commit Diferido de Ciclo:** A marcação em `Dispatch_Cycle` (`markAsSentInCycle`) não ocorre na reserva — só é gravada em `dispatcher.js` **após a confirmação do envio** em pelo menos um grupo, evitando que falhas de rede ou quedas do navegador queimem imóveis da rotação.

#### Segmentação Geográfica Imobiliária (`src/neighborhood.js`)

O motor extrai o bairro a partir do primeiro token em itálico (`_..._`) da descrição padronizada do anúncio, remove acentos via normalização Unicode `NFD` e realiza correspondência por fronteira de token priorizada pelo termo mais longo (evitando colisões como `Tijuca` vs `Barra da Tijuca` ou `Barra` vs `Barra Olímpica`):

- **Classes Territoriais:** `JACAREPAGUA` (10 bairros), `BARRA`, `RECREIO`, `VARGENS`, `BARRA_OLIMPICA`, `ZONA_SUL` (todos os 18 bairros oficiais do IPP + sub-regiões como Arpoador, Horto e Fonte da Saudade), `ZONA_NORTE` (Tijuca e Grande Tijuca), `CENTRO` (Centro e região central), classe composta exclusiva de grupos `RECREIO_BARRA` e fallback `GENERAL`.
- **Exclusões por Classe (`excludeClasses`):** Grupos gerais podem declarar exceções declarativas (por exemplo, impedindo que anúncios `ZONA_SUL` sejam enviados a grupos de corretores focados na Zona Oeste/Sudoeste), com deduplicação final via `Set`.

#### Plano de Controle e Isolamento de Sessão

Após a remoção de uma interface web legada (`dashboard.html`) na `v5.2.0`, o plano de controle opera de forma enxuta diretamente pelo *self-chat* autenticado de cada conta (validado por `fromMe` e identidade `@lid` BSUID / `@c.us`), protegido contra loops de retroalimentação por prefixos reservados (`botPrefixes`) e um `Set` de mensagens já processadas.

---

### Stack Tecnológica

| Camada | Tecnologia | Versão / Detalhe | Papel no Projeto |
| :--- | :--- | :--- | :--- |
| **Runtime** | Node.js (CommonJS) | `node:18-slim` (Docker) / `v22` (host) | Execução assíncrona dos workers e orquestração de timers. |
| **Automação WhatsApp** | `whatsapp-web.js` | `1.34.8` (tarball HTTPS `38eb45b`) | Controle de sessão WhatsApp Web com `LocalAuth` persistente. |
| **Browser Engine** | `puppeteer` + Chromium | `25.3.0` + `/usr/bin/chromium` | Execução headless usando Chromium nativo do Debian no container. |
| **Banco de Dados** | PostgreSQL + `pg` | PostgreSQL 16 / `pg` `8.22.0` | Leitura de inventário e coordenação transacional entre contas. |
| **Agendamento** | `node-cron` | `4.6.0` | Disparo dos 14 slots diários, reset à meia-noite e watchdog por minuto. |
| **Testes** | `node:test` + `node:assert/strict` | Nativo do Node.js | Validação unitária sem dependências externas de teste. |

---

### Ambiente de Produção e Operação

Em produção, o sistema roda como 3 containers isolados (`wpp-account1`, `wpp-account2`, `wpp-account3`) conectados à rede interna `imoveis-net` junto ao PostgreSQL 16 (suportando também supervisão via PM2):

- **Isolamento de Recursos e Sessões:** Cada container executa como usuário não-root `node` (`1000:1000`), recebe `shm_size: 2gb` para estabilidade de memória compartilhada do Chromium e isola sessão, fila, agenda e logs em diretórios segregados por instância (`data/<instância>/`).
- **Engenharia Anti-Ban em 5 Camadas:**
  1. *Jitter de Grade:* 14 horários base (`09:00`–`22:00`, `America/Sao_Paulo`), cada um deslocado aleatoriamente entre `0` e `45` minutos.
  2. *Embaralhamento de Grupos:* Algoritmo Fisher-Yates não-mutável a cada disparo, evitando padrões fixos de ordem de envio.
  3. *Ritmo Dinâmico:* Intervalo aleatório de `4–12s` entre grupos consecutivos, com pausa estendida de `15–35s` a cada 5 grupos.
  4. *Variação de Fingerprint (`microVary`):* Injeção de um caractere Unicode de largura zero (`\u200B`, `\u200C`, `\u200D`, `\uFEFF`) em posição aleatória distinta por envio.
  5. *Diferenciação Visual por Conta:* Cada instância aplica uma assinatura própria de formatação/emojis (`mergeFormat`, `mergeFormat2` ou formato cru) sobre o mesmo inventário.
- **Autorrecuperação e Resiliência do Chromium:**
  - Limpeza automática de locks órfãos do perfil Chromium (`SingletonLock`, `SingletonSocket`, `SingletonCookie`) no boot.
  - Desativação do `LocalWebCache` (`webVersionCache: { type: "none" }`) evitando falhas silenciosas de permissão e quebras de DOM em atualizações do WhatsApp Web.
  - Watchdog pós-autenticação (`AUTH_READY_TIMEOUT_MS`, padrão 120s) aliado a listener `pageerror` (deduplicado por `WeakSet`) que intercepta erros silenciosos do Puppeteer (`EACCES`, `EROFS`, `ENOSPC`) e aciona reinício protegido contra reentrância (`scheduleRestart`).
  - *Fail-fast* em erros irreversíveis de sessão (`detached Frame`, `ERR_NETWORK_CHANGED`, `ERR_NAME_NOT_RESOLVED`), encerrando o processo para reciclagem limpa pelo orquestrador.
  - Recuperação de crash na inicialização (`recoverSendingSlots` reverte slots interrompidos em `"sending"` para `"waiting"`) e watchdog a cada minuto (`09:00`–`22:00`) que dispara slots atrasados com escalonamento de `20–30` minutos entre pendências.
- **Observabilidade:** Log duplo (stdout + JSON rotativo de até 500 entradas por instância) com tags estruturadas por subsistema (`AUTO-SCHEDULER`, `DISPATCH`, `WATCHDOG`, `RECOVERY`, `RESET`, `ERROR`).

---

### Decisões de Engenharia e Trade-offs

1. **SQLite + Lock de Arquivo no Drive → PostgreSQL Transacional (`v5.0.0`):** Na versão 4.x, as 3 contas sincronizavam um arquivo SQLite via Google Drive coordenado por lock exclusivo `open(..., "wx")` com timeout de 60s. Migrar para `INSERT ... ON CONFLICT DO NOTHING RETURNING` no PostgreSQL eliminou latência de sincronização e falhas de lock parcial, aproveitando o banco já centralizado pelo ecossistema.
2. **Commit de Ciclo Pós-Envio (`v4.0.3`):** Separar a reserva diária (`Dispatched_Today`) do registro de ciclo (`Dispatch_Cycle`) impediu que instabilidades do WhatsApp Web fizessem imóveis desaparecerem da rotação sem nunca terem sido enviados.
3. **Pin de `whatsapp-web.js` via Tarball HTTPS (`v5.2.1`):** Fixar o commit upstream via `codeload.github.com` resolveu regressões críticas do WhatsApp Web (`/login/` e `_serialized`) sem exigir `git` ou chaves SSH durante builds Docker.
4. **Resolução Estrutural de Falha Pós-Autenticação (`v5.2.3`):** Em vez de mascarar travamentos entre `authenticated` e `ready`, a causa raiz (conflito de UID no cache local + rejeições silenciosas no browser) foi eliminada alinhando o container ao usuário `node` (`1000:1000`), desativando `LocalWebCache` e expondo eventos `pageerror`.
5. **Configuração Externa em 3 Camadas (`v5.2.0`):** JIDs de grupos e BSUIDs sensíveis foram removidos do código-fonte e carregados dinamicamente (variável de ambiente ou arquivo externo ignorado pelo Git).
6. **Trade-offs Mapeados:** A persistência de filas locais usa `fsPromises.writeFile` direto (em vez de escrita temporária + `rename` atômico); e a seleção de formatador visual por conta ainda é resolvida por nome da instância no código em vez de atributo declarativo no JSON de contas.

---

### Estratégia de Testes

- **Framework:** Runner nativo do Node.js (`node:test` + `node:assert/strict`), sem dependências extras de desenvolvimento.
- **Cobertura Atual:** O arquivo `tests/neighborhood.test.js` valida a extração (`extractNeighborhood`), classificação (`classifyNeighborhood` — incluindo isolamento `Tijuca` vs `Barra da Tijuca`, `Barra Olímpica` vs `Barra`, `ZONA_NORTE`, `CENTRO` e todos os bairros ativos no PostgreSQL) e o núcleo de roteamento (`resolveGroups`), verificando `generalGroups`, regras de opt-out (`excludeClasses`), classes compostas (`RECREIO_BARRA`), `ZONA_SUL` e fallback `GENERAL`.
- **Escopo e Evolução:** Testes de concorrência entre 3 instâncias contra PostgreSQL foram conduzidos durante a migração da `v5.0.0`, mas ainda não há suíte automatizada versionada cobrindo `auto-scheduler.js`, `scheduler.js`, `dispatcher.js` e `persistence.js` — sendo esta a principal frente de expansão de testes do repositório.

---

### Fases de Evolução

| Fase | Versões | Marco Técnico |
| :--- | :--- | :--- |
| **Fase 1 — Protótipo Monolítico** | `1.0.0` – `v1.8.0` | Bot de arquivo único para enfileiramento manual e resolução iterativa de autenticação self-chat (`@lid` / `myBsuid`). |
| **Fase 2 — Confiabilidade de Agendamento** | `v2.0.0` – `v2.1.2` | Migração para I/O assíncrono, fila sequencial de envio, fuso `America/Sao_Paulo`, recuperação de slots perdidos e correção de race conditions. |
| **Fase 3 — Modularização & Hardening** | `v3.0.0` – `v3.6.3` | Decomposição em `src/*`, expansão para 3 contas e 14 slots diários, formatadores distintos por conta, `recoverSendingSlots` e fail-fast para erros de frame/rede. |
| **Fase 4 — Auto-Scheduling em SQLite** | `v4.0.0` – `v4.0.6` | Leitura automatizada do banco de imóveis (`Dispatch_Cycle` / `Dispatched_Today`), primitivas anti-ban (`helpers.js`), commit pós-envio e lock distribuído via arquivo no Drive. |
| **Fase 5 — PostgreSQL, Docker & Resiliência** | `v5.0.0` – `v5.3.1` | Migração para reservas atômicas no PostgreSQL, conteinerização Docker, expansão `ZONA_SUL`/`ZONA_NORTE`/`CENTRO` + `excludeClasses`, classificação por fronteira de token mais longo, localização pt-BR, desacoplamento de segredos e watchdog pós-auth com diagnóstico `pageerror`. |

---

### Licença

Copyright (c) 2024-2026 Pedro Cerqueira ([PedroCrqs](https://github.com/PedroCrqs)). Todos os direitos reservados (*All Rights Reserved*).

Este repositório é público exclusivamente para fins de portfólio e avaliação técnica. Nenhuma licença é concedida para copiar, modificar, redistribuir ou utilizar este software sem autorização prévia por escrito. Consulte o arquivo [LICENSE](LICENSE) para mais detalhes.

---

## 🇺🇸 English

### Overview

**wpp-scheduler** is the automated outbound distribution engine of the **Majesto** real estate ecosystem. It turns structured inventory stored in the central database into a continuous daily cadence of listings across partner broker WhatsApp groups—running **3 independent accounts concurrently** with zero cross-account collisions on the same day, exhaustive inventory rotation, and strict Rio de Janeiro geographic targeting.

Rather than relying on manual queues, each worker queries the shared PostgreSQL database directly, reserves properties atomically, applies per-account visual formatting, classifies the listing's neighborhood to select eligible target groups, and dispatches messages through multi-layered anti-ban pacing and Chromium self-healing mechanisms.

---

### Role in the Majesto Ecosystem

`wpp-scheduler` integrates with `imoveis-database` through the shared PostgreSQL 16 database, operating alongside the web catalog and real-time matching platform:

```mermaid
flowchart LR
    PG[("PostgreSQL 16 (Imoveis, Dispatched_Today, Dispatch_Cycle)")] -->|"Atomic Transactional Reservation"| A1["Worker account1 (Chromium)"]
    PG -->|"Atomic Transactional Reservation"| A2["Worker account2 (Chromium)"]
    PG -->|"Atomic Transactional Reservation"| A3["Worker account3 (Chromium)"]
    A1 -->|"Geo-Segmentation + Anti-Ban"| G["General Groups (with excludeClasses) & Regional Rio Groups"]
    A2 -->|"Geo-Segmentation + Anti-Ban"| G
    A3 -->|"Geo-Segmentation + Anti-Ban"| G
```

- **`imoveis-database`:** Owns `Imoveis` (queried read-only with `ImovelStatus = 'Disponível'`), coordination tables (`Dispatched_Today`, `Dispatch_Cycle`), and the `docker-compose.yml` that co-orchestrates PostgreSQL alongside `wpp-account1`, `wpp-account2`, and `wpp-account3`. Status changes in `imoveis-database` immediately exclude sold or withdrawn properties from future feed batches.
- **`sentinel_bot` & `site-de-parcerias`:** Share the same live inventory—while `wpp-scheduler` pushes outbound listings to broker groups, `sentinel_bot` monitors inbound buyer demands and `site-de-parcerias` serves the on-demand B2B web catalog.

---

### Architecture & Data Flow

The codebase (~1,712 LOC in CommonJS Node.js) isolates WhatsApp session lifecycle, database coordination, scheduling, and dispatch mechanics across 12 focused modules under `src/`:

```text
wpp-scheduler/
├── index.js                 # Application entrypoint
├── Dockerfile               # node:18-slim + Debian system Chromium (non-root node user)
├── src/
│   ├── client.js            # whatsapp-web.js lifecycle, LocalAuth, watchdogs & event routing
│   ├── auto-scheduler.js    # Transactional PostgreSQL selection, daily dedup & cycle rotation
│   ├── scheduler.js         # 14-slot jittered schedule, node-cron jobs, midnight reset & watchdog
│   ├── dispatcher.js        # Serialized FIFO queue, Fisher-Yates, anti-ban pacing & fail-fast
│   ├── neighborhood.js      # Regex neighborhood parser, NFD normalization & group/exclusion resolver
│   ├── config.js            # 3-tier account/group config loader & Rio neighborhood taxonomy
│   ├── commands.js          # Authenticated self-chat control plane
│   ├── persistence.js       # Local JSON state (queue, schedule, rolling logs) & boot recovery
│   ├── format.js            # Per-account visual formatting templates (mergeFormat, mergeFormat2)
│   ├── helpers.js           # Anti-ban primitives (sleep, Fisher-Yates shuffle, microVary)
│   ├── state.js             # In-memory instance runtime state singleton
│   └── db.js                # Shared PostgreSQL pg.Pool
└── tests/
    └── neighborhood.test.js # Unit tests for group routing & excludeClasses (node:test)
```

#### Multi-Instance Transactional Coordination (`src/auto-scheduler.js`)

The reservation engine guarantees two invariants simultaneously: **no property is broadcast by two accounts on the same calendar date** (`Dispatched_Today`), and **each account rotates through the entire available inventory before repeating a listing** (`Dispatch_Cycle`).

1. **Single-Transaction Feed (`BEGIN`..`COMMIT`):** Prunes stale reservations from previous dates (`America/Sao_Paulo`), reads available properties outside the instance's current cycle, and automatically resets only that instance's rows in `Dispatch_Cycle` upon exhaustion.
2. **Lock-Free Atomic Reservation:** Selects up to 14 candidates and runs `INSERT INTO Dispatched_Today ... ON CONFLICT (ImovelID, Reserved_At) DO NOTHING RETURNING ImovelID`.
3. **Second-Pass Complement:** If a sibling account concurrently claims one of the candidates, a second query fills the remaining slots inside the same transaction.
4. **Deferred Cycle Commit:** `markAsSentInCycle()` is intentionally executed in `dispatcher.js` **only after confirmed delivery** to at least one group—preventing browser crashes or network drops from silently burning properties out of rotation.

#### Real Estate Geographic Segmentation (`src/neighborhood.js`)

The classifier extracts the neighborhood from the first italic `_..._` token in the standardized listing description, strips diacritics via Unicode `NFD`, and runs longest-keyword-first token-boundary matching against Rio de Janeiro's real estate taxonomy (preventing collisions such as `Tijuca` vs `Barra da Tijuca` or `Barra` vs `Barra Olímpica`):

- **Territorial Classes:** `JACAREPAGUA` (10 neighborhoods), `BARRA`, `RECREIO`, `VARGENS`, `BARRA_OLIMPICA`, `ZONA_SUL` (all 18 official IPP neighborhoods plus sub-regions such as Arpoador, Horto, and Fonte da Saudade), `ZONA_NORTE` (Tijuca and Grande Tijuca), `CENTRO` (Centro and central area), the composite group class `RECREIO_BARRA`, and `GENERAL` fallback.
- **Class Opt-Outs (`excludeClasses`):** Broad general groups can declaratively exclude specific regions (e.g., filtering `ZONA_SUL` listings out of West/Southwest Zone broker groups), with final target deduplication via `Set`.

#### Control Plane

After retiring a legacy `dashboard.html` in `v5.2.0`, runtime administration occurs solely over each account's authenticated WhatsApp self-chat (verified via `fromMe` and `@lid` BSUID / `@c.us` identity), protected against message loops by reserved reply prefixes (`botPrefixes`) and a processed-message `Set`.

---

### Tech Stack

| Layer | Technology | Version / Detail | Role |
| :--- | :--- | :--- | :--- |
| **Runtime** | Node.js (CommonJS) | `node:18-slim` (Docker) / `v22` (host) | Asynchronous worker execution and timer orchestration. |
| **WhatsApp Automation** | `whatsapp-web.js` | `1.34.8` (HTTPS tarball `38eb45b`) | Persistent WhatsApp Web session control via `LocalAuth`. |
| **Browser Engine** | `puppeteer` + Chromium | `25.3.0` + `/usr/bin/chromium` | Headless browser runtime backed by Debian system Chromium. |
| **Database** | PostgreSQL + `pg` | PostgreSQL 16 / `pg` `8.22.0` | Shared inventory reads and atomic cross-instance reservation. |
| **Scheduling** | `node-cron` | `4.6.0` | 14 daily dispatch jobs, midnight reset, and 1-minute watchdog. |
| **Testing** | `node:test` + `node:assert/strict` | Node.js built-in | Zero-dependency unit verification. |

---

### Production Environment & Operational Design

In production, three isolated worker containers (`wpp-account1`, `wpp-account2`, `wpp-account3`) run on the `imoveis-net` bridge network alongside PostgreSQL 16 (with PM2 also supported):

- **Resource & Session Isolation:** Each container runs as non-root `node` (`1000:1000`), allocates `shm_size: 2gb` for Chromium shared memory stability, and segregates session profiles, queues, schedules, and logs under per-instance directories (`data/<instance>/`).
- **5-Layer Anti-Ban Architecture:**
  1. *Schedule Jitter:* 14 hourly base slots (`09:00`–`22:00`, `America/Sao_Paulo`), each randomly offset by `0–45` minutes.
  2. *Group Order Randomization:* Non-mutating Fisher-Yates shuffle on every dispatch.
  3. *Dynamic Inter-Group Pacing:* `4–12s` random delay between groups plus an extended `15–35s` cooldown every 5th group.
  4. *Content Fingerprint Variation (`microVary`):* Inserts a random zero-width Unicode character (`\u200B`, `\u200C`, `\u200D`, `\uFEFF`) at a random interior offset per send.
  5. *Per-Account Formatting Differentiation:* Each account renders identical inventory with distinct visual markup (`mergeFormat`, `mergeFormat2`, or raw).
- **Self-Healing & Chromium Resilience:**
  - Cleans orphaned Chromium profile locks (`SingletonLock`, `SingletonSocket`, `SingletonCookie`) prior to initialization.
  - Disables `LocalWebCache` (`webVersionCache: { type: "none" }`) to prevent silent permission failures and DOM drift across WhatsApp Web updates.
  - Arms a post-auth `ready` watchdog (`AUTH_READY_TIMEOUT_MS`, default 120s) paired with a `WeakSet`-deduplicated Chromium `pageerror` listener that catches silent browser/Puppeteer errors (`EACCES`, `EROFS`, `ENOSPC`) and triggers a re-entrancy-safe `scheduleRestart()`.
  - Fails fast (`process.exit(1)`) on unrecoverable frame/network errors (`detached Frame`, `ERR_NETWORK_CHANGED`, `ERR_NAME_NOT_RESOLVED`) so the container orchestrator performs a clean restart.
  - Boot crash recovery (`recoverSendingSlots` reverts mid-flight `"sending"` slots to `"waiting"`) and a 1-minute missed-slot watchdog (`09:00`–`22:00`) that staggers overdue catch-ups by `20–30` minutes.
- **Observability:** Dual console and per-instance rolling JSON logs (capped at 500 entries) tagged by subsystem (`AUTO-SCHEDULER`, `DISPATCH`, `WATCHDOG`, `RECOVERY`, `RESET`, `ERROR`).

---

### Engineering Choices & Trade-offs

1. **SQLite + Drive File Lock → Transactional PostgreSQL (`v5.0.0`):** Version 4.x synced a shared SQLite file through Google Drive guarded by an `open(..., "wx")` lock file with a 60s timeout. Replacing that with PostgreSQL `INSERT ... ON CONFLICT DO NOTHING RETURNING` removed sync round-trips and partial-lock risks while leveraging the ecosystem's shared database.
2. **Post-Dispatch Cycle Commit (`v4.0.3`):** Decoupling daily reservation (`Dispatched_Today`) from cycle completion (`Dispatch_Cycle`) ensures transient WhatsApp outages never silently drop listings from an account's rotation.
3. **HTTPS Tarball Pinning for `whatsapp-web.js` (`v5.2.1`):** Pinning upstream commit `38eb45b` via `codeload.github.com` delivers WhatsApp Web `/login/` and `_serialized` fixes while keeping Docker builds free of `git` or SSH key requirements.
4. **Root-Cause Fix for Post-Auth Hangs (`v5.2.3`):** Rather than masking hangs between `authenticated` and `ready`, aligning container UIDs to `node` (`1000:1000`), disabling `LocalWebCache`, and surfacing `pageerror` events resolved both the silent `EACCES` root cause and observability blind spot.
5. **3-Tier Externalized Account Configuration (`v5.2.0`):** Decoupled sensitive group JIDs and `@lid` BSUIDs from git into runtime environment/external file layers.
6. **Known Trade-offs:** Local JSON queue persistence currently uses direct `fsPromises.writeFile()` rather than temp-file + atomic `rename`; and per-account formatter selection is still mapped by instance name rather than a declarative config attribute.

---

### Testing Strategy

- **Framework:** Native Node.js test runner (`node:test` + `node:assert/strict`) with zero external test dependencies.
- **Current Coverage:** `tests/neighborhood.test.js` validates `extractNeighborhood()`, `classifyNeighborhood()` (including `Tijuca` vs `Barra da Tijuca` and `Barra Olímpica` vs `Barra` isolation, `ZONA_NORTE`, `CENTRO`, and all active PostgreSQL neighborhoods), and `resolveGroups()` routing logic across plain `generalGroups`, `{ id, excludeClasses }` opt-outs, composite `RECREIO_BARRA` matching, `ZONA_SUL`, and `GENERAL` fallbacks.
- **Current Gaps:** While 3-instance PostgreSQL concurrency was exercised during the `v5.0.0` migration, automated tests for `auto-scheduler.js`, `scheduler.js`, `dispatcher.js`, and `persistence.js` are not yet committed and represent the main testing backlog.

---

### Project Evolution & Phases

| Phase | Versions | Technical Milestone |
| :--- | :--- | :--- |
| **Phase 1 — Monolithic Prototype** | `1.0.0` – `v1.8.0` | Single-file manual queuing bot and iterative `@lid` / `myBsuid` self-chat identity resolution. |
| **Phase 2 — Scheduling Reliability** | `v2.0.0` – `v2.1.2` | Async I/O rewrite, sequential dispatch queue, `America/Sao_Paulo` timezone handling, missed-slot catch-up, and race-condition fixes. |
| **Phase 3 — Modularization & Hardening** | `v3.0.0` – `v3.6.3` | Modular decomposition under `src/*`, expansion to 3 accounts and 14 daily slots, per-account formatters, `recoverSendingSlots`, and frame/network fail-fast exits. |
| **Phase 4 — SQLite Auto-Scheduling** | `v4.0.0` – `v4.0.6` | Automated database-driven selection (`Dispatch_Cycle` / `Dispatched_Today`), anti-ban utilities (`helpers.js`), post-dispatch cycle commits, and Drive file-lock coordination. |
| **Phase 5 — PostgreSQL, Docker & Resilience** | `v5.0.0` – `v5.3.1` | Atomic PostgreSQL reservations, Docker containerization, `ZONA_SUL`/`ZONA_NORTE`/`CENTRO` + `excludeClasses`, longest-token-boundary classification, pt-BR localization, externalized secrets, and post-auth watchdog with `pageerror` diagnostics. |

---

### License

Copyright (c) 2024-2026 Pedro Cerqueira ([PedroCrqs](https://github.com/PedroCrqs)). All Rights Reserved.

This repository is publicly visible solely for portfolio and technical evaluation purposes. No license is granted to copy, modify, redistribute, or use this software without prior written permission. See [LICENSE](LICENSE) for details.
