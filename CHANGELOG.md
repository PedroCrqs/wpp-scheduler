# Changelog

All notable changes to this project will be documented in this file.  
Todas as alterações relevantes deste projeto serão documentadas neste arquivo.

Based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).  
Baseado em [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [5.3.3] - 2026-12-29

### Fixed

- **Premature post-cycle reset dispatching next day's queue early** _(src/dispatcher.js, src/scheduler.js)_
  - Removed the `state.dispatchesDone === 14` trigger that called `dailyReset(false)` immediately after slot 14, which generated next-day schedules, armed `node-cron` jobs for the same evening, reserved extra rows under the current date in `Dispatched_Today`, and destroyed `state.resetCronTask`.
  - Protected `dailyReset(reschedule)` with `try ... finally` so `initResetScheduler()` remains armed even if `autoFeedQueue()` fails transiently, and only destroys `resetCronTask` when `reschedule` is `false`.
  - Restored the `state.scheduleDate !== todaySP` guard in `checkMissedDispatches()` and null-safe `state.resetCronTask?.destroy()` in `handleStopMidnightReset()`.

- **Stale cross-day queue and schedule persistence on boot** _(src/persistence.js, src/client.js, src/commands.js, src/helpers.js, src/auto-scheduler.js)_
  - Restricted `loadQueue()` and `loadSchedule()` to `America/Sao_Paulo` today (`toSPDate()`), preventing yesterday's crashed queues or stale schedules from blocking today's auto-feed or watchdog checks.
  - Extracted shared `toSPDate()` helper in `src/helpers.js` and awaited `persistence.saveSchedule()` in `client.js` and `commands.js`.

### Added

- **Regression tests for reset, watchdog, and persistence** _(tests/scheduler.test.js)_
  - Added `node:test` coverage verifying slot 14 does not trigger a premature reset, `dailyReset(true)` preserves the midnight cron on DB errors, `dailyReset(false)` tears it down, `checkMissedDispatches()` ignores stale dates, and `loadQueue()`/`loadSchedule()` reject yesterday's files.

### Corrigido

- **Reset prematuro pós-ciclo disparando a fila do dia seguinte no mesmo dia** _(src/dispatcher.js, src/scheduler.js)_
  - Removido o gatilho `state.dispatchesDone === 14` que chamava `dailyReset(false)` logo após o 14º disparo, evitando a criação antecipada de crons para a mesma noite, reservas duplicadas na data atual em `Dispatched_Today` e a destruição de `state.resetCronTask`.
  - Protegido `dailyReset(reschedule)` com `try ... finally` para manter `initResetScheduler()` armado mesmo em falhas transitórias de `autoFeedQueue()`, destruindo `resetCronTask` apenas quando `reschedule` for `false`.
  - Restaurada a guarda `state.scheduleDate !== todaySP` em `checkMissedDispatches()` e usado `state.resetCronTask?.destroy()` em `handleStopMidnightReset()`.

### Alterado / Adicionado

- **Persistência diária estrita e testes de regressão** _(src/persistence.js, src/client.js, src/commands.js, src/helpers.js, src/auto-scheduler.js, tests/scheduler.test.js)_
  - Restringidos `loadQueue()` e `loadSchedule()` à data atual em `America/Sao_Paulo` (`toSPDate()`), evitando que filas ou agendas de dias anteriores bloqueiem o auto-feed ou o watchdog no boot.
  - Centralizado `toSPDate()` em `src/helpers.js`, adicionado `await` em `persistence.saveSchedule()` e incluída suíte `node:test` em `tests/scheduler.test.js`.

---

## [5.3.2] - 2026-12-21

### Changed

- **Chromium V8 heap cap & off-hours preventive tab reload** _(src/client.js)_
  - Added `--js-flags=--max-old-space-size=512` to Puppeteer launch arguments to force V8 garbage collection before renderer memory leaks escalate.
  - Added `initTabRefreshScheduler()` (`America/Sao_Paulo`) to reload the WhatsApp Web tab (`client.pupPage.reload({ waitUntil: "domcontentloaded" })`) during the quiet off-hours window (`03:15` for `account1`, `03:30` for `account2`, `03:45` for `account3`), avoiding both the `00:00` daily reset and `09:00–22:45` dispatch slots.
  - Guarded tab reload with `isClientReady && !state.dispatchRunning && state.pendingDispatches.length === 0` so active or queued dispatches are never interrupted.

### Fixed

- **Duplicate missed-dispatch cron on `ready`** _(src/client.js)_
  - Guarded `cron.schedule("* * * * *", checkMissedDispatches)` with `missedCheckCronInitialized` so re-emitted `ready` events after preventive tab reloads or client restarts do not stack duplicate cron tasks.

### Alterado

- **Limite de heap V8 do Chromium e reload preventivo da aba na madrugada** _(src/client.js)_
  - Adicionado `--js-flags=--max-old-space-size=512` aos argumentos do Puppeteer para acionar o *garbage collector* do V8 antes que vazamentos do *renderer* cresçam em excesso.
  - Adicionado `initTabRefreshScheduler()` (`America/Sao_Paulo`) para recarregar a aba do WhatsApp Web (`client.pupPage.reload({ waitUntil: "domcontentloaded" })`) fora do reset das `00:00` e antes dos disparos das `09:00` (`03:15` para `account1`, `03:30` para `account2`, `03:45` para `account3`).
  - Protegido o reload com `isClientReady && !state.dispatchRunning && state.pendingDispatches.length === 0`, adiando a manutenção se houver disparo em curso ou pendente.

### Corrigido

- **Cron duplicado de `checkMissedDispatches` no evento `ready`** _(src/client.js)_
  - Protegido `cron.schedule("* * * * *", checkMissedDispatches)` com `missedCheckCronInitialized` para evitar múltiplas instâncias do cron após reloads preventivos da aba ou reinicializações do cliente.

---

## [5.3.1] - 2026-12-16

### Fixed

- **Neighborhood substring collisions (`Tijuca` vs `Barra da Tijuca`, `Barra Olímpica` vs `Barra`)** _(src/neighborhood.js, tests/neighborhood.test.js)_
  - Removed reverse substring matching (`keyNorm.includes(normalized)`) that caused `"tijuca"` to match `"barra da tijuca"` and misroute Tijuca listings to `BARRA` / `RECREIO_BARRA` groups.
  - Replaced insertion-order matching with longest-keyword-first token-boundary matching, ensuring `"barra olimpica"` resolves to `BARRA_OLIMPICA` instead of matching `"barra"` (`BARRA`), and `"barra da tijuca"` / `"joá / barra da tijuca"` resolve to `BARRA` without colliding with `Tijuca`.
  - Added null/non-string guards in `extractNeighborhood()` and `classifyNeighborhood()`.

### Added

- **`ZONA_NORTE` and `CENTRO` neighborhood classes** _(src/config.js, tests/neighborhood.test.js, README.md)_
  - Added `ZONA_NORTE` (covering Tijuca, Maracanã, Vila Isabel, Grajaú, Andaraí, Praça da Bandeira, Alto da Boa Vista, São Cristóvão, and Méier) and `CENTRO` (covering Centro, Lapa, Santa Teresa, Cidade Nova, Estácio, Rio Comprido, Catumbi, Saúde, Gamboa, and Santo Cristo) based on active `Disponível` listings in PostgreSQL (`imoveis-database`).
  - Expanded `tests/neighborhood.test.js` with unit tests covering `classifyNeighborhood()` and `extractNeighborhood()` across all active PostgreSQL neighborhoods.

### Corrigido

- **Colisões de substring na classificação de bairros (`Tijuca` vs `Barra da Tijuca`, `Barra Olímpica` vs `Barra`)** _(src/neighborhood.js, tests/neighborhood.test.js)_
  - Removida a comparação reversa por substring (`keyNorm.includes(normalized)`), que fazia `"tijuca"` casar com `"barra da tijuca"` e direcionar imóveis da Tijuca para grupos de `BARRA` / `RECREIO_BARRA`.
  - Substituída a busca por ordem de inserção por correspondência com fronteira de token ordenada do termo mais longo para o mais curto, garantindo que `"barra olimpica"` seja classificado como `BARRA_OLIMPICA` (sem cair em `"barra"`) e que `"barra da tijuca"` / `"joá / barra da tijuca"` sejam classificados como `BARRA` sem colidir com `Tijuca`.
  - Adicionadas validações defensivas para entradas nulas ou inválidas em `extractNeighborhood()` e `classifyNeighborhood()`.

### Adicionado

- **Classes territoriais `ZONA_NORTE` e `CENTRO`** _(src/config.js, tests/neighborhood.test.js, README.md)_
  - Adicionadas as classes `ZONA_NORTE` (cobrindo Tijuca, Maracanã, Vila Isabel, Grajaú, Andaraí, Praça da Bandeira, Alto da Boa Vista, São Cristóvão e Méier) e `CENTRO` (cobrindo Centro, Lapa, Santa Teresa, Cidade Nova, Estácio, Rio Comprido, Catumbi, Saúde, Gamboa e Santo Cristo) com base nos imóveis marcados como `Disponível` no PostgreSQL (`imoveis-database`).
  - Expandido `tests/neighborhood.test.js` com testes unitários para `classifyNeighborhood()` e `extractNeighborhood()` cobrindo todos os bairros ativos no banco.

---

> **Commit:** `fix(neighborhood): prevent Tijuca/Barra collisions and add ZONA_NORTE and CENTRO classes [v5.3.1]`  
> **Tag:** `v5.3.1`

---

## [5.3.0] - 2026-12-02

### Added

- **Class-based exclusions in `generalGroups`** _(src/neighborhood.js, src/dispatcher.js, accounts.example.json)_
  - `generalGroups` entries now accept `{ id, excludeClasses }` objects in addition to plain string IDs, allowing a general group to opt out of specific neighborhood classes (e.g., `excludeClasses: ["ZONA_SUL"]`).
  - Updated `dispatcher.js` fallback (`resolveGroups("GENERAL")`) so object entries are always resolved to string group IDs.

### Changed

- **Licensing (`LICENSE`, `README.md`, `package.json`)**
  - Adopted a proprietary **All Rights Reserved** license (`UNLICENSED` in `package.json`), restricting public visibility to portfolio and technical evaluation.

### Adicionado

- **Exclusões por classe em `generalGroups`** _(src/neighborhood.js, src/dispatcher.js, accounts.example.json)_
  - Entradas em `generalGroups` agora aceitam objetos `{ id, excludeClasses }` além de strings simples, permitindo que um grupo geral ignore classes de bairros específicas (ex.: `excludeClasses: ["ZONA_SUL"]`).
  - Atualizado o fallback em `dispatcher.js` (`resolveGroups("GENERAL")`) para garantir que todas as entradas sejam resolvidas para strings de IDs de grupo.

### Alterado

- **Licenciamento (`LICENSE`, `README.md`, `package.json`)**
  - Adotada licença proprietária **All Rights Reserved** (`UNLICENSED` no `package.json`), restringindo a visibilidade pública a fins de portfólio e avaliação técnica.

---

> **Commit:** `chore(release): release v5.3.0`  
> **Tag:** `v5.3.0`

---

## [5.2.3] - 2026-11-25

### Fixed

- **Silent hang after `authenticated` (`EACCES: permission denied, mkdir './.wwebjs_cache/'`)** _(src/client.js, Dockerfile)_
  - Root cause: removing the obsolete `webVersionCache` override in `v5.2.1` made `whatsapp-web.js` fall back to its default `LocalWebCache` (`./.wwebjs_cache/` inside `/app`). Because `Dockerfile` created `pptruser` (`uid=997`) as owner of `/app` (`755`) while `docker-compose.yml` runs containers as `user: "1000:1000"` (`node`), `webCache.persist()` threw `EACCES` inside the Puppeteer-exposed `onAppStateHasSyncedEvent` callback. That rejection stayed inside the Chromium page context with no Node.js error log, aborting before `LoadUtils` and preventing `ready` from ever firing.
  - Explicitly set `webVersionCache: { type: "none" }` in `Client` options so WhatsApp Web always loads live without writing unused HTML cache files to `/app`.
  - Aligned `Dockerfile` to use the built-in `node` user (`uid/gid 1000`) instead of creating a separate `pptruser` (`uid 997`), matching runtime `user: "1000:1000"` ownership across `/app`.

### Added

- **Post-authentication `ready` watchdog and Chromium `pageerror` diagnostics** _(src/client.js, README.md)_
  - Added `attachPageErrorDiagnostics()` to listen for Chromium `pageerror` events (surfacing silent browser-side or `exposeFunction` callback rejections into application logs and triggering fast recovery on fatal filesystem/injection errors such as `EACCES`, `EROFS`, `ENOSPC`, or `ready timeout`).
  - Added `armAuthReadyWatchdog()` (configurable via `AUTH_READY_TIMEOUT_MS`, default `120000` ms) to detect sessions stuck between `authenticated` and `ready`, safely destroy Chromium, and schedule a clean retry.
  - Added centralized, re-entrancy-safe `scheduleRestart()` helper used across initialization failures, `auth_failure`, critical `pageerror` events, and post-auth watchdog timeouts.

---

### Corrigido

- **Travamento silencioso após `authenticated` (`EACCES: permission denied, mkdir './.wwebjs_cache/'`)** _(src/client.js, Dockerfile)_
  - Causa raiz: ao remover o override obsoleto de `webVersionCache` na `v5.2.1`, o `whatsapp-web.js` passou a usar o padrão `LocalWebCache` (`./.wwebjs_cache/` dentro de `/app`). Como o `Dockerfile` criava `pptruser` (`uid=997`) como dono de `/app` (`755`) enquanto o `docker-compose.yml` executa os containers como `user: "1000:1000"` (`node`), `webCache.persist()` lançava `EACCES` dentro do callback `onAppStateHasSyncedEvent` exposto ao Puppeteer. Essa rejeição permanecia silenciosa no contexto do Chromium sem log no Node.js, abortando antes de `LoadUtils` e impedindo o disparo do evento `ready`.
  - Configurado explicitamente `webVersionCache: { type: "none" }` nas opções do `Client`, garantindo carregamento ao vivo do WhatsApp Web sem gravação de cache HTML em `/app`.
  - Alinhado o `Dockerfile` para usar o usuário padrão `node` (`uid/gid 1000`) da imagem em vez de criar `pptruser` (`uid 997`), eliminando o conflito de permissões em `/app` com `user: "1000:1000"`.

### Adicionado

- **Watchdog pós-autenticação (`ready`) e diagnóstico de `pageerror` do Chromium** _(src/client.js, README.md)_
  - Adicionada `attachPageErrorDiagnostics()` para capturar eventos `pageerror` do Chromium (expondo nos logs rejeições silenciosas do browser ou de callbacks `exposeFunction`, com recuperação imediata em erros críticos de sistema de arquivos/injeção como `EACCES`, `EROFS`, `ENOSPC` ou `ready timeout`).
  - Adicionada `armAuthReadyWatchdog()` (configurável via `AUTH_READY_TIMEOUT_MS`, padrão `120000` ms) para detectar sessões presas entre `authenticated` e `ready`, encerrar o Chromium com segurança e agendar reinicialização limpa.
  - Adicionada função centralizada `scheduleRestart()` com proteção contra reentrância para falhas de inicialização, `auth_failure`, erros críticos de página e timeouts do watchdog pós-autenticação.

---

> **Commit:** `fix(client): disable local webVersionCache, align Docker UID, and add post-auth watchdog [v5.2.3]`  
> **Tag:** `v5.2.3`

---

## [5.2.2] - 2026-11-25

### Added

- **Docker build context optimization** _(.dockerignore, README.md)_
  - Added `.dockerignore` excluding `data/`, `node_modules/`, `.git/`, `.wwebjs_cache/`, `.wwebjs_auth/`, `.env*`, `ecosystem.config.js`, and documentation files from the Docker build context.
  - Prevents multi-hundred-megabyte/gigabyte runtime directories from being sent to the Docker daemon and avoids invalidating the `COPY . .` layer cache, while preserving `accounts.json` for containerized deployments.

---

### Adicionado

- **Otimização do contexto de build Docker** _(.dockerignore, README.md)_
  - Adicionado `.dockerignore` excluindo `data/`, `node_modules/`, `.git/`, `.wwebjs_cache/`, `.wwebjs_auth/`, `.env*`, `ecosystem.config.js` e arquivos de documentação do contexto de build do Docker.
  - Evita o envio de diretórios de runtime de centenas de megabytes/gigabytes para o daemon Docker e impede a invalidação do cache da camada `COPY . .`, preservando `accounts.json` para os containers.

---

> **Commit:** `chore(docker): add .dockerignore to optimize build context [v5.2.2]`  
> **Tag:** `v5.2.2`

---

## [5.2.1] - 2026-11-25

### Fixed

- **WhatsApp Web `/login/` route timeout (`Waiting failed: 30000ms exceeded`)** _(package.json, package-lock.json)_
  - Root cause: WhatsApp Web (`2.3000.1056245197`) began redirecting logged-out sessions to `https://web.whatsapp.com/login/`, where `WAWebSocketModel` is no longer exposed and was replaced by `WAWebBackendEventBus`.
  - Updated `whatsapp-web.js` to upstream commit `38eb45b` (`wwebjs/whatsapp-web.js#201990`, installed via HTTPS tarball so Docker builds require no `git` binary or SSH keys), which also includes the upstream `id._serialized` fallback fix previously sourced from a now-deleted temporary fork.
- **Cascading Chromium profile lock errors on retry and container restarts** _(src/client.js)_
  - Updated `startBot()` to safely call `await client.destroy()` in its `catch` block before scheduling a retry, preventing `The browser is already running` loops after initialization timeouts.
  - Added `cleanStaleSessionLocks()` before `client.initialize()` to clear orphaned Chromium `SingletonLock`/`SingletonSocket`/`SingletonCookie` files left behind by unclean stops or container hostname changes (`Code: 21`).
  - Moved `authenticated` and `SIGTERM` listeners outside `client.once("ready")` so authentication transitions are logged and graceful shutdown destroys Chromium even before `ready`.

### Changed

- **Removed obsolete `webVersionCache` override** _(src/client.js)_
  - Removed the broken remote `webVersionCache` URL (`2.3000.1014589918-alpha.html`, returning HTTP 404) and invalid nested `webVersion`/`webVersionCache` keys inside `LocalAuth`.

---

### Corrigido

- **Timeout na rota `/login/` do WhatsApp Web (`Waiting failed: 30000ms exceeded`)** _(package.json, package-lock.json)_
  - Causa raiz: o WhatsApp Web (`2.3000.1056245197`) passou a redirecionar sessões deslogadas para `https://web.whatsapp.com/login/`, onde o módulo `WAWebSocketModel` foi substituído por `WAWebBackendEventBus`.
  - Atualizada a dependência `whatsapp-web.js` para o commit upstream `38eb45b` (`wwebjs/whatsapp-web.js#201990`, via tarball HTTPS para compatibilidade com builds Docker sem `git` nem chaves SSH), que também já incorpora o fix de fallback de `id._serialized` anteriormente obtido de um fork temporário removido.
- **Erros em cascata de lock de perfil do Chromium em retentativas e reinícios de container** _(src/client.js)_
  - Atualizado `startBot()` para executar `await client.destroy()` com segurança no bloco `catch` antes de agendar nova tentativa, evitando o loop `The browser is already running` após timeouts de inicialização.
  - Adicionada a função `cleanStaleSessionLocks()` antes de `client.initialize()` para limpar arquivos órfãos `SingletonLock`/`SingletonSocket`/`SingletonCookie` deixados por encerramentos abruptos ou troca de hostname do container (`Code: 21`).
  - Movidos os ouvintes `authenticated` e `SIGTERM` para fora de `client.once("ready")`, garantindo log da transição de autenticação e encerramento gracioso do Chromium mesmo antes do evento `ready`.

### Modificado

- **Remoção do override obsoleto de `webVersionCache`** _(src/client.js)_
  - Removida a URL remota quebrada de `webVersionCache` (`2.3000.1014589918-alpha.html`, que retornava HTTP 404) e as chaves inválidas `webVersion`/`webVersionCache` aninhadas dentro de `LocalAuth`.

---

> **Commit:** `fix(client): update whatsapp-web.js for /login/ route and fix startup retry cleanup [v5.2.1]`  
> **Tag:** `v5.2.1`

---

## [5.2.0] - 2026-11-02

### Added

- **Portuguese WhatsApp bot commands** _(client.js, commands.js, README.md)_
  - Introduced primary commands in Portuguese (`!limpar`, `!reiniciar`, `!disparar`, `!grupos`, `!limpar-reservas`, `!parar-reinicio`, with flag `--reagendar`).
  - Preserved backward-compatible aliases for legacy English commands (`!clear`, `!reset`, `!fire`, `!groups`, `!clearReservations`, `!stopreset`, `!stopMidnightReset`).
- **Secure and unversioned account configuration** _(config.js, accounts.example.json, .gitignore, README.md)_
  - Added support for loading account configurations from `ACCOUNTS_JSON` environment variable, custom path via `ACCOUNTS_CONFIG_PATH`, or local unversioned `accounts.json` / `data/accounts.json`.
  - Added `accounts.example.json` template documenting the required structure with placeholder values.
  - Added native Node.js `.env` loading via `process.loadEnvFile()`.

### Changed

- **Extracted sensitive account data from version control** _(config.js, .gitignore)_
  - Removed hardcoded WhatsApp group IDs, phone numbers, and account BSUIDs (`@lid`) from `src/config.js`.
  - Ignored `accounts.json` and `data/accounts.json` in `.gitignore`.
- **Full Brazilian Portuguese localization for UI and logs** _(client.js, commands.js, dispatcher.js, scheduler.js, auto-scheduler.js, persistence.js, config.js, index.js)_
  - Translated all user-facing WhatsApp messages, queue alerts, schedule status reports, and execution confirmations to Portuguese (pt-BR).
  - Translated internal runtime event logs, startup messages, watchdog alerts, and console notifications to Portuguese while maintaining English code symbols.
  - Translated all source code comments to Portuguese across all modules.

### Removed

- **Deprecated dashboard module** _(dashboard.html)_
  - Removed outdated and unused `dashboard.html` file from the project.

---

### Adicionado

- **Comandos do bot do WhatsApp em português** _(client.js, commands.js, README.md)_
  - Adicionados comandos primários em português (`!limpar`, `!reiniciar`, `!disparar`, `!grupos`, `!limpar-reservas`, `!parar-reinicio`, incluindo a opção `--reagendar`).
  - Mantidos aliases para os comandos legados em inglês (`!clear`, `!reset`, `!fire`, `!groups`, `!clearReservations`, `!stopreset`, `!stopMidnightReset`) para garantir retrocompatibilidade total.
- **Configuração segura e não versionada de contas** _(config.js, accounts.example.json, .gitignore, README.md)_
  - Adicionado suporte ao carregamento de configurações de contas a partir da variável de ambiente `ACCOUNTS_JSON`, caminho customizado via `ACCOUNTS_CONFIG_PATH` ou arquivo local não versionado `accounts.json` / `data/accounts.json`.
  - Adicionado o arquivo modelo `accounts.example.json` documentando a estrutura necessária com dados fictícios.
  - Adicionado suporte a carregamento nativo de `.env` via `process.loadEnvFile()`.

### Modificado

- **Extração de dados sensíveis de contas do controle de versão** _(config.js, .gitignore)_
  - Removidos IDs de grupos, números e BSUIDs (`@lid`) que estavam diretamente fixados no código-fonte em `src/config.js`.
  - Ignorados `accounts.json` e `data/accounts.json` no `.gitignore`.
- **Localização completa da UI e logs para Português do Brasil (pt-BR)** _(client.js, commands.js, dispatcher.js, scheduler.js, auto-scheduler.js, persistence.js, config.js, index.js)_
  - Tradução de todas as mensagens enviadas pelo bot no WhatsApp, alertas de fila cheia, relatórios de status e confirmações de disparos.
  - Tradução de todos os logs de eventos, mensagens de inicialização no terminal, alertas do watchdog e notificações, preservando identificadores de código-fonte em inglês.
  - Tradução de comentários internos nos módulos para português.

### Removido

- **Módulo de painel obsoleto** _(dashboard.html)_
  - Removido o arquivo `dashboard.html` desatualizado e sem uso no projeto.

---

> **Commit:** `feat(config): decouple sensitive account data into environment configuration [v5.2.0]`  
> **Tag:** `v5.2.0`

---

## [5.1.0] - 2026-10-26

### Added

- **Zona Sul neighborhood classification and group routing** _(config.js)_
  - Added `ZONA_SUL` category to `NEIGHBORHOOD_CLASSES` covering all 18 official Zona Sul neighborhoods (Botafogo, Catete, Copacabana, Cosme Velho, Flamengo, Gávea, Glória, Humaitá, Ipanema, Jardim Botânico, Lagoa, Laranjeiras, Leblon, Leme, Rocinha, São Conrado, Urca, Vidigal) plus prominent market sub-regions (Arpoador, Horto, Fonte da Saudade).
  - Enabled routing logic so announcements in these neighborhoods are classified as `ZONA_SUL` and dispatched to targeted `SPECIFIC_GROUPS` configured for the region, in addition to `GENERAL_GROUPS`.
  - Added placeholder slots for `ZONA_SUL` group definitions across all account instances (`account1`, `account2`, `account3`).

---

### Adicionado

- **Classificação de bairros e direcionamento de grupos para Zona Sul** _(config.js)_
  - Adicionada a categoria `ZONA_SUL` em `NEIGHBORHOOD_CLASSES`, cobrindo todos os 18 bairros oficiais da Zona Sul carioca (Botafogo, Catete, Copacabana, Cosme Velho, Flamengo, Gávea, Glória, Humaitá, Ipanema, Jardim Botânico, Lagoa, Laranjeiras, Leblon, Leme, Rocinha, São Conrado, Urca e Vidigal) e sub-regiões de alta relevância imobiliária (Arpoador, Horto, Fonte da Saudade).
  - Habilitada a regra de despacho para que imóveis nestes bairros sejam classificados como `ZONA_SUL` e enviados aos `SPECIFIC_GROUPS` associados à região, além dos `GENERAL_GROUPS`.
  - Adicionados campos/espaços reservados para grupos de `ZONA_SUL` na configuração de todas as contas (`account1`, `account2`, `account3`).

---

> **Commit:** `feat(config): add ZONA_SUL neighborhood class and group routing support [v5.1.0]`  
> **Tag:** `v5.1.0`

---

## [5.0.0] - 2026-07-19

### Changed

- **Migrated database layer from SQLite to PostgreSQL** _(auto-scheduler.js, scheduler.js, db.js)_
  - Context: the underlying `imoveis-database` was migrated from a local SQLite file to a PostgreSQL server shared live by the CLI, the website, and this bot's concurrent instances (`account1/2/3`).
  - `src/db.js` (new): shared `pg.Pool` reading `DATABASE_URL` from the environment.
  - `auto-scheduler.js` rewritten: `node:sqlite` direct file access replaced with parameterized `pg` queries. Row access adjusted for Postgres' lowercase-folded unquoted identifiers (`row.ImovelID` → `row.imovelid`).

### Removed

- **File-based distributed lock and Drive `.db` sync** _(auto-scheduler.js, scheduler.js)_
  - Root cause it existed for: SQLite can't handle concurrent multi-process writes safely, so the 3 bot instances previously coordinated via `acquireLock()`/`releaseLock()` (a lock file on Google Drive) plus `doBackup("download"/"upload")` copying the entire `.db` before/after every reservation cycle — expensive, and prone to leaving a stuck lock if an instance died mid-run (hence the old `LOCK_TIMEOUT_MS` safety net).
  - With Postgres this entire mechanism is unnecessary: `fetchAndReserveAnnouncements` now reserves properties inside a single transaction using `INSERT ... ON CONFLICT (ImovelID, Reserved_At) DO NOTHING RETURNING ImovelID` — atomic at the database level. Two instances racing for the same property simply can't both succeed; no file lock, no Drive round-trip.
  - Verified with a concurrency test: 3 simulated instances calling `fetchAndReserveAnnouncements` simultaneously against a real Postgres — zero duplicate reservations, no lock of any kind involved.
  - `scheduler.js`'s `autoFeedQueue()` simplified accordingly: no longer wraps the cycle in `acquireLock`/`doBackup`/`releaseLock`.

### Added

- **`pg` dependency** _(package.json)_ — `^8.13.0`, node-postgres client.
- **Dockerfile** (new) — initially based on `ghcr.io/puppeteer/puppeteer:23.9.0`, later rewritten to `node:18-slim` + Chromium installed via `apt-get` with `PUPPETEER_SKIP_CHROMIUM_DOWNLOAD`/`PUPPETEER_EXECUTABLE_PATH` (see "Fixed" below for why). Runs as the image's non-root `pptruser`. Instance (`account1/2/3`) is selected via `command:` in `docker-compose.yml`, not baked into the image.

### Fixed

- **`reserveForToday` partial-insert race condition preserved, not reintroduced** _(auto-scheduler.js)_
  - The original "complement" retry logic (if fewer slots than requested got reserved, top up from the remaining candidates) was ported over using `INSERT ... RETURNING` instead of manual pre/post row counting — same intent, now backed by an atomic operation instead of a read-then-write gap.
- **`Could not find Chrome` at runtime, caused by `npm ci` running as root** _(Dockerfile)_
  - Root cause: `npm ci` ran under `USER root` (to allow `chown`), so Puppeteer's postinstall downloaded Chrome into `/root/.cache/puppeteer` — but the container runs as `pptruser` at runtime, which looks for it in `/home/pptruser/.cache/puppeteer`. Two different locations, so the browser was never found.
  - Fix: switched to `USER pptruser` before `npm ci`, so the download lands in the same cache directory the app looks up at runtime. `COPY --chown=pptruser:pptruser` replaces the separate `chown -R pptruser:pptruser /app` step, which also cut a ~129s recursive chown out of the build.
- **`webVersionCache` nested inside `LocalAuth`, silently ignored by `whatsapp-web.js`** _(client.js)_
  - Root cause: `webVersion` and `webVersionCache` were nested inside the `authStrategy: new LocalAuth({...})` options object instead of at the root of the `Client` options — `whatsapp-web.js` reads these two keys from the top-level `Client` config, not from `LocalAuth`, so they were silently ignored.
  - Fix: moved `webVersionCache` (and `webVersion`) to the root level of the `Client` options object, alongside `authStrategy`.
- **Instance froze at "Syncing..." after reading the QR code, `ready` event never fired** _(client.js)_
  - Root cause: combined with the nesting bug above, the pinned WhatsApp Web version (`2.3000.1014.0`) and its remote cache URL were outdated relative to WhatsApp Web's current DOM/WebSocket structure, so the client authenticated but never completed sync.
  - Fix: updated the remote `webVersionCache` URL to point at a community-maintained stable HTML build (`2.3000.1014589918-alpha.html`), working around the broken selectors.
  - Also added `authenticated` and `auth_failure` event listeners during client startup for better diagnostic visibility in logs before `ready` fires.

---

### Alterado

- **Camada de banco de dados migrada de SQLite para PostgreSQL** _(auto-scheduler.js, scheduler.js, db.js)_
  - Contexto: o `imoveis-database` subjacente foi migrado de um arquivo SQLite local para um servidor PostgreSQL acessado ao vivo pelo CLI, pelo site, e pelas instâncias concorrentes deste robô (`account1/2/3`).
  - `src/db.js` (novo): `pg.Pool` compartilhado, lendo `DATABASE_URL` do ambiente.
  - `auto-scheduler.js` reescrito: acesso direto ao arquivo via `node:sqlite` substituído por queries parametrizadas com `pg`. Acesso às linhas ajustado para os identificadores não-quotados que o Postgres normaliza para minúsculo (`row.ImovelID` → `row.imovelid`).

### Removido

- **Lock distribuído por arquivo e sync do `.db` com o Drive** _(auto-scheduler.js, scheduler.js)_
  - Motivo de existir: o SQLite não lida bem com escrita concorrente entre múltiplos processos, então as 3 instâncias do robô coordenavam via `acquireLock()`/`releaseLock()` (um arquivo de lock no Google Drive) somado a `doBackup("download"/"upload")`, copiando o `.db` inteiro antes/depois de cada ciclo de reserva — caro, e sujeito a deixar um lock travado se uma instância morresse no meio (daí o `LOCK_TIMEOUT_MS` de segurança que existia).
  - Com Postgres, todo esse mecanismo se torna desnecessário: `fetchAndReserveAnnouncements` agora reserva os imóveis dentro de uma única transação usando `INSERT ... ON CONFLICT (ImovelID, Reserved_At) DO NOTHING RETURNING ImovelID` — atômico no nível do banco. Duas instâncias disputando o mesmo imóvel simplesmente não conseguem ter sucesso as duas; sem lock de arquivo, sem ida-e-volta pro Drive.
  - Validado com um teste de concorrência: 3 instâncias simuladas chamando `fetchAndReserveAnnouncements` ao mesmo tempo contra um Postgres real — zero reservas duplicadas, nenhum tipo de lock envolvido.
  - `autoFeedQueue()` do `scheduler.js` simplificado: não envolve mais o ciclo em `acquireLock`/`doBackup`/`releaseLock`.

### Adicionado

- **Dependência `pg`** _(package.json)_ — `^8.13.0`, cliente node-postgres.
- **Dockerfile** (novo) — inicialmente baseado em `ghcr.io/puppeteer/puppeteer:23.9.0`, depois reescrito para `node:18-slim` + Chromium instalado via `apt-get` com `PUPPETEER_SKIP_CHROMIUM_DOWNLOAD`/`PUPPETEER_EXECUTABLE_PATH` (ver "Corrigido" abaixo pelo motivo). Roda como o usuário não-root `pptruser` da própria imagem. A instância (`account1/2/3`) é escolhida via `command:` no `docker-compose.yml`, não fica fixa na imagem.

### Corrigido

- **Lógica de "complemento" em `reserveForToday` preservada, não reintroduzida com bug** _(auto-scheduler.js)_
  - A lógica original de retry (se menos vagas do que o pedido foram reservadas, completa com os candidatos restantes) foi portada usando `INSERT ... RETURNING` em vez de contagem manual antes/depois — mesma intenção, agora apoiada numa operação atômica em vez de uma janela entre leitura e escrita.
- **`Could not find Chrome` em runtime, causado pelo `npm ci` rodando como root** _(Dockerfile)_
  - Causa raiz: `npm ci` rodava sob `USER root` (para permitir o `chown` seguinte), então o postinstall do Puppeteer baixava o Chrome para `/root/.cache/puppeteer` — mas o container roda como `pptruser` em runtime, que procura em `/home/pptruser/.cache/puppeteer`. Dois lugares diferentes, então o navegador nunca era encontrado.
  - Correção: trocado para `USER pptruser` antes do `npm ci`, para que o download caia no mesmo diretório de cache que a aplicação consulta em runtime. `COPY --chown=pptruser:pptruser` substitui o `chown -R pptruser:pptruser /app` que existia separado, o que também cortou ~129s de chown recursivo do tempo de build.
- **`webVersionCache` aninhado dentro do `LocalAuth`, ignorado silenciosamente pelo `whatsapp-web.js`** _(client.js)_
  - Causa raiz: `webVersion` e `webVersionCache` estavam aninhados dentro do objeto de opções do `authStrategy: new LocalAuth({...})`, em vez de estarem na raiz das opções do `Client` — o `whatsapp-web.js` lê essas duas chaves do nível raiz da config do `Client`, não do `LocalAuth`, então elas eram silenciosamente ignoradas.
  - Correção: `webVersionCache` (e `webVersion`) movidos para o nível raiz do objeto de opções do `Client`, junto com `authStrategy`.
- **Instância congelava em "Sincronizando..." após ler o QR Code, evento `ready` nunca disparava** _(client.js)_
  - Causa raiz: combinado com o bug de aninhamento acima, a versão fixa do WhatsApp Web (`2.3000.1014.0`) e sua URL de cache remota estavam desatualizadas em relação à estrutura DOM/WebSocket atual do WhatsApp Web, fazendo com que o cliente autenticasse mas nunca completasse a sincronização.
  - Correção: URL do `webVersionCache` remoto atualizada para apontar pra uma build HTML estável mantida pela comunidade (`2.3000.1014589918-alpha.html`), contornando os seletores quebrados.
  - Também adicionados os listeners de eventos `authenticated` e `auth_failure` durante a inicialização do cliente, para melhor rastreabilidade de estado no log antes do `ready` disparar.

---

> **Commit:** `refactor(db): migrate to PostgreSQL, remove file-lock/Drive-sync coordination; feat(docker): add Dockerfile for containerized deployment [v5.0.0]`  
> **Tag:** `v5.0.0`

## [4.0.6] - 2026-07-17

### Fixed

- **WhatsApp Web `_serialized` ID crash cascade** _(package.json, package-lock.json)_
  - Root cause: A July 2026 WhatsApp Web infrastructure update renamed the internal serialized message/contact ID property from `_serialized` to `$1`. Since the library core relies heavily on `_serialized`, this caused a cascading `TypeError` across all message, reaction, media download, and group event pipelines.
  - Fix: Temporarily updated dependencies to track the community pull request fork (`github:lindionez/whatsapp-web.js#feat/fix-_serialized-id-fallback`). This introduces an internal fallback helper (`Base._normalizeId()`) that remaps `$1` values back to `_serialized`, restoring complete downstream compatibility across the event lifecycle until an official npm release is merged.

---

### Corrigido

- **Cascata de crashes por quebra do ID `_serialized` no WhatsApp Web** _(package.json, package-lock.json)_
  - Causa raiz: Uma atualização de infraestrutura do WhatsApp Web em julho de 2026 renomeou a propriedade interna de ID serializado de mensagens e contatos de `_serialized` para `$1`. Como o núcleo da biblioteca depende criticamente do formato `_serialized`, a ausência dele gerava erros de `TypeError` em cascata em todo o pipeline de mensagens, reações, downloads de mídia e eventos de grupo.
  - Correção: Dependências atualizadas temporariamente para apontar para o fork de correção da comunidade (`github:lindionez/whatsapp-web.js#feat/fix-_serialized-id-fallback`). O fork introduz um helper interno (`Base._normalizeId()`) que remapeia propriedades `$1` de volta para `_serialized`, restaurando a compatibilidade completa do ecossistema do bot enquanto o PR oficial aguarda merge.

---

## [4.0.5] - 2026-07-07

### Fixed

- **Puppeteer browser launch failure after unexpected power outage** _(client.js)_
  - Root cause: A sudden power failure corrupted the system's global Chromium binary located at `/usr/bin/chromium` and left stale lock files in the `/tmp` directory. Because the client configuration forced an explicit `executablePath`, the local node_modules browser was bypassed, causing all scheduler instances to fail with `Failed to launch the browser process: Code: null` on reboot.
  - Fix: Cleaned up environment lock files (`/tmp/.com.google.Chrome*`), reinstalled the system's global `chromium` package to repair binary corruption, and added instructions to optionally fall back to Puppeteer's internal managed browser to prevent OS-level disruptions from blocking the boot cycle.

---

### Corrigido

- **Falha na inicialização do navegador Puppeteer após queda de energia** _(client.js)_
  - Causa raiz: Um desligamento abrupto corrompeu o binário global do Chromium do sistema localizado em `/usr/bin/chromium` e deixou arquivos de trava (lock) órfãos no diretório `/tmp`. Como a configuração do cliente forçava um `executablePath` explícito, o navegador local da `node_modules` era ignorado, fazendo com que todas as instâncias do scheduler falhassem com `Failed to launch the browser process: Code: null` no reboot.
  - Correção: Limpeza dos arquivos de lock do ambiente (`/tmp/.com.google.Chrome*`), reinstalação do pacote global `chromium` do sistema para reparar a corrupção do binário, e documentação técnica para opcionalmente utilizar o navegador interno gerenciado do Puppeteer, evitando que instabilidades do sistema operacional bloqueiem o ciclo de boot.

---

> **Commit:** `fix(client): repair chromium binary corruption and remove system locks post power outage [v4.0.5]`  
> **Tag:** `v4.0.5`

## [4.0.4] - 2026-05-22

### Added

- **`!clearReservations` command — clear today's `Dispatched_Today` entries** _(auto-scheduler.js, commands.js)_
  - New command that clears all `Dispatched_Today` reservations for the current day, making those properties available for reservation again on the next `autoFeedQueue` run. Does not affect the current queue or trigger a reload.
  - `clearTodayReservations()` created in `auto-scheduler.js`: deletes rows scoped to `Reserved_At = today`, wrapped in `doBackup("download")` → deletion → `doBackup("upload")` to ensure the Drive reflects the cleanup before the next `autoFeedQueue` runs. `handleResetReservedToday` added to `commands.js` and wired to the `!clearReservations` message handler in `client.js`. `clearTodayReservations` exported from `auto-scheduler.js`.

### Fixed

- **Watchdog never fired overdue slots after restart** _(scheduler.js)_
  - Root cause: `checkMissedDispatches` guarded `state.scheduleDate !== todaySP`, which evaluated to `true` and caused an early return whenever the bot restarted mid-day and the persisted `scheduleDate` did not match the current date in memory — even though the schedule itself was valid and all slots were overdue.
  - Fix: the `scheduleDate !== todaySP` condition removed. The guard now only checks for `!state.scheduleDate`, preserving the intent of skipping execution when no schedule has been initialized without blocking legitimate mid-day restarts.

---

### Adicionado

- **Comando `!clearReservations` — limpa as entradas de `Dispatched_Today` do dia** _(auto-scheduler.js, commands.js)_
  - Novo comando que limpa todas as reservas de `Dispatched_Today` do dia corrente, tornando esses imóveis disponíveis para reserva na próxima execução do `autoFeedQueue`. Não afeta a fila atual nem dispara um recarregamento.
  - Criada função `clearTodayReservations()` em `auto-scheduler.js`: deleta registros com `Reserved_At = today`, envolvida por `doBackup("download")` → deleção → `doBackup("upload")` para garantir que o Drive reflita a limpeza antes do próximo `autoFeedQueue`. `handleResetReservedToday` adicionado ao `commands.js` e conectado ao handler de mensagens `!clearReservations` no `client.js`. `clearTodayReservations` exportado de `auto-scheduler.js`.

### Corrigido

- **Watchdog nunca disparava slots atrasados após restart** _(scheduler.js)_
  - Causa raiz: `checkMissedDispatches` verificava `state.scheduleDate !== todaySP`, o que resultava em retorno antecipado sempre que o bot reiniciava durante o dia e o `scheduleDate` persistido não coincidia com a data atual em memória — mesmo que o schedule fosse válido e todos os slots estivessem atrasados.
  - Correção: condição `scheduleDate !== todaySP` removida. O guard agora verifica apenas `!state.scheduleDate`, preservando a intenção de pular a execução quando nenhum schedule foi inicializado, sem bloquear restarts legítimos no meio do dia.

---

> **Commit:** `feat(commands,auto-scheduler): add !clearReservations command; fix(scheduler): remove scheduleDate guard blocking watchdog on restart [v4.0.4]`  
> **Tag:** `v4.0.4`

---

## [4.0.3] - 2026-05-12

### Fixed

- **Duplicate queue loaded by two instances after the 14th dispatch** _(auto-scheduler.js, scheduler.js)_
  - Root cause: `autoFeedQueue()` started with `doBackup("download")`, which overwrote the local database with the Drive's state before any reservation was written. When two instances triggered `dailyReset()` near-simultaneously, both downloaded the same Drive state (no reservations yet), ran `fetchAndReserveAnnouncements()` independently against their own local copies, and each reserved the same 14 properties. The second instance's `doBackup("upload")` then overwrote the first instance's reservations, leaving `Dispatched_Today` in an inconsistent state. The `INSERT OR IGNORE` guard on `Dispatched_Today` was never reached because both instances wrote to separate local databases before either uploaded.
  - Fix: introduced a **distributed file lock** (`acquireLock` / `releaseLock`) in `auto-scheduler.js`. The lock file is created on the Drive path using `open(LOCK_PATH, "wx")` — an atomic exclusive-create syscall that the kernel guarantees cannot be won by two processes simultaneously. The second instance receives `EEXIST`, logs `Lock not acquired`, and returns `0` without loading any queue. The lock is always released in a `finally` block. Stale locks older than 60 seconds are forcibly removed.
  - `acquireLock` and `releaseLock` exported from `auto-scheduler.js`; `autoFeedQueue` in `scheduler.js` wraps the entire feed cycle inside the lock.

- **`markAsSentInCycle` called at reservation time instead of after confirmed dispatch** _(auto-scheduler.js, dispatcher.js)_
  - Root cause: `markAsSentInCycle` was called inside `fetchAndReserveAnnouncements()`, immediately after `reserveForToday()`. If the process crashed or restarted between queue population and the actual WhatsApp send, the property was permanently consumed from `Dispatch_Cycle` without ever being sent — silently shortening the cycle over time.
  - Fix: `markAsSentInCycle` removed from `fetchAndReserveAnnouncements()`. It is now called in `dispatcher.js` inside `executeDispatch()`, only after at least one group receives the message (`dispatched === true`). Properties that fail entirely (`"error"` status) are not marked in the cycle and will be candidates again in the next cycle reset. `markAsSentInCycle` now manages its own database connection and Drive sync (download → write → upload) so it can be called independently from `dispatcher.js`.

---

### Corrigido

- **Fila duplicada carregada por duas instâncias após o 14º disparo** _(auto-scheduler.js, scheduler.js)_
  - Causa raiz: `autoFeedQueue()` iniciava com `doBackup("download")`, sobrescrevendo o banco local com o estado do Drive antes de qualquer reserva ser gravada. Quando duas instâncias disparavam `dailyReset()` quase simultaneamente, ambas baixavam o mesmo estado do Drive (sem reservas), executavam `fetchAndReserveAnnouncements()` de forma independente em seus bancos locais separados e reservavam os mesmos 14 imóveis. O `doBackup("upload")` da segunda instância sobrescrevia as reservas da primeira, deixando o `Dispatched_Today` em estado inconsistente. O guard `INSERT OR IGNORE` do `Dispatched_Today` nunca era atingido pois ambas gravavam em bancos locais distintos antes de qualquer upload.
  - Correção: introduzido **lock distribuído por arquivo** (`acquireLock` / `releaseLock`) em `auto-scheduler.js`. O arquivo de lock é criado no caminho do Drive via `open(LOCK_PATH, "wx")` — chamada de sistema de criação exclusiva atômica que o kernel garante não poder ser vencida por dois processos simultaneamente. A segunda instância recebe `EEXIST`, loga `Lock not acquired` e retorna `0` sem carregar fila alguma. O lock é sempre liberado no bloco `finally`. Locks órfãos com mais de 60 segundos são removidos forçadamente.
  - `acquireLock` e `releaseLock` exportados de `auto-scheduler.js`; `autoFeedQueue` em `scheduler.js` envolve todo o ciclo de alimentação dentro do lock.

- **`markAsSentInCycle` chamado no momento da reserva em vez de após envio confirmado** _(auto-scheduler.js, dispatcher.js)_
  - Causa raiz: `markAsSentInCycle` era chamado dentro de `fetchAndReserveAnnouncements()`, imediatamente após `reserveForToday()`. Se o processo travasse ou reiniciasse entre a população da fila e o envio real pelo WhatsApp, o imóvel era consumido permanentemente do `Dispatch_Cycle` sem ter sido enviado — encurtando o ciclo silenciosamente ao longo do tempo.
  - Correção: `markAsSentInCycle` removido de `fetchAndReserveAnnouncements()`. Agora é chamado em `dispatcher.js` dentro de `executeDispatch()`, apenas após ao menos um grupo receber a mensagem (`dispatched === true`). Imóveis que falham completamente (status `"error"`) não são marcados no ciclo e voltam a ser candidatos no próximo reset de ciclo. `markAsSentInCycle` agora gerencia sua própria conexão com o banco e sincronização com o Drive (download → escrita → upload) para poder ser chamado de forma independente pelo `dispatcher.js`.

---

> **Commit:** `fix(auto-scheduler,scheduler,dispatcher): distributed file lock for autoFeedQueue, markAsSentInCycle moved to post-dispatch [v4.0.3]`  
> **Tag:** `v4.0.3`

---

## [4.0.2] - 2026-05-11

### Fixed

### Fixed

- **`autoFeedQueue` was altering the database but not backing it up to the drive. When making changes to the .db remotely, all control over the firing order was lost.** _(auto-scheduler.js)_

- Without backing up, all control over the firing order was lost.

- **The function `doBackup(direction)` aligns with the database backup flow so that remote work is possible.** _(client.js)_

- `doBackup("download")` downloads the changes made remotely.

- `doBackup("upload")` saves the changes made locally to the remote drive.

---

### Corrigido

- **`autoFeedQueue` alterava a database mas não fazia o backup para o drive. Ao fazer alterações na .db remotamente, todo o controle de disparos era perdido** _(auto-scheduler.js)_
  - sem fazer backupt, todo o controle sobre a ordem de disparos era perdido

- **Função `doBackup(direction)` se alinha ao fluxo de backup da database para que o trabalho remoto seja possível** _(client.js)_
  - `doBackup("donwload")` baixa as alterações feitas remotamente.
  - `doBackup("upload")` salva as alterações feitas localmente no drive remoto.

---

> **Commit:** `fix(auto-scheduler, scheduler): database backup system added [v4.0.2]`
> **Tag:** `v4.0.2`

---

## [4.0.1] - 2026-05-07

### Fixed

- **`startBot` declared twice in `client.js`** _(client.js)_
  - The function body was duplicated verbatim. Only the first declaration is reachable; the second was dead code and a maintenance hazard.
  - Fix: duplicate removed.

- **`setTimeout(startBot(), 30000)` immediately invokes `startBot` instead of scheduling it** _(client.js)_
  - `startBot()` (with parentheses) executes the function and passes its return value (`undefined`) to `setTimeout`, so the retry fires at once rather than after 30 seconds — and a second call site in `auth_failure` had the same bug.
  - Fix: both changed to `setTimeout(startBot, 30000)` (function reference).

- **`recoverSendingSlots()` called after the empty-queue auto-feed guard** _(client.js)_
  - On boot, slots stuck in `"sending"` were converted to `"waiting"` only after the `todayQueue.length === 0` check, meaning a queue with all entries in `"sending"` would incorrectly trigger an auto-feed from the database before recovery ran.
  - Fix: `recoverSendingSlots()` is now called before the auto-feed guard so the queue length reflects the true post-recovery state.

- **`err` used in `catch {}` block with no parameter in post-cycle reset** _(dispatcher.js)_
  - After the 14th dispatch, `dailyReset(false)` was wrapped in a `try` and a separate `catch {}` used `err.message` in a `log()` call — but `err` was never declared in that scope, causing a `ReferenceError` at runtime.
  - Fix: the reset and the notification are each wrapped in their own `try/catch` blocks with properly named parameters (`resetErr`, `msgErr`).

---

### Corrigido

- **`startBot` declarada duas vezes em `client.js`** _(client.js)_
  - O corpo da função foi duplicado literalmente. Apenas a primeira declaração é acessível; a segunda era código morto e um risco de manutenção.
  - Correção: duplicata removida.

- **`setTimeout(startBot(), 30000)` invoca `startBot` imediatamente em vez de agendar** _(client.js)_
  - `startBot()` (com parênteses) executa a função e passa seu valor de retorno (`undefined`) ao `setTimeout`, fazendo o retry disparar imediatamente — e um segundo ponto de chamada em `auth_failure` tinha o mesmo bug.
  - Correção: ambos alterados para `setTimeout(startBot, 30000)` (referência à função).

- **`recoverSendingSlots()` chamado após o guard de fila vazia para auto-feed** _(client.js)_
  - No boot, slots presos em `"sending"` eram convertidos para `"waiting"` somente após o check `todayQueue.length === 0`, fazendo uma fila com todas as entradas em `"sending"` disparar incorretamente um auto-feed do banco antes da recuperação ocorrer.
  - Correção: `recoverSendingSlots()` agora é chamado antes do guard de auto-feed, para que o tamanho da fila reflita o estado real pós-recuperação.

- **`err` usado em bloco `catch {}` sem parâmetro no reset pós-ciclo** _(dispatcher.js)_
  - Após o 14º disparo, `dailyReset(false)` era encapsulado em um `try` e um `catch {}` separado usava `err.message` numa chamada de `log()` — mas `err` nunca era declarado naquele escopo, causando `ReferenceError` em runtime.
  - Correção: o reset e a notificação são encapsulados em blocos `try/catch` próprios com parâmetros devidamente nomeados (`resetErr`, `msgErr`).

---

> **Commit:** `fix(client,dispatcher): remove duplicate startBot, fix setTimeout reference, fix recoverSendingSlots order, fix undefined err in post-reset catch [v4.0.1]`  
> **Tag:** `v4.0.1`

---

## [4.0.0] - 2026-05-05

### Added

- **`auto-scheduler.js` — new module for SQLite-driven queue auto-feed**
  - `fetchAndReserveAnnouncements(limit)`: selects up to 14 available properties (`ImovelStatus = 'Disponível'`) from the external `imoveis.db` database, respecting two independent rules:
    1. **Per-instance cycle** (`Dispatch_Cycle`): each instance cycles through all available properties before repeating any; cycle resets automatically when exhausted via `DELETE + re-query`
    2. **Cross-instance daily deduplication** (`Dispatched_Today`): atomic reservation via `INSERT OR IGNORE` on PRIMARY KEY `(ImovelID, Reserved_At)` — no two instances send the same property on the same day
  - `getAvailableForCycle(db, instance)`: queries properties not yet in `Dispatch_Cycle` for this instance; auto-resets cycle when all are exhausted
  - `reserveForToday(db, ids, instance)`: atomic `INSERT OR IGNORE` into `Dispatched_Today`; returns only IDs where `changes > 0`
  - `markAsSentInCycle(db, ids, instance)`: records sent IDs in `Dispatch_Cycle`
  - `pruneOldReservations()`: cleans `Dispatched_Today` entries older than today; `Dispatch_Cycle` is never pruned externally
  - Applies per-instance formatting: `mergeFormat` (account3), `mergeFormat2` (account1), raw (account2)
  - Builds queue entries with full neighborhood/class/targetGroups resolution
- **`helpers.js` — anti-ban utility module**
  - `sleep(ms)`: Promise-based delay
  - `shuffle(array)`: Fisher-Yates in-place shuffle (non-mutating via spread)
  - `microVary(text)`: inserts a random invisible Unicode character (`\u200B`, `\u200C`, `\u200D`, `\uFEFF`) at a random position — makes each message fingerprint unique to reduce WhatsApp pattern detection
  - `INVISIBLE_CHARS`: exported constant array for reference/testing
- **`autoFeedQueue()` in `scheduler.js`**: orchestrates `pruneOldReservations` + `fetchAndReserveAnnouncements(14)`; reindexes entries; sets `state.todayQueue`, resets `dispatchesDone`, calls `saveQueue()`; returns loaded count; exported for `client.js` boot
- **Boot auto-feed in `client.js`**: if `todayQueue` is empty after loading from disk on the `ready` event, `autoFeedQueue()` is called automatically before `scheduleDispatches()`
- **Post-cycle auto-reset in `dispatcher.js`**: when `dispatchesDone === 14`, `dailyReset(false)` is called automatically — queue reloads from SQLite without requiring manual `!reset`; confirmation message sent to bot's own number with loaded count

### Changed

- **`dailyReset()` now returns loaded count** _(scheduler.js)_
  - Return value used by `handleReset`, `initResetScheduler` cron, and `dispatcher.js` post-cycle handler to compose confirmation messages
- **`checkMissedDispatches` upper bound added** _(scheduler.js)_
  - Watchdog now exits early if `current >= "22:00"` — prevents firing overdue slots outside the dispatch window
- **`handleReset` rewritten** _(commands.js)_
  - Delegates entirely to `dailyReset(reschedule)` which now includes auto-feed internally
  - Reply message reports loaded count from return value
  - Duplicate `require('./scheduler')` inside function body removed
- **`resolveGroups` deduplicates via `Set`** _(neighborhood.js)_
  - `[...new Set([...GENERAL_GROUPS, ...eligible])]` prevents duplicate group IDs when a specific group appears in both general and specific lists
- **`dispatcher.js` uses `shuffle` and `microVary` from `helpers.js`**
  - Group send order randomized per dispatch via `shuffle(message.targetGroups || GENERAL_GROUPS)`
  - Each message body varied with `microVary()` before sending

### Fixed

- **`initResetScheduler` cron had `loaded` undefined** _(scheduler.js)_
  - `dailyReset()` now returns the loaded count; captured as `const loaded = await dailyReset()` inside the cron callback
- **Stale patch comments removed from `commands.js`**
  - Block comment with leftover patch instructions removed from source

---

### Adicionado

- **`auto-scheduler.js` — novo módulo para auto-alimentação da fila via SQLite**
  - `fetchAndReserveAnnouncements(limit)`: seleciona até 14 imóveis disponíveis (`ImovelStatus = 'Disponível'`) do banco externo `imoveis.db`, respeitando duas regras independentes:
    1. **Ciclo por instância** (`Dispatch_Cycle`): cada instância percorre todos os imóveis antes de repetir; ciclo reseta automaticamente via `DELETE + re-query` quando esgotado
    2. **Deduplicação diária entre instâncias** (`Dispatched_Today`): reserva atômica via `INSERT OR IGNORE` na PRIMARY KEY `(ImovelID, Reserved_At)` — nenhuma instância envia o mesmo imóvel no mesmo dia
  - `getAvailableForCycle(db, instance)`: consulta imóveis ainda não enviados neste ciclo; reseta ciclo automaticamente ao esgotar
  - `reserveForToday(db, ids, instance)`: `INSERT OR IGNORE` atômico em `Dispatched_Today`; retorna apenas IDs com `changes > 0`
  - `markAsSentInCycle(db, ids, instance)`: registra IDs enviados no `Dispatch_Cycle`
  - `pruneOldReservations()`: remove entradas antigas do `Dispatched_Today`; `Dispatch_Cycle` nunca é limpo externamente
  - Aplica formatação por instância: `mergeFormat` (account3), `mergeFormat2` (account1), raw (account2)
  - Constrói entradas da fila com resolução completa de bairro/classe/grupos
- **`helpers.js` — módulo utilitário anti-ban**
  - `sleep(ms)`: delay baseado em Promise
  - `shuffle(array)`: Fisher-Yates sem mutação do original via spread
  - `microVary(text)`: insere caractere Unicode invisível aleatório (`\u200B`, `\u200C`, `\u200D`, `\uFEFF`) em posição aleatória — torna o fingerprint de cada mensagem único para reduzir detecção de padrões pelo WhatsApp
  - `INVISIBLE_CHARS`: array constante exportado para referência/testes
- **`autoFeedQueue()` em `scheduler.js`**: orquestra `pruneOldReservations` + `fetchAndReserveAnnouncements(14)`; reindexar entradas; define `state.todayQueue`, zera `dispatchesDone`, chama `saveQueue()`; retorna o número de anúncios carregados; exportado para uso no boot do `client.js`
- **Auto-feed no boot em `client.js`**: se `todayQueue` estiver vazia após carregar do disco no evento `ready`, `autoFeedQueue()` é chamado automaticamente antes de `scheduleDispatches()`
- **Auto-reset pós-ciclo em `dispatcher.js`**: quando `dispatchesDone === 14`, `dailyReset(false)` é chamado automaticamente — fila recarrega do SQLite sem necessidade de `!reset` manual; mensagem de confirmação enviada para o próprio número do bot com o total carregado

### Alterado

- **`dailyReset()` agora retorna o número de anúncios carregados** _(scheduler.js)_
  - Valor de retorno usado por `handleReset`, pelo cron do `initResetScheduler` e pelo handler pós-ciclo do `dispatcher.js` para compor mensagens de confirmação
- **Upper bound adicionado ao `checkMissedDispatches`** _(scheduler.js)_
  - Watchdog agora sai cedo se `current >= "22:00"` — evita disparo de slots atrasados fora da janela de despacho
- **`handleReset` reescrito** _(commands.js)_
  - Delega inteiramente ao `dailyReset(reschedule)`, que agora inclui auto-feed internamente
  - Mensagem de reply reporta o total carregado via valor de retorno
  - `require('./scheduler')` duplicado dentro do corpo da função removido
- **`resolveGroups` deduplica via `Set`** _(neighborhood.js)_
  - `[...new Set([...GENERAL_GROUPS, ...eligible])]` previne IDs de grupos duplicados quando um grupo aparece nas listas geral e específica simultaneamente
- **`dispatcher.js` usa `shuffle` e `microVary` de `helpers.js`**
  - Ordem de envio por grupo randomizada a cada disparo via `shuffle(message.targetGroups || GENERAL_GROUPS)`
  - Corpo de cada mensagem variado com `microVary()` antes de enviar

### Corrigido

- **`loaded` indefinido no cron do `initResetScheduler`** _(scheduler.js)_
  - `dailyReset()` agora retorna o total carregado; capturado como `const loaded = await dailyReset()` dentro do callback do cron
- **Comentários de patch obsoletos removidos do `commands.js`**
  - Bloco de comentário com instruções de patch remanescentes removido do código-fonte

---

> **Commit:** `feat(auto-scheduler): SQLite-driven queue auto-feed with per-instance cycle and cross-instance dedup [v4.0.0]`  
> **Tag:** `v4.0.0`

---

## [3.6.3] - 2026-05-07

### Fixed

- **`scheduleDate` set one day ahead on any reset trigger** _(scheduler.js)_
  - Root cause: `dailyReset()` used `new Date(Date.now() + 24h)` to compute `scheduleDate`, resulting in tomorrow's date being stored regardless of when the reset was called.
  - Since all three reset paths (midnight cron, `!reset` command, post-14th-dispatch) go through the same `dailyReset()`, all were affected.
  - Consequence: `checkMissedDispatches` guards `state.scheduleDate !== todaySP` and returned immediately on every tick — the watchdog was silently disabled after any reset.
  - Fix: replaced `tomorrow` with `new Date()`. At midnight the date is already the new day; for manual and post-dispatch resets the current date is always correct.

- **Watchdog incorrectly flags new queue as overdue after late-day reset** _(scheduler.js)_
  - Root cause: when `dailyReset()` is triggered after the 14th dispatch (typically 22h–23h), a new queue is loaded with slots starting at 09:00. The watchdog, still active, detects all 14 slots as overdue and schedules them for immediate/delayed dispatch.
  - Fix: added an upper bound guard — `if (current >= "22:00") return` — alongside the existing `current < "09:00"` guard. The watchdog now operates only within the 09:00–22:00 dispatch window. Any overdue slot will have already been detected and scheduled before 22:00, so no recovery is lost.

---

### Corrigido

- **`scheduleDate` definido com um dia à frente em qualquer trigger de reset** _(scheduler.js)_
  - Causa raiz: `dailyReset()` usava `new Date(Date.now() + 24h)` para calcular `scheduleDate`, resultando na data de amanhã sendo armazenada independente do momento do reset.
  - Como os três caminhos de reset (cron de meia-noite, comando `!reset`, pós-14º disparo) passam pelo mesmo `dailyReset()`, todos eram afetados.
  - Consequência: o guard `state.scheduleDate !== todaySP` do `checkMissedDispatches` retornava imediatamente em cada tick — o watchdog ficava silenciosamente desabilitado após qualquer reset.
  - Correção: substituído `tomorrow` por `new Date()`. À meia-noite a data já é o novo dia; para resets manuais e pós-disparo, a data corrente é sempre correta.

- **Watchdog capturava nova fila como atrasada após reset no fim do dia** _(scheduler.js)_
  - Causa raiz: quando `dailyReset()` é acionado após o 14º disparo (tipicamente entre 22h e 23h), uma nova fila é carregada com slots a partir das 09:00. O watchdog, ainda ativo, detectava todos os 14 slots como atrasados e os agendava para disparo imediato ou com delay.
  - Correção: adicionado guard de limite superior — `if (current >= "22:00") return` — junto ao guard existente `current < "09:00"`. O watchdog agora opera apenas dentro da janela de despacho 09:00–22:00. Qualquer slot atrasado já terá sido detectado e agendado antes das 22:00, sem perda de recuperação.

---

> **Commit:** `fix(scheduler): fix scheduleDate off-by-one in dailyReset, add 22:00 upper bound to watchdog`  
> **Tag:** `v3.6.3`

---

## [3.6.2] - 2026-04-28

### Fixed

- **Dispatch now exits on unrecoverable network errors** _(dispatcher.js)_
  - `net::ERR_NETWORK_CHANGED` and `net::ERR_NAME_NOT_RESOLVED` were previously swallowed as regular failures, letting the loop continue through all remaining groups with guaranteed errors.
  - Fix: both errors now trigger `process.exit(1)` immediately, delegating recovery to PM2.

---

### Corrigido

- **Dispatch agora encerra em erros de rede irrecuperáveis** _(dispatcher.js)_
  - `net::ERR_NETWORK_CHANGED` e `net::ERR_NAME_NOT_RESOLVED` eram tratados como falhas comuns, permitindo que o loop continuasse pelos grupos restantes com erros garantidos.
  - Correção: ambos os erros agora disparam `process.exit(1)` imediatamente, delegando a recuperação ao PM2.

---

> **Commit:** `fix(dispatcher): exit on network errors (ERR_NETWORK_CHANGED, ERR_NAME_NOT_RESOLVED)`  
> **Tag:** `v3.6.2`

---

## [3.6.1] - 2026-04-27

### Fixed

- **Detached frame detection now uses generic match** _(dispatcher.js)_
  - Previous check used a hardcoded Chromium frame ID (`'1F87160AD4DB2804E122156AA154735E`), which is generated dynamically per session and never matched in practice — making the guard dead code.
  - Fix: replaced with a generic `includes("Attempted to use detached Frame")` match, ensuring `process.exit(1)` fires correctly on the first failed group instead of letting the loop continue through all remaining groups.

---

### Corrigido

- **Detecção de frame destacado agora usa match genérico** _(dispatcher.js)_
  - A verificação anterior usava um frame ID hardcoded do Chromium (`'1F87160AD4DB2804E122156AA154735E`), gerado dinamicamente por sessão e que nunca correspondia na prática — tornando o guard código morto.
  - Correção: substituído por `includes("Attempted to use detached Frame")` genérico, garantindo que o `process.exit(1)` dispare corretamente no primeiro grupo com falha, em vez de continuar o loop pelos grupos restantes.

---

> **Commit:** `fix(dispatcher): fix detached frame detection, replace hardcoded frame ID with generic match`  
> **Tag:** `v3.6.1`
