# Verification

Der Abschnitt „0.3.0 – Updates“ steht oben und gilt für den aktuellen Stand. Die älteren, meist englischen Abschnitte darunter folgen chronologisch (ab 16.09.2026) und beschreiben jeweils den Stand ihres Datums.

## 0.3.0 – Updates · 05.10.2026

Automatische Updates über Sparkle 2.10.0 (Archiv-SHA-256 `c2bf58aa8387266ac179357b1415d6f2635f044da8be41042af32425dae6da0c`, per `npm run sparkle` gepinnt) mit eigener SwiftUI-Oberfläche (`SPUUserDriver`), Feed `updates/macos/appcast.xml`, Developer-ID-Signatur mit Hardened Runtime. Die folgenden Ergebnisse stammen aus Prüfläufen auf dem Entwicklungs-Mac. Ein Update-Lauf mit echtem Download und ein Release sind noch nicht erfolgt (siehe „Offen“).

### Nachgewiesen

- `npm test` in `apps/macos`: 25 von 25 Tests bestanden (Stand dieses Abschnitts, einschließlich der vier Tests zur Kontextlänge lokaler Modelle). Darunter sechs zum Updater: Changelog-Abschnitte und Build-Nummern, Appcast-Einträge mit Version, Hinweisen und Signatur, neue Versionen zuerst und Ablehnen von Duplikaten, Lesen der `sign_update`-Ausgabe, Datumstrenner (Geviertstrich und Bindestrich) sowie die nativen Update-Regeln (Versionsvergleich, Release-Notes-Filter, ersetzbarer Installationsort; Swift-Prüfungen in `test/update-logic-checks.swift`). Die Tests prüfen die Logik und die Skripte, nicht Sparkle selbst.
- Build mit Sparkle: `python3 native/build.py` ohne Warnungen; `Sparkle.framework` in `Contents/Frameworks`, Bindung über `@rpath`. Info.plist enthält `SUFeedURL`, `SUPublicEDKey` (`native/sparkle-public-key.txt`), `CFBundleShortVersionString 0.3.0` und `CFBundleVersion 300`; der ad-hoc-Entwicklungs-Build zusätzlich `PIDeskDevBuild`.
- Dialog gegen einen lokalen Testfeed (`http://127.0.0.1:8899/appcast.xml`, Dev-Build mit isoliertem `PI_DESK_DATA`): Der Feed wurde rund 11 s nach dem Start abgerufen (passt zur Prüfung 10 s nach dem Start). Der Screenshot zeigte „Pi Desk 0.3.1 ist verfügbar“, „Du hast 0.3.0.“, den Changelog im Quiet-Studio-Dark-Design sowie die Knöpfe „Diese Version überspringen“, „Später“ und „Jetzt aktualisieren“. Das App-Menü enthält „Nach Updates suchen …“ direkt nach „Über Pi Desk“ (lesend per Skript geprüft).
- Markdown-Listenpunkte: Im Screenshot standen sie über der Textzeile. Behoben im gemeinsamen Renderer (`native/Markdown.swift`, erste Grundlinie); das wirkt auch auf Listen im Chat. Nach dem Fix nur per Offscreen-Rendering geprüft (Punkte und Nummern links neben dem Text auf einer Grundlinie), nicht erneut im sichtbaren Dialog, weil der Bildschirm gesperrt war.
- Developer-ID-Build (`PI_DESK_SIGN_ID` gesetzt): Signatur der App, von `Autoupdate`, `Updater.app`, `Installer.xpc`, `Downloader.xpc`, `Sparkle.framework` und `node` mit Hardened Runtime (`flags=0x10000(runtime)`), Zeitstempel und Developer-ID-Autorität. `node` trägt die Entitlements `allow-jit` und `allow-unsigned-executable-memory`; `omp` behält die Signatur von Can Boluk. `codesign --verify --deep --strict` bestanden, `PIDeskDevBuild` fehlt wie vorgesehen. `spctl` meldet erwartungsgemäß `rejected, source=Unnotarized Developer ID`, da noch nicht notarisiert.
- Laufzeit unter Hardened Runtime: `node` führt dynamischen Code aus (JIT, Ergebnis 42), `omp --version` meldet `omp/18.4.10`, die App startete ihren Host, eine OMP-Sitzung wurde über die lokale API geladen (`omp --mode rpc-ui` als Kindprozess). Im Unified Log und bei Absturzberichten keine Codesignatur- oder JIT-Fehler. Mit isoliertem Datenordner.
- Release-Skript (`scripts/release.mjs`): geprüft wurden nur Syntax (`node --check`) und der Aufruf ohne Argument (Verwendung, Exit 1) sowie die Hilfsfunktionen über die Tests. `draft` und `publish` wurden nie ausgeführt. Vorabprüfungen im Code: Version noch nicht im Feed, Release-Tag noch nicht vorhanden, Branch `main`, sauberer Arbeitsbaum, `HEAD == origin/main`, kein gesetztes `PI_DESK_TEST_FEED_BUILD`, kein `PIDeskDevBuild` im Build, Sparkle-Schlüssel im Schlüsselbund (`generate_keys -p`) gleich `native/sparkle-public-key.txt`; `publish` prüft Entwurf und DMG-Größe gegen den Feed und meldet einen gescheiterten Feed-Push nach dem Veröffentlichen mit Exit 1. Das DMG erhält den Ordner `Lizenzen`. `native/build.py` akzeptiert nur einen base64-kodierten Ed25519-Schlüssel (43 Zeichen plus `=`); der eingecheckte Schlüssel besteht die Prüfung (ad-hoc-Build am 05.10.2026). Schlüsselvergleich und DMG-Inhalt wurden mangels `draft`-Lauf nicht ausgeführt.

### Offen

