# Immersed community edition

This public repository owns the Apple Silicon AppKit/WebKit Mac app, localhost Node service, and local Python speech and context workers. Homebrew and direct releases share this source and version. The direct DMG bundles checksum-pinned runtime tools in Resources, and Homebrew manages dependencies for the source formula. The private narai. Store apps ship independently. Keep Store source, credentials, and review evidence outside this repository.

The native window and install entry points live in `desktop/NativeApp.swift`, `desktop/launch.sh`, `desktop/install-app.sh`, and `Formula/immersed-mac.rb`. The study UI and its shared credits are in `desktop/index.html`, `desktop/study.js`, `desktop/study.css`, `desktop/macos-app/credits/`, and `branding/dot/`. The community interface uses English. The learning language and Atlas definitions are independent of interface language.

The launcher serves immutable source from the installed app or development checkout. The service binds loopback and keeps the existing Host, Origin and write-header checks. User media, progress, optional resources and setup checkpoints stay under `~/Library/Application Support/Immersed Mac`. Model setup and app updates are separate from the dictionary updater. Checkpoints, corpora and dictionary files retain their published provenance and license notices. See [Mac guide](../docs/MACOS.md) and [reliability validation](../docs/MACOS-RELIABILITY.md).

Use Node 24+ with both npm installs, the project’s targeted Node/Python and Chromium/WebKit checks, and the native Swift build on Apple Silicon. Keep hosted Actions disabled. Verify the signed artifact at its intended destination and use the authorized release workflow before publication. An ad-hoc local build verifies development behavior. It provides no notarization evidence.

The public landing page is `README.md`. Its Mac gallery uses scoped captures of the current public build, with an original sample file and public results. See `docs/SCREENSHOTS.md` for provenance and update guidance.

The Windows and Linux x64 preview archives use the same desktop Node service and renderer in the isolated Chromium window under `desktop/portable/`. They use system media tools and CPU speech recognition. Provider and MLX features specific to macOS remain in the native build. See `docs/WINDOWS-LINUX.md`.

Shared playback indexes timed cues in `desktop/subtitle-playback.js`. The renderer offers Find in subtitles on the current available transcript. Its normalized index narrows a prefix extension to the previous matching cue set; different/shorter queries and cue changes rebuild or rescan. Screen-caption text corrections invalidate the search revision and refresh the open panel; selection still uses the corrected cue timestamp and keyboard focus is preserved when its result remains. A short server-side listing cache lets Discover reuse the same provider query while keeping local filters and language checks separate.

## Home and Library navigation

The Watch tab and wordmark provide the same return-to-Watch action. Re-selecting Watch returns to the top without replacing the current media.

Renderer playback shortcuts respect composition, text editing and native Space activation on focused buttons.

The localhost API distinguishes yt-dlp verification and HTTP 429 errors from recognition failures. Keep complete subprocess diagnostics internal. A caption-only HTTP 429 permits one audio attempt with extractor retries disabled. Provider-wide HTTP 429, sign-in verification, and failed caption-throttle audio fallback start a persisted bounded cooldown across video IDs and speech qualities. Already retrieved usable captions remain available. Authorized UTF-8 SRT/WebVTT files can be imported without a provider request. The Mac ABEMA tab hosts a dedicated WKWebView inside the main window, including ABEMA News and the timetable. Keep it isolated from study scripts, audio capture and subtitle generation. ABEMA controls playback, region access and captions. Speech recognition runs locally after audio is available; the app cannot guarantee generation when YouTube refuses both captions and audio. Existing YouTube auto-caption tracks can be checked against a short, bounded audio segment on the local model, but those reviews also require that segment to be downloadable.

Caption analysis prepares the next line without issuing dictionary requests for unread words. Cached analysis renders lookup targets without a plain-text redraw. Hover starts one word lookup during its dwell, while phrase and context work reuse bounded caches. The Netflix renderer indexes normalized text for complete tracks and resolves repeated captions by the playback clock.

Long automatic YouTube cues can stay on screen briefly after their source end for reading and lookup. This display allowance respects the next cue and explicit clears. Seeking, replay, and pause-on-subtitle still use the source timing. Copying from the subtitle area omits ruby readings and keeps the written cue.

On macOS, YouTube study fullscreen uses AppKit so keyboard commands and double-clicks on the picture can enter or exit fullscreen from inside the embed. The outlined Immersed subtitles are centered directly below the full-width player. The study area expands upward for lookup and leaves YouTube’s playback controls unobstructed. Immersed’s keyboard shortcuts remain available in fullscreen. The YouTube frame bridge suppresses the CC layer only during study fullscreen. Verified on-screen captions can repair a shorter ASR cue when the longer creator caption contains matching text on both sides of the error.

Words search opens the selected dictionary entry directly, including for homographs. Dictionary activation clears pending lexical requests and refreshes the current caption and lookup.

Cue selection retains the existing start/prefix-end index for ordinary playback. If a bounded 16-cue backward scan cannot resolve a long overlap, lazily build a maximum-end interval tree and search only matching ranges. A visible-only Netflix line can be extended or closed without adding a cue: use updateCueEnd to invalidate the timeline in the same operation. Tests cover long nested overlays, same-length end changes and equal-start seeks; compare the scoped cloud Node measurements in docs/MACOS-RELIABILITY.md.