- Update-Lauf 0.3.0 → 0.3.1 mit echtem DMG: Download, EdDSA-Prüfung, Neustart in die neue Version, Busy-Regel (nur laden und beim Beenden installieren, solange gearbeitet wird), Abweisen eines manipulierten DMG und Hinweis bei App im Disk-Image. Dieser Lauf hat nicht stattgefunden.
- Interaktive Klickpfade des Dialogs und der Einstellungen: „Später“, „Diese Version überspringen“, Menüpunkt „Nach Updates suchen …“, Einstellungen → Updates (Version, letzte Prüfung, Schalter), „… ist aktuell“, Fehlerdialog mit „Erneut versuchen“ und der Ortshinweis. Der Dialog-Screenshot entstand vor den Korrekturen nach dem Code-Review und ist bei entsperrtem Bildschirm zu wiederholen.
- Doppelte Beenden-Rückfrage: Ob nach „Jetzt neu starten“ bei laufender Arbeit genau eine Rückfrage erscheint, ist ungeprüft. Es ist unbekannt, ob Sparkle vor dem Beenden noch einmal die Installation abbricht und damit die Rückfrage doppelt erscheint. Vorgesehen ist laut Code, dass das Beenden den Arbeitszustand immer neu prüft und bei laufender Arbeit fragt; das ist nicht getestet.
- Notarisierung und Stapling von App und DMG sowie die `spctl`-Annahme (`source=Notarized Developer ID`) nach der Notarisierung: noch nicht erfolgt. Bis dahin steht hier nur das Ergebnis „Unnotarized Developer ID“.
- Lokale GGUF-Engine (llama.cpp) unter Hardened Runtime: nicht gestartet, ob sie ohne weitere Entitlements läuft, ist ungeprüft.
- Entwurfs-Release `macos-v0.3.0`, Download des Entwurfs und Start ohne Gatekeeper-Warnung: nicht erfolgt. Auch der erste echte Lauf von `release:draft` und `release:publish`, die Rückfrage vor dem Veröffentlichen und das Verhalten von `gh` (unter anderem `--prerelease` bleibt nach `publish` gesetzt) stehen aus.
- Hintergrund-Angebot: Ein automatisch gefundenes Update soll den Fokus nicht an sich ziehen (andere App vorn lassen); nicht geprüft.
- „Beim Beenden installieren“ und danach „Nach Updates suchen …“: soll nur den „bereit“-Dialog zeigen und nicht neu starten; nicht geprüft.
- Sichtprüfung des Fensters der signierten Developer-ID-App: Der Lauf unter Hardened Runtime wurde nur über Prozesse und die lokale API belegt, das Fenster war nicht sichtbar (Bildschirm gesperrt).
- Update über den echten GitHub-Feed: erst möglich, wenn 0.3.0 veröffentlicht ist und eine spätere Version (0.3.1) im Feed steht. Bis dahin lief der Updater nur gegen lokale Testfeeds.
- Der Dev-Build teilt die Defaults-Domain `studio.pidesk.mac` mit der installierten App; „Diese Version überspringen“ im Dev-Build würde dort `SUSkippedVersion` setzen. Nach Tests die `SU*`-Schlüssel dieser Domain prüfen.

## Verified

- Official macOS arm64 OMP 18.4.10 binary: SHA-256 matches GitHub release digest.
- Node syntax checks for host, transport and browser JS.
- `node --test test/core.test.mjs`: 2 suites passed (RPC v2 chunk reassembly/invalid sequencing/limits; file containment, symlink escapes, binary and oversized context).
- `node test/runtime-smoke.mjs`: real OMP RPC-UI process against deterministic local HTTP/SSE model. A write was blocked before approval, denied without creating a file, then approved in a new session and executed. Session resumed after process restart and preserved user messages. Four local model requests, zero external inference.
- `node test/http-smoke.mjs`: API rejects missing session, missing mutation origin/header and wrong HTTP methods; runtime binary is not served; projects/context/login-provider discovery work; permission mode and renamed task survive host restart.
- Browser: project creation, session startup, composer context selection/removal surface, real directory tree and text file preview. Desktop layout and 390×844 mobile permission menu visually inspected. No browser console errors on confirmation pass.

## Not yet verified with a user account

No external provider login was completed by the agent and no paid/model-subscription inference was sent. OAuth callbacks, provider-specific quotas and model responses require the user's login. The UI displays OMP's actual providers and supports authorization links, input/select/confirm prompts and cancellation.

## Deliberate first-version boundaries

Text source preview, no running web preview. No Developer-ID/notarized distribution (Stand 16.09.2026; ab 0.3.0 siehe oben), subagent UI or terminal emulator. Chat Markdown is rendered natively as attributed text, not HTML. Tool approvals are not an OS sandbox. Git diff represents the complete working tree, including preexisting changes. Shutdown does not resume an interrupted generation automatically.


## Native macOS acceptance · 2026-09-16

- SwiftUI/AppKit frontend compiled for arm64 macOS 14+, bundled Node and OMP. No WebView or Electron.
- `codesign --verify --deep --strict` passed for the .app bundle.
- Native app launched through macOS and loaded its provider list from its own automatically started engine.
- A separate `studio.pidesk.uitest` bundle, built with `PI_DESK_UI_TEST`, used only `/private/tmp/pi-desk-native-e2e`. A typed message reached real OMP via the native API adapter. Streamed user/assistant messages appeared in the correct alignment. The native approval sheet displayed the exact write path/content; before approval the file did not exist. After clicking “Einmal erlauben”, OMP wrote the file and its contents appeared in the native file preview.
- Native ⌘O opened NSOpenPanel, navigated to the isolated test project, and after the Mac was unlocked the folder selection created and selected a new task successfully.
- Quitting the first build removed its captured native/Node/OMP process IDs. The computer-use tool subsequently reopened a new instance while querying state; the original process IDs were gone.
- `test/native-host.mjs` passed: dynamic loopback port, requests without native token rejected, second engine with the same data rejected, stdin EOF exits cleanly and removes the lock.
- Existing HTTP integration tests passed after native-host changes.
- Final cosmetic changes: matching vector pi mark and empty composer hint. Personal provider login remains uncompleted.

## Native header correction

Removed macOS shared toolbar capsules and the persistent sidebar search field. Verified final native screenshot: one sidebar toggle, free project title, right-aligned search/new/inspector icons. Cmd-K opens and focuses the compact search popover. Sidebar hide/show works. Rebuilt bundle and local deep signature verification passed.

## Composer pointer and hover correction · 2026-09-16

- NSTextView cursor rectangles are restricted to its visible writing area; the controls strip uses an AppKit arrow-cursor tracking region that does not intercept clicks.
- Composer buttons have padded hit areas, subtle hover/pressed backgrounds, disabled-state handling and reduced-motion support.
- Native build and deep signature validation passed. Relaunched app: context, approval and model popovers all opened correctly. Typed and cleared a draft without sending it; inspected the composer layout in the native screenshot.
- Direct hover/cursor visual verification remains limited: the computer-use tool has no native pointer-move API and its drag attempt returned noWindowsAvailable. No claim of a completed pointer-transition visual test.
- Pets integration is staged behind PI_DESK_PETS while this user-requested fix takes priority; not enabled in this build.

## Chat archive and trash · 2026-09-16

- Added persisted archivedAt/deletedAt lifecycle state, active-chat filtering, native context-menu actions and searchable archive/trash with restoration. Archived/trashed tasks cannot start a worker until restored. Existing workers must be idle with no pending UI request before moving a task. No project-file or session-file deletion occurs; permanent purge remains unimplemented.
- Core tests: 2 passed. HTTP integration passed: archive and trash survive host restarts, inactive sessions are rejected, restoration retains the same session path, project-file contents remain unchanged, invalid actions rejected. Test data is temporary; no external inference. Initial sandbox attempt could not start the local host; the permitted rerun passed.
- Native acceptance: created a new empty test task, archived via context menu, observed it in archive, restored it to sidebar; moved the same test task to trash via confirmation and observed its restore action in the trash. No model request sent. The empty test task remains recoverable in trash.
- Final native build and deep signature verification passed; final app relaunched. One build review failed due to reviewer capacity; identical reviewed build succeeded on retry.
- Full OMP parity remains open and tracked in FEATURE-PARITY.md.

## Native settings and local models · 2026-09-16

- Added native Settings scene (gear and Cmd-comma), with Models & Providers, Agent, Appearance and Keyboard Shortcuts. No placeholder panels for unimplemented OMP features.
- SettingsStore validates URL/type/key/model IDs, writes private files atomically with a recovery journal, preserves unrelated YAML provider entries/comments and redacts stored keys in API responses. Endpoint changes cannot silently reuse a saved key. Global personal instructions and thinking flags reach task worker startup. Settings mutations reject busy workers and pending approvals, close idle runtimes and reopen the selected persisted session.
- Unit tests: 3 passed, including YAML preservation, key redaction/retention, invalid URLs/command-like keys, persisted state, journal recovery and malformed-YAML rejection.
- settings-smoke.mjs passed with real OMP and a deterministic local model: Ollama/LM Studio/OpenAI-style list probes, unavailable-server error, automatic model discovery without pinned IDs, saved custom provider selection, approval-gated write, streamed answer, personal-instructions propagation, rejection of settings/archive changes while approval is pending, host restart and resumed conversation. No external inference.
- Existing HTTP lifecycle/archive/trash smoke test passed after the backend change.
- Native acceptance: gear and Cmd-comma open Settings; all four sections rendered; connection editor exposes type, endpoint, secure key and model IDs. Actual local Ollama endpoint returned an empty model list through the native test button; no production connection was saved. LM Studio was tested via the local protocol fixture, not against a running LM Studio installation.
- Shortcut acceptance: assigning Cmd-O to search produced a conflict; assigning Cmd-Shift-K succeeded and opened search from the main window. Reset restored the original defaults.
- Final .app compiled, local deep signature verified and relaunched. Test/production credentials were not entered or printed. Full OMP parity remains incomplete (FEATURE-PARITY.md).

## Sidebar refinement · 2026-09-16

- Replaced static List sections with project disclosure buttons and indented chat rows. Added persisted collapse state, subdued selection/hover, compact header spacing, middle-truncated project names with full-path tooltips and accessible expanded/collapsed values. Existing rename/archive/trash actions remain on chat rows.
- Native build and deep local signature validation passed. No backend behavior changed.
- Live acceptance blocked: after reading the prior Settings window, native computer-use calls timed out repeatedly, including reacquiring Pi Desk by its bundle ID. App inventory still reports Pi Desk running. The new build has not been visually verified or confirmed relaunched.


## Skills and MCP · 2026-09-16

- Native Settings sections added: selected local skill folders, source preview, search, activation/removal; MCP stdio/HTTP/SSE editors, header/env preservation, activation/removal, connection test and live session inspection. New entries default disabled. Original skill folders are never removed.
- Five unit tests pass, covering the existing decoder/context/settings plus skill activation/persistence/source errors/original preservation and MCP secret redaction, target-change protection, private permissions and unrelated config preservation.
- `capabilities-smoke.mjs` passes against real bundled OMP and isolated local fixtures: skill command and description loaded into model context; MCP initialize/list; deferred xd:// route visible; approval prompt before MCP call; result reaches model/chat; pending-work config changes rejected; disabling removes skills/tools after reload; state and session survive restart. No external inference or user credentials used.
- `mcp-transports-smoke.mjs` passes for real OMP HTTP and SSE initialize/list with authorization headers. Neither connection test executes a tool. stdio tool execution is covered by the previous integration test.
- Integration found two implementation issues and fixed them: diagnostic workers require an explicit model identity even without inference; OMP exposes deferred MCP tools through live system-prompt xd:// routes rather than dumpTools. Die Erkennung folgt nun der Route selbst statt versionsspezifischem Begleittext und ist durch den Integrationstest abgedeckt.
- New MCP OAuth login, project overrides, skill repository installation/updates and plugins/hooks are not implemented. Full parity remains open.
- Native build/signature passed. Final visual/click acceptance for the revised sidebar and new Settings panels remains blocked: computer-use now explicitly reports that the Mac is locked. No claim of visual acceptance or successful final relaunch.


## Direct local models · 2026-09-17

- Separated provider accounts/existing server connections from a native Local Models library with On This Mac, Discover and Folders tabs. Removed duplicate add-connection call to action. Multiple folders, suggested existing LM-Studio/HF-cache paths, persisted roots, original-preserving removal, cycle/dedup handling and visible scan errors.
- App-managed runtime start/stop: pinned official llama.cpp b11013 and uv 0.12.15 archives; private mlx-lm 0.31.3 environment. Local-only model paths, authenticated app gateway, bounded GGUF context, explicit chat selection, cleanup on stop/host shutdown. Long installs/downloads are async jobs with cancellation and progress. Runtime configuration changes use the existing all-workers-idle guard.
- Six unit tests passed, including local-library scan, symlink cycle/dedup, recognizable Hugging Face snapshot names, original preservation, RAM-fit classification and job exclusion/cancellation. Existing settings/context/RPC/capabilities checks remain passing.
- `local-host-smoke.mjs`: deterministic process fixture behind the actual managed gateway → real OMP → explicit write approval → file/streamed response; unload rejected while approval pending; stop and host restart preserve sessions and remove stale generated provider credentials. This test uses a fixture engine, not an actual LLM.
- `local-engine-smoke.mjs`: actual managed MLX install, user's existing gpt-oss-20b-MXFP4-Q8 loaded unchanged from LM-Studio model folder, unauthorized gateway request rejected, actual local completion returned. No external inference; installation from official registry sources. Short completion includes model-specific analysis markup; full reasoning rendering remains separate parity work.
- `gguf-engine-smoke.mjs`: actual public SmolLM2-135M-Instruct Q4_K_M download (~105 MB), LFS checksum verified, official llama.cpp installed and started, real local chat completion returned. This small fixture proves execution, not suitability for agent work.
- `local-download-smoke.mjs`: live GGUF and MLX catalog metadata, recommendation candidates, file sizes/checksums; local download integrity, invalid checksum cleanup and oversized-transfer rejection.
- Native initial review observed readable library/provider/folder/results/detail screens at 900×602, but format picker value clipped to ellipsis. Final fix hides its visual label, preserving accessibility. Race guard prevents stale MLX details being applied after format change. Physical RAM display uses 128 GB rather than decimal bytes. Final app built and deep signature checked.
- Existing user's LM-Studio model directory connected through native UI; four MLX models visible. No production model was auto-loaded; engine tests used isolated temporary host data. Full OMP parity is still incomplete.
- Final independent native verdict: ship for the scored fixes. Format values readable after restart; redundant tab label removed; 128 GB RAM shown. Stale-format guard and snapshot naming verified by reviewer code/test inspection. App left on Local Models → On This Mac. Reviewer used actual inline native captures because the available CUA API supplies images inline without a documented file-export method.

## Compact work activity and approval scopes · 2026-09-17

- Consecutive historical tool results now render as one collapsed “Arbeit · n Schritte” disclosure. Current-turn tool results stay inside one animated working disclosure with elapsed time; approval waiting changes that row's label. Agent text and user bubbles keep the established alignment.
- Approval parsing was verified against OMP's actual split request shape, where `Allow tool: write` is the title and path/content are the message. The primary action remains one-time approval; the adjacent options popover exposes chat-wide and global scopes and states the exact tool key.
- Native isolated acceptance used `PI_DESK_UI_TEST`, the deterministic local model fixture and `/private/tmp/pi-desk-native-e2e`. Choosing “Für diesen Chat immer erlauben” created the fixture file, completed the streamed response, collapsed the completed write into one work row and persisted only `write` under `approvalRules.chat.v1.native-task`.
- Remembered approvals also answer requests from background tasks. A rule is stored only after the approval response succeeds. Provider safety prompts and generic confirmations cannot produce a remembered key. Settings exposes the total and clears chat/global rules.
- `node --test test/*.test.mjs`: 6/6 passed. Final arm64 app build and local signature step passed. No external model request or production file mutation was used for this acceptance.

## Modellgedanken und verständliche Agentenaktivität · 2026-10-02

- Die Ursache der leeren Arbeitsansicht war eine unvollständige native Dekodierung: OMP lieferte `thinking`- und `toolCall`-Blöcke bereits in den Assistant-Nachrichten, Pi Desk las dort aber ausschließlich `text`. Die Modellgedanken werden nun erhalten und als „Gedanken des Modells“ aufklappbar dargestellt.
- Der laufende „Agent arbeitet“-Bereich startet geöffnet. Er zeigt aktuelle Gedanken sowie verständliche Werkzeugnamen und – wenn OMP ihn mitsendet – den Zweck des Schritts. Historische Arbeitsblöcke zeigen dieselben Namen, Zweck, Status und Ausgabe.
- Die zuvor nur per Hover-Hilfe erklärten Symbole unter Agentenantworten sind sichtbar mit „Kopieren“ und „Neuer Chat“ beschriftet; eigene Nachrichten zeigen „Kopieren“ und „Bearbeiten“.
- Swift-Typecheck für alle nativen Quellen, 13/13 macOS-Node-Tests, Impeccable-Detektor, nativer arm64-Build und strikte tiefe Codesign-Prüfung bestanden.

## OMP 18.4.10 und RPC-Verträge · 2026-10-02

- Offizielle Apple-Silicon-Runtime auf SHA-256 `23d3f9ab712fe700e80a43dbd1e8159dfea8e106bf717648a49b1bba1ad3e508` aktualisiert; aktuelle Drittanbieterhinweise übernommen.
- Das entfernte `hub` wurde durch `wait` ersetzt. OMP-Queue-Snapshots/-Events, `messageId`, strukturierte Promptfehler und `session_settled` sind angebunden; `agent_end` wird nicht mehr vorschnell als Ende sämtlicher Hintergrundarbeit behandelt.
- Deferred MCP-Routen werden unabhängig vom umgebenden Systemprompt-Text erkannt; das alte und das neue OMP-Format sind kompatibel. `remove_queued_message` entfernt eine noch an OMP übergebene Queue-Nachricht tatsächlich in der Runtime.
- 13/13 Node-Tests sowie Runtime-, HTTP-, Settings- und Capabilities-Smokes liefen mit der echten OMP-18.4.10-Runtime und lokalen Fixtures erfolgreich. Keine externen Anbieteranfragen und keine Nutzerzugangsdaten.

## Release-Paket vom 02.10.2026

Neu gebaut: `Pi-Desk-0.2.0-apple-silicon.dmg` (155.724.006 Bytes). SHA-256: `9d50f2011a1b3bec83be5ad68d821ca19e3f0ffb65f0e822c64b8f1b7685b82d`. 15 Node-Tests, Runtime-/HTTP-/Settings-/Capabilities-Smokes, Swift-Typecheck, nativer Build, strikte tiefe Signaturprüfung, DMG-Integrität und der Inhalt der gemounteten Disk-Image-App wurden geprüft. Ad-hoc signiert, nicht notarisiert.

## Kontextlänge lokaler Modelle · 05.10.2026

- Die GGUF-Engine startete fest mit `--ctx-size 8192`, und OMP wurde für jedes verwaltete lokale Modell `contextWindow: 8192` gemeldet. Das ist kleiner als der Agenten-Prompt (rund 10k Tokens); gemeldet aus einem Windows-Test, auf dem Mac identisch im Code.
- Kontextlänge jetzt je Modell wählbar: Stufen ab 16k bis zur Trainingslänge (GGUF-Kopf bzw. `config.json`, höchstens 1M, Standard 32k), gespeichert in `local-models.json`, als `--ctx-size` an llama.cpp und als `contextWindow` an OMP übergeben. MLX erhält keinen Engine-Parameter; der Wert gilt dort als Planungsgrenze.
- Pro Stufe Schätzung aus Modellgröße und KV-Cache; über 85 % des Arbeitsspeichers gesperrt (auch serverseitig), über 65 % als knapp markiert.
- 19/19 Node-Tests einschließlich Parser-, Speicherstufen- und Sperrtests; Engine-Start mit `llama-server`-Attrappe bestätigt `--ctx-size 65536` und `contextWindow: 65536`. Swift-Quellen typgeprüft (`swiftc -typecheck`).
- Nur lesend gegen sechs vorhandene Modelle im LM-Studio-Ordner geprüft (MLX und GGUF): Trainingslängen 128k–256k erkannt, Bedarf plausibel. Bei Gemma 4, gpt-oss und hybriden Qwen-Modellen liegt die Schätzung zu hoch, weil Sliding-Window-/lineare Attention nicht herausgerechnet wird.
- Gebaute App (`native/build.py`, Signatur geprüft) mit isoliertem `PI_DESK_DATA`-Profil: Modellzeilen zeigen „trainiert bis …“ und die Kontextauswahl mit Bedarf; eine geänderte Auswahl (Gemma 4 auf 64k) bleibt nach Neustart erhalten. Beschriftung einzeilig, Menüfelder in Inhaltsbreite linksbündig. Das Aufklappen gesperrter Menüeinträge wurde nicht per Bildschirmfoto belegt.
- Nicht geprüft: echte GGUF-/MLX-Inferenz mit großem Kontext.

## Kanonischer Downloadordner lokaler Modelle · 05.10.2026

- `init()` legte den Downloadordner als Rohpfad `<Daten>/local-models/models` in `local-models.json` ab, alle anderen Ordner per `realpath`. Lag das Datenverzeichnis hinter einem Symlink (z. B. `/var` → `/private/var`, `/tmp` → `/private/tmp`), scheiterte der Download in genau diesen Ordner mit „Bitte einen verbundenen Modellordner wählen.“; auch der Schutz gegen das Trennen des Downloadordners und die Vorschlagsliste verglichen Rohpfade.
- Downloadordner wird nach `mkdir` per `realpath` gespeichert. Beim Laden werden bestehende Einträge kanonisiert und dedupliziert; nur bei Änderung wird die Datei neu geschrieben. Übrige Einstellungen wie `contexts` bleiben unverändert (Modell-IDs basieren ohnehin auf kanonischen Pfaden). Nicht mehr vorhandene Ordner bleiben erhalten (`path.resolve` als Rückfall), damit der Scan sie weiter als Fehler zeigt.
- Download-Zielprüfung (`downloadTarget`) und Vorschläge vergleichen kanonische Pfade.
- Neuer Test: Datenverzeichnis über Symlink, Altprofil mit Rohpfad, Duplikat und Kontextwert → Ordnerliste kanonisch und dedupliziert, `contexts` erhalten, Download-Ziel über Roh- und kanonischen Pfad akzeptiert, fremder Ordner abgewiesen, Downloadordner nicht trennbar; frisches Profil ebenso. 20/20 Node-Tests bestanden.
- Nicht geprüft: echter Hugging-Face-Download und die native App mit symlinktem `PI_DESK_DATA`.

## MCP-OAuth · 12.10.2026

OAuth-Anmeldung für HTTP/SSE-MCP-Server: Engine-Module `mcp-oauth.mjs` und `mcp-credentials.mjs`, `capabilities.mjs`, Routen in `server.mjs` und SwiftUI-Oberfläche in `native/Capabilities.swift`. Die Anmeldung liegt in OMPs `agent.db` (Schema 8). Dazu gehören die erweiterte Anmeldung (Client-ID, Secret, Scopes, feste Rückleitungsadresse), Erkennen und Umstellen von `mcp-remote`-Einträgen und der Verbindungstest mit den echten Zugangsdaten („Anmeldung erforderlich“ bei 401/403); erneuerte Tokens aus der Testkopie werden in den echten Speicher übernommen. OMP wird nach der Anmeldung neu gestartet: Chats im Leerlauf sofort, beschäftigte nach ihrer Arbeit.

### Nachgewiesen

- `npm test` in `apps/macos`: 60 von 60 Tests bestanden, ohne OMP-Runtime. Darin enthalten sind `mcp-oauth` (13 Tests), `mcp-credentials` (8), Capabilities einschließlich OAuth und `mcp-remote`, der Login-Routentest und der RPC-Vertrag zum Neustart von OMP.
- `node test/mcp-oauth-smoke.mjs` mit echter OMP 18.4.10: 6 von 6 bestanden. Ein Server ohne Anmeldung ergibt „Anmeldung erforderlich“ (401); `omp token` liest die gespeicherte Anmeldung; OMP lädt die Werkzeuge mit Bearer-Token; der Verbindungstest übernimmt das erneuerte Token in den echten Speicher; OMP erneuert selbst über das Refresh-Token; Abmelden entfernt die Anmeldung.
- Öffentliche Metadaten des AITI-MCP-Servers nur lesend geprüft: 401 mit `resource_metadata`, Registrierungsendpunkt, PKCE S256, Refresh-Tokens. Es gab keine echte Anmeldung dort.
- Swift-Typecheck der nativen Quellen ohne Fehler.

### Offen

- Die SwiftUI-Oberfläche der MCP-Anmeldung wurde nicht gestartet und nicht bedient (Handprüfung auf dem Mac steht aus).
- Eine echte Anmeldung gegen den AITI-MCP-Server steht aus.

## Projekte umbenennen, entfernen, neu zuordnen · 15.10.2026

Rückmeldung von Ulrike: Projekte ließen sich weder umbenennen noch aus der Liste entfernen. Neu ist die Route `/api/project-state` mit `rename`, `reset-name`, `remove` und `relink` sowie ein Kontextmenü an der Projektzeile der Seitenleiste. „Entfernen“ legt die Chats des Projekts (auch archivierte) in den Papierkorb und markiert das Projekt mit `removedAt`. Den Ordner fasst Pi Desk nicht an. Holt man einen Chat zurück oder öffnet man denselben Ordner erneut, kommt das Projekt wieder. Erst wenn der Papierkorb geleert wird oder der letzte Chat endgültig gelöscht ist, verschwindet das Projekt ganz.

### Nachgewiesen

- `npm test` in `apps/macos`: 69 von 69 Tests bestanden. Davon fünf neu in `test/project-state.test.mjs`: Umbenennen und Zurücksetzen auf den Ordnernamen; Entfernen samt Papierkorb, Ordner bleibt, keine neuen Chats im entfernten Projekt; Wiederherstellen und erneutes Öffnen nehmen dasselbe Projekt wieder auf; Leeren des Papierkorbs verwirft entfernte Projekte; Neu-Zuordnen eines verschobenen Ordners mit erhaltenem eigenem Namen, Ablehnen eines schon geöffneten Ordners und Zusammenführen mit einem entfernten Projekt desselben Ordners.
- `python3 native/build.py` ohne Fehler.
- Separater `PI_DESK_UI_TEST`-Build mit `/private/tmp/pi-desk-native-e2e`, per Rechtsklick und Tastatur bedient: Die Seitenleiste blendet ein entferntes Projekt aus und zeigt eigene Namen. Das Kontextmenü zeigt „Umbenennen …“, „Ordnernamen verwenden“, „Ordner neu zuordnen …“, „Neue Aufgabe“ und „Aus Pi Desk entfernen …“. Der Entfernen-Dialog nennt die Anzahl der Chats; nach dem Bestätigen standen Projekt und Chat im Papierkorb, der Ordner war unverändert. Umbenennen änderte nur den Namen. Neu-Zuordnen über den nativen Ordnerdialog auf einen verschobenen Ordner übernahm den neuen Pfad und behielt den eigenen Namen.

### Offen

- Wiederherstellen eines Chats aus „Archiv & Papierkorb“ in der Oberfläche (nur per Servertest belegt).
- Neu-Zuordnen, während ein Chat des Projekts geöffnet ist und OMP schon läuft (der Server beendet den Worker im Leerlauf; in der Oberfläche nicht durchgespielt).

## 0.6.1 – Absturz bei langen Modellgedanken · 21.10.2026

Drei Abstürze von 0.6.0 (21.10.2026, 00:09, 00:10 und 00:16) mit GLM 5.3 über OpenRouter, Denkaufwand „high“. Absturzberichte und Unified Log zeigen jeweils dieselbe AppKit-Ausnahme: „The window has been marked as needing another Update Constraints in Window pass, but it has already had more Update Constraints in Window passes than there are views in the window.“ Auslöser im Stack ist `SplitViewChildController.hostingView(_:didUpdateMinSize:maxSize:)`: Die Mindestgröße der Chatspalte änderte sich während des Constraint-Durchlaufs. Beide gespeicherten Antworten enthielten nur Gedanken (2.338 bzw. 3.527 Zeichen) und endeten als `aborted`, rund 10 s nach dem Senden.

Ursache: `WorkingStatus` zeigte `currentThinking` vollständig und ohne Höhenbegrenzung außerhalb der scrollbaren Chatliste. Mit jedem Delta wuchs der Bereich, bis die Chatspalte mehr Höhe verlangte als das Fenster bot (1127 × 704). Die Anzeige gibt es seit `de08464` (02.10.2026). Frühere lange Gedanken (Opus, bis 8.605 Zeichen) stammen aus der Zeit davor. Andere Modelle sind ebenso betroffen, sobald ihre Gedanken lang genug werden.

Korrektur: „Aktueller Gedanke“ ist auf 150 pt begrenzt, unten ausgerichtet und oben abgeschnitten (`fixedSize` → `frame(maxHeight: 150, alignment: .bottom)` → `clipped()` → `fixedSize`). Kurze Gedanken behalten ihre Höhe. Gesetzt werden nur die letzten 2.000 Zeichen ab einer Absatz- oder Wortgrenze (`thinkingTail`), weil der vollständig gesetzte Text den Haupt-Thread bei langen Gedanken sekundenlang blockierte (siehe nächster Abschnitt). Ein `ScrollView` mit `ScrollViewReader` verhinderte den Absturz ebenfalls, folgte in der App aber nicht dem neuesten Text (im Offscreen-Harness schon) und wurde verworfen.

### Nachgewiesen

- Reproduktion ohne externe Inferenz: lokaler OpenAI-kompatibler Fixture-Anbieter, der nicht-repetitive `reasoning_content`-Deltas streamt (12 Zeichen alle 15 ms), dazu ein isoliertes `PI_DESK_DATA`-Profil in `/private/tmp`. Bedienung über System Events. Die unveränderte 0.6.0 stürzte 6 s nach dem Senden ab, mit derselben Meldung und derselben Fenstergröße {1127, 704} wie im Nutzerbericht.
- Korrigierter Build (`native/build.py`, ad-hoc): Läufe mit 9.000 und 20.000 Zeichen Gedanken ohne Absturz und ohne neuen Absturzbericht. In der Sitzungsdatei stehen jeweils `stopReason: stop` mit den vollständigen Gedanken und der Antwort. Screenshots bei 4, 10 und 18 s zeigen den begrenzten Bereich mit dem jeweils neuesten Text.
- Offscreen-Harness (SwiftUI, macOS 14 als Ziel): Die eingesetzte Variante misst 14 pt bei einzeiligem und 150 pt bei langem Text (Text-Stellvertreter statt `ChatMarkdown`).
- Echte Läufe des Nutzers mit dem ersten 0.6.1-Build, nur mit der Höhenbegrenzung (21.10.2026, 00:35–00:53), darunter GLM 5.3 mit 64.380 Zeichen Gedanken und MiMo v2.6 Pro mit 102.051 Zeichen: kein Absturz und kein neuer Absturzbericht.
- `npm test` in `apps/macos`: 74 von 74 Tests bestanden (Stand nach beiden 0.6.1-Korrekturen).

### Offen

- Lauf unter macOS 14 und 15: nur auf macOS 27 geprüft.
- Developer-ID-Build, Notarisierung, Release und Update 0.6.0 → 0.6.1 über den Feed: noch nicht erfolgt.
- Während des Streamens lässt sich im Bereich „Aktueller Gedanke“ nicht zurückscrollen; das ist so gewollt.

## 0.6.1 – Ständiges Neuverbinden bei parallelen Chats · 21.10.2026

Gemeldet mit fünf gleichzeitig laufenden Chats (gleicher Prompt, verschiedene Modelle): Unten links erschien immer wieder „Verbinden …“. Danach lud der offene Chat neu, sprang an eine andere Stelle, und eingeklappte Bereiche waren wieder aufgeklappt.

Ursache, in drei Teilen:
- Der Host leitete jedes OMP-Ereignis aller Chats an die App weiter. Jedes `message_update` enthält die ganze bisherige Nachricht, dazu in `assistantMessageEvent.partial` ein zweites Mal. Ein einzelner Chat mit 9.000 Zeichen Gedanken erzeugte so 7,6 MB in 12 s (755 Ereignisse, bis 28 KB je Ereignis).
- Die App las und dekodierte den Ereignisstrom auf dem Haupt-Thread (`Desk` ist `@MainActor`). Während des Renderns blieb die Leitung ungelesen. Lag mehr als 2 MB ungelesen, kappte der Host die Verbindung ([server.mjs](server.mjs), `broadcast`).
- Nach dem Wiederverbinden rief die App `select(id)` auf. Das leert Nachrichten, Warteschlange und Arbeitsstatus und lädt den Chat neu. Dabei gehen Scrollposition und `@State` der Klappbereiche verloren; „Agent arbeitet“ startet wieder aufgeklappt.

Korrektur:
- Host: `slimRpcEvent` entfernt das doppelte `partial`; keiner der beiden Clients liest es. `createUpdateCoalescer` bündelt `message_update` je Chat und Nachricht auf 100 ms. Andere Ereignisse eines Chats schicken offene Stände vorher ab, die Reihenfolge bleibt also erhalten. `delivery` überspringt `message_update` bei mehr als 500 KB Rückstau; erst über 2 MB wird die Verbindung wie bisher gekappt. Alles in `rpc-contract.mjs`.
- App: `readEvents` liest und dekodiert den Strom abseits des Haupt-Threads. `EventInbox` (`native/EventInbox.swift`) reicht Ereignisse gesammelt an den Haupt-Thread und ersetzt einen noch nicht verarbeiteten Zwischenstand derselben Nachricht, solange danach kein anderes Ereignis dieses Chats kam.
- App: Nach dem Wiederverbinden lädt `resync(id)` den Stand, ohne den Chat vorher zu leeren. Nachrichten-IDs sind Listenpositionen und bleiben dabei stabil.

### Nachgewiesen

- Reproduktion vor der Korrektur: instrumentierte Kopie des 0.6.1-Builds (Protokoll in `broadcast` und an den Routen), isoliertes Profil, fünf Chats mit dem Fixture-Anbieter (je 20.000 Zeichen Gedanken), Prompts über die lokale API. Der Host kappte die Verbindung innerhalb von 30 s dreimal, jeweils bei gut 2 MB Rückstau (2.001.928, 2.008.120 und 2.019.660 Bytes). In der Test-App war dabei kein Chat geöffnet.
- Nach den Host-Änderungen, mit geöffnetem Chat: kein Kappen mehr, aber ab etwa 20 s 349 übersprungene Zwischenstände. Die App hing also weiter hinterher.
- Nach dem Lesen abseits des Haupt-Threads: kein Kappen und kein übersprungener Zwischenstand; rund 210 Ereignisse und bis 3,5 MB je 5 s zugestellt (etwa 0,7 MB/s).
- Erzwungenes Trennen 10 s nach dem ersten Prompt: Die App verband sich nach 2 s neu und lud den Chat einmal nach. Laut Accessibility-Abfrage alle 0,25 s stand der Status durchgehend auf „OMP arbeitet …“, nie auf „Verbinden …“ oder „Sitzung öffnen …“.
- Hänger des Haupt-Threads, gemessen am Abstand dieser Abfragen über den ganzen Lauf: mit vollständig gesetztem „Aktueller Gedanke“ bis 7,8 s (vier Abstände über 1 s); mit `thinkingTail` höchstens 0,4 s (keiner über 1 s), bis alle Chats fertig waren (29 s).
- `test/rpc-contract.test.mjs`: Entfernen von `partial`, Bündeln je Chat und Nachricht samt Reihenfolge, Überspringen bei Rückstau. `test/event-inbox.test.mjs` übersetzt `EventInbox.swift` mit `test/event-inbox-checks.swift`: Ersetzen, Reihenfolge, Lieferung auf dem Haupt-Thread, Zuführung von einem zweiten Thread. Gegenprobe: Ohne Ersetzen schlägt die Prüfung fehl.
- `npm test`: 74 von 74 bestanden. Swift-Typecheck und `native/build.py` ohne Warnungen.

### Offen

- Dass Scrollposition und eingeklappte Bereiche ein Wiederverbinden tatsächlich überstehen, ist nur aus dem Code abgeleitet (der Chat wird nicht mehr geleert, die IDs bleiben gleich). Sichtbar belegt ist es nicht: Das Testfenster lag verdeckt, Fensteraufnahmen per `screencapture -l` blieben leer, und Accessibility liefert den Chattext nicht.
- Sichtprüfung des gekürzten „Aktueller Gedanke“ (Beginn an Absatz- oder Wortgrenze): nicht erneut per Bildschirmfoto belegt.
- Echte parallele Läufe mit mehreren Anbietern nach dieser Korrektur: stehen aus.
- Die Browser-Entwicklungsansicht (`public/app.js`) erhält dieselben gebündelten Ereignisse; dort nicht geprüft.

## 0.6.1 – Lokales Modell bricht ab, Chat rutscht beim Klappen weg · 04.12.2026

Gemeldet mit Qwen 3.8 27B uncensored (lokal, GGUF, 32k Kontext), Aufgabe „alle Songs herunterladen“: Der Chat hörte mehrfach auf, ohne fertig zu sein; auf „bist du fertig?“ begann das Modell mehr oder weniger von vorn. Werkzeugergebnisse standen nur noch als `[shaken ~912 tokens — recover: artifact://13 (region 2)]` da. Dazu ließen sich „Gedanken des Modells“ und „Ausgeführte Arbeit“ während der Arbeit nur hakelig klappen, und das Chatfenster rutschte nach unten, bis Chat oder Eingabefeld halb oder ganz verschwanden.

### Ursache 1: festes Ausgabe-Limit von 2.048 Token

- `settings.mjs` (`providerConfig`) meldete OMP für das verwaltete lokale Modell `maxTokens: 2048`, das Gateway in `local-models.mjs` kappte jede Anfrage auf höchstens 2.048 (Standard) bzw. 4.096.
- Belegt in Sitzung `2026-12-03T17-07-57-794Z_01a23ce0…` und `~/.omp/logs/omp.2026-12-03.69802.log`: Jede abgebrochene Antwort hat `stopReason: length`, `output: 2048`, nur Gedanken (5.816 bis 9.289 Zeichen), weder Text noch Werkzeugaufruf. OMP protokolliert danach jeweils „Compaction triggered by response.incomplete (length stop, no promotion target)“, Methoden `remote, snapcompact, handoff, shake, soft`. Die Kompaktierungsschwelle liegt bei 32k Kontext bei rund 16k (OMP reserviert 16.384 Token), der Chat lag mit 17k bis 22k darüber.
- „shake“ ist eine OMP-Kompaktierung: Sie ersetzt Werkzeugergebnisse durch `[shaken ~N tokens — recover: artifact://ID (region R)]` und schreibt die Originale in ein Artefakt. Das `read`-Werkzeug kann `artifact://ID` lesen, das Modell tat es aber nicht. Es sah also seine Ergebnisse nicht mehr, dachte wieder lange nach und lief erneut ins Limit. Nach drei solchen Antworten gibt OMP auf.
- Die Aufgabe selbst geht bei einer neuen Nachricht nicht verloren: Die Kompaktierungszusammenfassung enthält das Ziel. Verloren sind die Werkzeugergebnisse; deshalb prüft das Modell den Stand jedes Mal neu.

Korrektur: `outputTokenLimit(contextSize)` = ein Viertel des Kontexts, mindestens 4.096, höchstens 16.384 (16k → 4.096, 32k → 8.192, ab 64k → 16.384). Daraus `maxTokens` in `models.yml` und die Obergrenze im Gateway. `gatewayRequest` übernimmt auch `max_completion_tokens`, kleinere Werte (z. B. 512 für Zusammenfassungen) bleiben erhalten.

### Ursache 2: Arbeitsstatus ohne Höhengrenze, Scroll-Anker am unteren Rand

- `WorkingStatus` steht außerhalb der scrollbaren Chatliste, ist standardmäßig aufgeklappt und listete jeden Schritt des laufenden Turns (je zwei Zeilen). Bei vielen Schritten wurde er höher als das Fenster; die Chatliste schrumpfte auf null, dann wurde der Fensterinhalt über den Rand geschoben (dieselbe Mechanik wie der Absturz oben, dort mit „Aktueller Gedanke“).
- `ChatScroll` nutzte `.defaultScrollAnchor(.bottom)` für alle Rollen. Jede Höhenänderung hielt den unteren Rand fest: Aufklappen schob den angeklickten Kopf nach oben aus dem Blick, Zuklappen ließ die Liste springen.
- Je Render wurden die laufenden Werkzeugergebnisse für jede Nachrichtengruppe neu bestimmt (quadratisch in der Nachrichtenzahl, bei jedem Delta).

Korrektur: `WorkingStatus` zeigt die letzten drei Schritte und davor „N frühere Schritte · nach Abschluss im Chat“. Ab macOS 15 übernimmt `FollowingScroll`: kein Anker für Größenänderungen mehr, Mitlaufen ans Ende ausdrücklich per `ScrollPosition`, solange man unten war. Ob die Person scrollt, entscheidet `onScrollPhaseChange`, damit Zwischenstände des programmatischen Scrollens das Mitlaufen nicht abschalten. Klappbereiche in der Liste melden sich über `chatWillToggle`; danach läuft der Chat erst wieder mit, wenn man selbst ans Ende scrollt. Die laufenden Werkzeug-IDs werden einmal je Render bestimmt.

### Nachgewiesen

- `test/length-stop.test.mjs`: echte OMP-Runtime, Modelleintrag aus `SettingsStore.managedLocal`, Fixture mit 3.000 Token Gedanken vor dem zweiten Werkzeugaufruf und 20k gemeldetem Kontext. Mit Korrektur: kein `length`, kein `[shaken`, keine Kompaktierung, Abschlusstext erreicht. Gegenprobe mit 2.048: Der Test schlägt fehl; im Lauf davor stand das erste Werkzeugergebnis als `[shaken ~210 tokens — recover: artifact://0 (region 1)]` in der Sitzung, gefolgt von drei `length`-Antworten.
- `test/local-models.test.mjs` und `test/settings.test.mjs`: Limit je Kontextlänge, Gateway-Normalisierung, `maxTokens` in `models.yml`.
- Oberfläche, je eine umbenannte Kopie mit isoliertem `PI_DESK_DATA`, Fixture mit 40 Werkzeugschritten (je rund 5 s Gedanken), Bedienung und Messung per Accessibility (AXPress, Positionen), Fenster 1180 × 800:
  - 0.6.0 (installierte App): Das Eingabefeld wanderte von 786 auf 919, 967, 1001 und war dann nicht mehr auffindbar (Fensterunterkante 945). Die Chatliste schrumpfte auf 52 pt. Aufgeklappte Köpfe sprangen von 307 auf −60 bzw. 242 auf −41. Bildschirmfoto: Chat leer, nur „Datei lesen“-Zeilen, Seitenleiste nach oben verschoben.
  - Korrigierter Build: Eingabefeld in allen Messungen bei 786–850. Aufklappen während der Arbeit verschiebt den Kopf nur um die Höhenänderung des Arbeitsstatus (399 → 379, 303 → 329), im Leerlauf bleibt er stehen (vorher 286 → −296). Arbeitsstatus zu- und aufklappen ändert nur die Höhe der Chatliste. Ohne Eingriff läuft die Liste mit; nach einem Klappen bleibt die Leseposition, nach Scrollrad ans Ende läuft sie wieder mit (Bildschirmfotos bei 13, 28 und 36 Schritten).
- `npm test`: 76 von 76 bestanden. Swift-Typecheck ohne Warnungen, `native/build.py` erfolgreich.

### Offen

- Ein echter Lauf mit Qwen 3.8 27B nach der Korrektur steht aus. Neigt das Modell zu Denkschleifen (im Log dreimal „Thinking loop detected“), helfen die Qwen-Empfehlungen zum Sampling (u. a. `presence_penalty`); das Gateway setzt keine Sampling-Werte.
- macOS 14 nutzt weiter `ScrollViewReader` mit Sprung ans Ende bei jeder Nachricht; nur auf macOS 27 geprüft.
- Mitlaufen nach Klappen ist nur mit Scrollrad-Ereignissen geprüft, nicht mit Trackpad.

## 0.6.1 – Lokale Engine bleibt hängen · 04.12.2026

Nach Umstellung auf 128k Kontext (Qwen 3.8 27B Uncensored, MLX, mlx-lm 0.31.3) nahm die Engine um 01:37 eine Anfrage an und lieferte nichts mehr: Verbindung offen, CPU und GPU bei 0 %, alle Python-Threads warten auf Sperren (`sample`). OMP brach nach rund 14 Minuten selbst ab („OpenAI completions stream stalled“); die automatische Wiederholung blieb an derselben Engine wieder hängen.

Ursache: nicht abschließend geklärt. Pi Desk hielt die Fehlerausgabe der Engine nur im Speicher. In `mlx_lm/server.py` läuft die Batch-Schleife (`batch_generator.next()`) ohne Fehlerbehandlung; eine Ausnahme dort beendet den Generierungs-Thread still, und jede Anfrage wartet danach ewig. Das passt zum Bild, ist aber nicht belegt.
Nicht die Ursache: Kontextlänge und Ausgabe-Limit (eigene Instanz mit Kopie derselben Sitzung, ~31k Token, 128k, Limit 16.384: Antwort nach 60 s), zwei gleichzeitige Anfragen mit verschiedenen Parametern (beide nach rund 2 Minuten fertig).

Korrektur in `local-models.mjs`: `forward` überwacht jede Anfrage. Kommt `stallMs` lang kein Byte (MLX 3 Minuten, es sendet beim Einlesen `: keepalive`; GGUF 15 Minuten, llama.cpp schweigt beim Einlesen), bricht das Gateway die Anfrage ab (503 bzw. Verbindungsabbruch mitten im Stream) und `restartEngine` startet die Engine mit gleichem Port und Schlüssel neu. Anfragen während des Neustarts warten darauf. `spawnEngine` schreibt die Ausgabe zusätzlich nach `local-models/engine.log` (ab 8 MB rotiert).

### Nachgewiesen

- `test/engine-watchdog.test.mjs`: Fake-Engine hinter dem echten `LocalModels.start` (GGUF-Pfad), die beim ersten Start nach dem Kopf verstummt. Die Anfrage scheitert nach rund 1,5 s, die Engine startet einmal neu, die nächste Anfrage liefert „wieder da“, `engine.log` enthält beide Starts. Gegenprobe ohne Wächter: Der Test hängt bis zum Abbruch nach 60 s.
- `npm test`: 77 von 77 bestanden.

### Offen

- Ob OMP die Wiederholung nach dem Abbruch mitten im Stream in jedem Fall selbst startet, ist nur aus dem Verhalten bei „stream stalled“ abgeleitet, nicht mit dem Wächter in der App beobachtet.
- Ursache des Hängers in mlx-lm: beim nächsten Auftreten `engine.log` lesen.

## 0.6.1 – Werkzeugaufruf mit kaputtem JSON bricht die Antwort ab · 04.12.2026

Nach „mach weiter“ um 08:35 (Qwen 3.8 27B Uncensored, MLX, mlx-lm 0.31.3, 128k) endete jede Antwort mit „OpenAI completions stream closed before a finish_reason was received“. `engine.log` zeigt die Ursache: Qwen ruft das Aufgabenlisten-Werkzeug mit einem Array-Parameter auf, der eine `}` zu viel enthält. `mlx_lm/tool_parsers/qwen3_coder.py` versucht `json.loads`, dann `ast.literal_eval`; der `SyntaxError` daraus fängt `ToolCallFormatter` in `server.py` nicht ab (nur `ValueError` und `JSONDecodeError`), der Request-Thread stirbt, der Stream endet ohne `finish_reason`. OMP wiederholte dreimal, jedes Mal mit identischem Fehler an derselben Stelle (Zeichen 556), weil der Prompt vollständig im Cache lag und das Modell dieselbe Ausgabe erzeugte.

Korrektur in `local-models.mjs`: MLX startet nicht mehr per `-m mlx_lm.server`, sondern über das Startskript `pi-desk-mlx-server.py` (`mlxLauncherSource`, beim Modellstart nach `local-models/` geschrieben). Es ersetzt `qwen3_coder._convert_param_value` durch eine Variante, die einen unlesbaren Parameter als Text weitergibt, und lässt `ToolCallFormatter` jeden anderen Parserfehler wie `ValueError` behandeln (Aufruf verworfen, Stream läuft weiter). OMP prüft die Argumente gegen das Werkzeugschema und meldet dem Modell den Fehler.

### Nachgewiesen

- `test/mlx-launcher.test.mjs` gegen die installierte mlx-lm-Umgebung: Der Originalparser wirft bei der nachgebauten Eingabe `SyntaxError`, mit Startskript bleibt der Aufruf erhalten (`count` als Zahl, `phases` als Text); ein Parser, der `SyntaxError` wirft, führt zu einer leeren Aufrufliste statt zu einem Absturz.
- Startskript mit `--help` gestartet: argparse meldet `mlx_lm.server`, der Import der gepatchten Module klappt.
- `npm test`: 78 von 78 bestanden.

### Offen

- Echter Lauf mit Qwen über das Startskript; danach in `engine.log` nach „Pi Desk: Werkzeugparameter“ suchen.
- Nur der qwen3_coder-Parser gibt Parameter als Text weiter; andere Parser verwerfen den kaputten Aufruf.
