# immersed. for Apple Silicon Mac

immersed. is a compiled arm64 AppKit application with an embedded WebKit study interface and YouTube player. It opens its own Mac window. The direct download includes Node, Python, FFmpeg and yt-dlp. Homebrew manages those tools for its source installation, and MLX runs speech recognition on Apple Silicon. GitHub provides a Developer ID signed and Apple-notarized DMG; Homebrew also provides a local source installation.

## Discover Japanese conversations

Use **Discover** in the Mac toolbar to browse Conversations, Podcasts & radio, People & interviews, Books & culture, Life & work, News & society, and Science & ideas. The top search field searches Discover or opens a pasted YouTube link in the embedded player. **Watch** returns to the current player without replacing its media.

Use the length dropdown beside the topics to select Any length, 15+, 30+, or 60+ minutes. Topic browsing prioritizes spoken Japanese. When YouTube omits original-audio metadata, topic browsing uses Japanese titles as a fallback. Manual search follows the **Original Japanese only** setting. **Hide Shorts** applies to both.

## Install and launch

Download the [latest Apple Silicon DMG](https://github.com/Somamill/immersed-community/releases/latest), open it, and drag Immersed into Applications. Open it from Applications. The DMG requires macOS 13.5 or later. For an update, quit Immersed and replace the copy you normally open. Your library, settings and progress stay in Application Support.

### Homebrew

```sh
brew tap Somamill/immersed-community https://github.com/Somamill/immersed-community.git
brew install Somamill/immersed-community/immersed-mac
immersed-mac
```

The first command launch creates `~/Applications/immersed.app`. Open **immersed.** from Finder, Spotlight or Launchpad afterward. Dictionary, context and speech resources download when needed. Speech models download on first use; prepare them before going offline. Subsequent starts reuse dependencies, dictionaries, models and transcripts. Quit immersed. before updating with `brew upgrade --fetch-HEAD Somamill/immersed-community/immersed-mac`.

Stable releases now use a checksummed GitHub source artifact. For an ordinary stable installation, update with `brew update && brew upgrade Somamill/immersed-community/immersed-mac`. Existing `--HEAD` installations can continue using `brew upgrade --fetch-HEAD Somamill/immersed-community/immersed-mac`. Both install the full AppKit/WebKit edition, preserving Netflix, Whisper, dictionary, local media, audiobook and saved-word features. Reopening a current Homebrew build reuses its native binary instead of recompiling Swift every time.

Use **Immersed → Check for Updates…** or **Settings → App updates** to check the installed version. Homebrew installations show upgrade commands. A direct installation links to the matching Apple Silicon release page when the publisher marks the release signed and notarized. Automatic checks are off by default. If enabled, the visible app checks at most once per day after success. Failures back off from 15 minutes to four hours. The checker reads release metadata and leaves installation to you. Kotoba Atlas has its own update controls.

Launch needs Node for the localhost service. The library and player shell can open before a dictionary or speech environment downloads. **Settings → Local setup** shows which resources need preparation. Opening a new subtitle job starts speech setup only if local recognition is needed. Files, chapters, progress and installed dictionaries remain under `~/Library/Application Support/Immersed Mac`. An unfinished setup retains completed work and can be retried after reconnecting. A paused subtitle job requires **Resume subtitles**, and hiding the study window leaves playback running while suspending transcript observation.

The Homebrew launcher installs a whole app bundle from a staging directory on the destination volume. It validates identity, version and signature at the final location and restores the previous copy if replacement fails. Ad-hoc development packages cannot replace an installed Developer ID app. A release candidate still needs the existing Developer ID and notarization workflow before anyone publishes it.

### DMG and signing

GitHub releases include `immersed-<version>-arm64.dmg` and matching SHA-256 files. Beginning with v0.22.15, the DMG includes Node, Python 3.13, FFmpeg/ffprobe, yt-dlp and its JavaScript support for YouTube extraction. It opens without Homebrew. A network connection is needed to play online videos and download dictionary data and speech models. Keep a single copy of the app in Applications or `~/Applications` to avoid duplicate Spotlight entries. Existing dictionaries, speech models and listening positions stay under the same application support directory.

Build with `/bin/sh desktop/build-dmg.sh`. The builder assembles the checksum-pinned tools, compiles FFmpeg and produces a separate source archive for Homebrew. Include `ffmpeg-8.1.3.tar.xz` from the tool cache alongside the signed DMG for the exact FFmpeg source. Setting `IMMERSED_SIGN_IDENTITY` to a **Developer ID Application** identity signs the app with hardened runtime and signs the disk image. The release script rejects App Store signing identities for this route. Notarize with `xcrun notarytool submit`, wait for Apple's Accepted result, and staple the app/disk image before describing a download as notarized. Signing keys and API credentials are never packaged or committed.

On 2026-11-14, the signed-in Apple Developer website issued **Developer ID Application: Max Miller (YJH8WWUVF3)**. The API/Xcode Admin restriction did not prevent issuance through that browser session. The website accepted the prepared public CSR with the standard `.certSigningRequest` filename; its matching private key remains local. The v0.22.1 DMG is now signed with hardened runtime, accepted by Apple's notary service, and stapled. Both the installed app and DMG passed Gatekeeper as **Notarized Developer ID**. The previous unsigned DMG asset and checksum were replaced with the verified signed download; the Homebrew source archive is unchanged.

The native startup logo/ring now sits above WebKit in its own view and briefly fades out once content is ready, with reduced-motion support and no startup text. The app's titlebar separator is removed and its fill matches the content; the macOS system menu bar remains controlled by macOS.

## Netflix original subtitles

Choose **Netflix** in the Mac toolbar or paste an `https://www.netflix.com/watch/…` link. Sign in directly on Netflix and choose audio/subtitles in Netflix’s own menu. The study pane uses immersed’s shared glass surfaces, colors and icons, with a compact toolbar, estimated vocabulary percentage, centered original captions and playback controls. Diagnostic counts, the duplicate track selector and instructional panel are hidden during normal viewing. Advanced display options live in Settings; playback errors reveal **Retry playback** and an explicit **Open in Safari** fallback.

The reader uses original Netflix subtitles, without Whisper, OCR, audio extraction or downloads. Hover lookup, furigana, level highlighting, saved words, speed and subtitle navigation remain available. Complete original tracks supply previous/next boundaries; visible-only tracks can navigate only encountered blocks. Displayed captions and clears follow Netflix’s renderer directly, rather than relying on a track-clock estimate. Playback commands prefer Netflix’s own player controller, whose seek positions use milliseconds.

F, Netflix’s fullscreen control and immersed’s fullscreen icon enter a video-filling layout with transparent interactive captions. The native study WebKit backing and both document backgrounds are transparent; text shadows preserve legibility without an opaque bar. Only the dictionary card gets a background when opened. Escape closes lookup first, then exits fullscreen. The duplicate original caption overlay is hidden in fullscreen and restored afterward.

Move the pointer to reveal native **Previous subtitle**, **Play or pause** and **Next subtitle** buttons in fullscreen. Previous/next use the app's original subtitle boundaries, rather than Netflix's ten-second skip. They fade away when idle and stay visible while the pointer is over them. Fullscreen text uses stronger weight, a thin dark outline and shadows for contrast over bright video, while the caption surface stays fully transparent.

While hovering or looking up a word, **1** marks Unknown, **2** Learning, **3** Known and **4** Ignored. The popup shows the same actions and current state. States persist; ignored words do not inflate vocabulary comprehension. Number keys are not word actions while typing or using modifier keys. Netflix-focused key events are forwarded to the active study lookup.

### Web sessions without Keychain prompts

Unsigned Homebrew builds previously inherited a WebCrypto master-key identity tied to each native executable. The Mac app now supplies a cryptographically random 128-bit key in memory through WebKit’s feature-checked data-store delegate on macOS 15+. It does not read, delete, unlock or change existing Keychain items. WebKit versions without that capability use a nonpersistent store. Local study settings also have a native backup restricted to immersed’s own learning-data keys.

Netflix playback databases and caches are renewed once per app session, and on explicit Retry, so keys from older builds do not leave the player stuck. Cookies and local study data are excluded from that renewal. Encrypted web sessions may need a fresh sign-in after restarting; older private-store fallbacks do not retain web login. The WebKit delegate/backing controls use guarded SPI in these GitHub builds, and must be rechecked after major macOS changes.

**Compatibility:** [Netflix lists supported Mac browsers](https://help.netflix.com/en/node/30081), including Safari, but does not list embedded WKWebView apps. Authenticated original captions, pause/resume and subtitle seeking were exercised on a live episode; the user confirmed picture and fullscreen playback after the session repair. That verifies this Mac/session, not every title, account or OS. The app does not bypass DRM or copy other browsers’ cookies. Netflix offline downloads and automatic speech generation are unavailable. Safari opens only when the user explicitly chooses the fallback.

## Local video and Japanese audiobooks

Use **Open file**, Command-O, drag and drop, or Finder’s Open With menu. Supported import extensions are MP4, M4V, MOV, M4B, M4A, MP3, WAV, AAC, FLAC, OGG and WebM. Actual playback depends on the codecs WebKit supports; H.264/AAC MP4 and AAC M4B/M4A are the tested paths. Imports copy media into the local library so moving the original does not break study sessions.

M4B/M4A audio has native media controls and chapter selection when chapter metadata is present. Local video and audio share timed Japanese subtitles, word lookup, furigana, pitch accent, saved-word context, known/unknown overrides, sentence navigation, playback speed and position restoration. The local dictionary and completed transcripts work offline.

For accessible YouTube videos, **Save offline** saves media to the same library. A completed online transcript is reused when available; otherwise local recognition generates one. Downloads are limited to 2 GB, local imports to 8 GB. A video’s access restrictions can prevent downloading. Cached transcripts are stored separately for fast and accuracy modes. Remove a library item with its two-step Remove control; an actively transcribing item must finish first.

## Study settings and Mac controls

The percentage beside the immersed icon estimates known vocabulary in a sample of the current video’s subtitles, using the completed JLPT level and explicit word choices. It is a vocabulary coverage estimate, not a measured percentage of Japanese fluency. Unlisted vocabulary remains visible in the sample details. At completed N2 or N1, katakana vocabulary is assumed known automatically; explicitly marking an individual word unknown still overrides that assumption.

Honorific noun lookup falls back to dictionary-attested bases for unlisted お／ご／御 forms, preserving the displayed word (for example お便り → 便り). No source spelling is changed by this fallback. The orange uncertainty underline has been removed. Embedded YouTube arrow/J/L keys and rewind/forward buttons use the same previous/next subtitle boundaries as immersed’s controls.

Startup shows a centered animated icon and ring with a short fade into the ready interface; normal startup has no text. Readiness checks run independently of ad-rule compilation and check more frequently during the first seconds. Reduced Motion uses a static icon/ring. Actual setup failures still show an actionable error.

The Mac and iOS app share preference restoration, vocabulary familiarity and coverage estimation code, as well as the same Japanese morphology/dictionary service and JLPT data. Settings include completed JLPT level, dark mode, furigana, pitch accent, known/unknown overrides, Shorts filtering and minimum duration. Unlisted words have no assumed JLPT level. Explicit unknown overrides remain highlighted at every level.

Hover briefly to look up a word and pause playback; leaving the lookup resumes only if hover originally paused it. Clicking a subtitle word also opens a temporary lookup; leaving the word and card closes it. Dictionary-search entries stay open until dismissed. Saved words retain their meaning, reading, source sentence and playback context. Dictionary search accepts Japanese and English. Contextual spelling suggestions are suggestions, not verified corrections.

- Space / K: play or pause.
- Left / Right: previous or next sentence.
- J / L: previous or next subtitle block.
- Slash (/): find text in available subtitles. The magnifier beside **Watch & read** opens the same search. Pick a timestamped result to jump directly to the line.
- Command-L: focus search.
- Command-O: native file picker.
- Command-comma: settings.
- Command-1 / 2 / 3: study window / library / saved words.
- F or the Video fullscreen button: video with interactive subtitles and lookup; Escape closes lookup, then exits fullscreen.
- Control-Command-F: standard Mac app-window fullscreen.

YouTube study fullscreen uses the native Mac window and keeps the player and interactive subtitles together, even when the player has keyboard focus. Immersed hides the embedded player's separate CC layer during study fullscreen and restores its display on exit. Captions rendered into the video picture stay visible.
- Escape: close lookup or a panel.

Settings and saved words persist locally. Export/import provides a JSON backup through a native Mac save dialog; a backup can be saved to iCloud Drive. Automatic iPhone/Mac iCloud synchronization remains deferred until Apple signing configuration is available. Exporting a file is not automatic cross-device synchronization.

## YouTube search and filtering

Discovery first attempts bounded public YouTube page metadata, with a timed yt-dlp fallback when the page cannot be parsed. Four bounded metadata checks run in parallel; language results appear progressively and cached verified results are reused. Japanese titles or manually translated Japanese subtitles never count as proof of original Japanese audio. Speech recognition and media downloads are not started during discovery. Real latency varies with YouTube and the network; a local smoke check on 2026-11-14 returned 18 results in about 0.6 seconds and one original-language check in about 0.8 seconds.

Search runs inside the app. **Original Japanese only** is enabled by default and checks original-language metadata, not just titles or the selected dub. Unknown-language results are excluded. The toggle also guards directly opened video links. Shorts and duration filters apply to search results and playback selection. The native YouTube browsing window is explicitly labelled unfiltered; choosing a video sends it to the filtered study player.

Known advertising domains and ad request paths are blocked by default using compiled WebKit content rules, with a toggle in Settings. This does not guarantee removal of every YouTube ad, particularly advertising delivered with the content stream.

Public browsing, search and supported playback work without a Google account. The optional Subscriptions view uses consent in the system browser when a Google desktop client is configured. See [YouTube discovery and subscriptions](#youtube-discovery-and-subscriptions).

## Speech recognition and transcript checks

Video-supplied Japanese captions are preferred when available. Otherwise the app recognizes accessible audio locally when you have permission to use it. If YouTube throttles or requires verification, the app respects a shared cooldown without switching to another audio endpoint. Choose **Import subtitles** for a UTF-8 SRT/WebVTT file you have permission to use; this attaches a local transcript to the selected YouTube video, including across speech quality settings. Fast mode uses MLX Whisper large-v3-turbo; accuracy mode uses the larger MLX Whisper large-v3 checkpoint. Both retain word timing and reuse the loaded model across bounded 30-second audio chunks. Only one speech worker runs at a time. Digital near-silence is skipped; low-confidence segments are marked, and the text is never automatically replaced with a context-model guess.

The study screen automatically prepares subtitles around the playhead. Speech output remains an estimate, and agreement between models does not prove accuracy. The supplied example “どんどんなさっているんですよね” was reproduced closely by both models with surrounding audio; it should not be replaced simply because it looks unusual out of context.

When YouTube rate-limits or requires verification for a subtitle request, Immersed explains the restriction and waits at least one minute before accepting another subtitle preparation request for that video and quality setting. The same restriction stops the local speech fallback from immediately requesting the video's audio. If a usable Japanese caption file was already received, the app can still use it. You can also open an authorized local media file and prepare subtitles on-device.

A 35-second natural-speech excerpt from the reported video took 10.30 seconds in fast mode and 13.57 seconds in accuracy mode on an M1 Pro with 16 GB memory, after model downloads. These measurements include worker startup and exclude network/download time. They are a short smoke benchmark, not a guarantee for every file or every M1 configuration.

Immersed uses a matching saved video automatically and generates Japanese subtitles from its audio when an original track is unavailable. For online playback, Immersed can still try to obtain the audio when only the subtitle track is rate-limited. If access to the audio is blocked too and there is no saved copy, transcription cannot start until audio is available. Subtitle files attached with an earlier build remain available automatically.

Private, restricted, region-blocked, DRM-protected, unavailable or embedding-disabled videos can remain inaccessible. No implementation can promise support or perfect transcription for every YouTube video. See [validation details](MACOS-VALIDATION.md).

## Data and attribution

Media, transcripts, startup logs and dependencies live under `~/Library/Application Support/Immersed Mac`; the local HTTP service binds only to `127.0.0.1:4765`. Imported media and speech audio are not uploaded to a remote transcription service. First-time model and dictionary downloads need internet access.

JMdict/JMnedict: EDRDG, CC BY-SA 4.0. Pitch accents: Kanjium / Uros O., CC BY-SA 4.0. Context counts: Tatoeba contributors, CC BY 2.0 FR. Kuromoji/IPADIC provides morphology. See THIRD_PARTY.md and the source metadata under src/data for credits and pinned sources.

## Contextual dictionary on Apple Silicon

Definitions are prefetched with sentence analysis and appear immediately. A separate **Meaning in context** suggestion uses the selected word, its dictionary senses, dictionary-attested surrounding phrases, and the preceding/following captions. It selects an existing dictionary meaning and quotes the source phrase, without creating new definitions. Other dictionary senses remain available below it.

Qwen3-4B-Instruct-2507, quantized to 4 bits for MLX, runs locally. The first contextual lookup that needs it, or the explicit Settings action, prepares a separate Python runtime and can download approximately 2.2 GB of public model weights in the background. Playback and dictionary lookup continue during setup. Passages are never sent to a remote AI service. A context ranking can still select an incorrect dictionary sense; it is not a verified translation or transcription correction.

The model is loaded on demand, cached exact-context rankings are reused, and the worker exits after two idle minutes to release memory. On unsupported hosts or if setup fails, the normal dictionary remains available. Setup diagnostics are local at `~/Library/Application Support/Immersed Mac/.context-setup.log`; restarting the app retries setup.

Model: [Qwen3-4B-Instruct-2507](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507), Apache 2.0. [MLX checkpoint](https://huggingface.co/mlx-community/Qwen3-4B-Instruct-2507-4bit), pinned revision `50d427756c6b1b2fe0c0a10f67fbda1fc8e82c1b`.

## Words and dictionary search

In **Words**, search results show the headword, reading and first meaning. Select the meaning you want when two entries share the same spelling. [Words search in the desktop reader](images/words-search.webp)

Concurrent reverse searches scan the requested English terms in short batches so playback requests can continue.

## Subtitle navigation and on-screen captions

Press Space to activate a focused toolbar button or expand **More meanings** in a dictionary entry. Repeated definitions appear once, in dictionary order. While editing text, playback shortcuts leave keystrokes with the editor.

Previous/next controls and arrow keys move to adjacent complete subtitle blocks. The current block is not restarted on Back. A floating lookup card keeps the subtitle layout stable, keeps its actions in view and resumes only playback paused by that lookup. Fullscreen includes the same subtitle words, lookup card and speed control.

On the Mac, **Read captions from video** can compare generated YouTube subtitles with Japanese text burned into the source video. Apple Vision reads the bottom caption strip from three small source-frame samples, avoiding dense signage and book-cover text elsewhere in the frame. Matching requires sufficient Japanese text, similar pronunciation and two matching high-confidence observations, or three lower-confidence observations. When a creator caption spans multiple speech blocks, a strongly matching prefix/suffix at word boundaries can correct the current block without displaying the following words early. Unrelated titles and unmatched/unclear text are ignored. Acoustic text and timing are retained, and accepted caption text is cached locally for replay. The normal dictionary and playback do not wait for this background check. Frame access can fail on restricted videos, and creator captions/OCR can also be imperfect. Videos without usable on-screen text continue to use speech recognition.

Frame sampling uses short range reads, not a complete video download. The local cache is limited to 120 frame pairs. Settings can disable sampling. The separate **Save offline** button saves the complete video to Library without switching the current player.

## Trackpad and preparation progress

Two-finger horizontal trackpad gestures move to the previous or next subtitle block, including in video fullscreen. Vertical scrolling, text controls, modal panels and open word lookups are protected from subtitle navigation. A gesture triggers once; momentum does not skip multiple blocks. Physical trackpad feel may vary with system settings.

Discover's **Find more videos** fetches additional pages (up to 72 candidates per search), deduplicating results and keeping the same language, duration and conversation filters. Each page is verified progressively.

Speech preparation has a compact progress bar, also visible in video fullscreen. Loading/queued/download stages are indeterminate; recognition percentages reflect completed audio in the current task, not the entire length of a windowed audiobook. A cached ready transcript hides the bar. Audiobook look-ahead now starts after two seconds of playback, eight seconds earlier than before. Empty-subtitle polling is 350 ms instead of 650 ms.

### Speech engine comparison (2026-11-11)

The production engine remains Apple's GPU-accelerated MLX Whisper with word timestamps and overlap ownership. Turbo is recommended; Large v3 is an optional slower alternate, not a promise of better results. A persistent single speech worker reuses the loaded model and avoids concurrent large-model memory pressure on M1.

Primary references reviewed: [Apple MLX Whisper](https://github.com/ml-explore/mlx-examples/blob/main/whisper/README.md), [WhisperKit / Argmax OSS](https://github.com/argmaxinc/argmax-oss-swift), and [Kotoba Whisper v2](https://huggingface.co/kotoba-tech/kotoba-whisper-v2.0). WhisperKit provides a native Core ML alternative; Kotoba publishes Japanese accuracy/speed results. Neither is shipped as a replacement without representative local timing and subtitle-alignment evaluation. Earlier tests on the reported source rejected Kotoba because it omitted speech.

A fresh local experiment compared an 8-second first block with the existing 26-second core on the supplied public YouTube excerpt. After warming both paths, first cues took 2.92 vs 2.99 seconds, but total processing increased to 9.56 vs 5.26 seconds and wording changed. The shorter-block experiment was rejected. These are single-clip observations, not general model rankings. No speech-model weights have been retrained, and homophone errors still require source captions or checking the audio.

## Glass toolbar and vocabulary progress

The Mac study window uses a transparent title area and a floating glass toolbar. Navigation uses icons with hover tooltips, accessible names, keyboard focus and selected states: Discover, Watch, video fullscreen, Open file, Library, Words and Settings. Glass menus and lookup surfaces respect reduced transparency where supported.

**Words** now includes the latest 100 successful dictionary lookups. Repeated hover within 30 seconds does not inflate the lookup count. Open a recent entry again or save it with the bookmark button. Saved words show Learning or Known, with explicit controls to change that state. The dashboard counts saved words and those explicitly marked known; looking up a word does not establish mastery. Removing a saved word leaves its recent lookup intact.

History is local to this Mac and included in exported settings backups. Context is retained when reopening a word without a new video sentence. Automatic iCloud sync still requires signing configuration.

## Save words and send them to Anki

Open **Words** to revisit saved words or recent lookups. Save a word from its popup to keep the reading, definition and source subtitle. Use the word status controls or the 1–4 shortcuts during lookup.

With Anki Desktop running and [AnkiConnect](https://ankiweb.net/shared/info/2055492159) installed, choose **Send to Anki** on a saved word. Pick a deck and note type, review the mapped fields and optional attachment, then confirm in Immersed. The preview flags an existing note and asks before applying an update.

## Focus-first video preparation and quiet fullscreen

YouTube preparation now gives the selected video's speech tasks priority over queued background work. Unfinished downloads for a video you leave are cancelled, while recognized sections are checkpointed on disk. Opening more videos no longer returns the old three-video rejection. At most two older recognition jobs continue behind the current one; older queued jobs pause and can resume from their checkpoints when selected again.

For generated YouTube transcripts, the first section surrounds the current playhead (up to 12 seconds); remaining work is processed in bounded sections of up to 26 seconds, choosing gaps nearest the latest playhead. Partial cues are sorted by video time, and preparation percentage measures completed audio rather than assuming that a seeked-to position means earlier audio was processed. Each completed section is saved. Creator captions and complete cached transcripts still take precedence. Audio access/download and first model loading remain necessary; selecting a new video yields after the active speech section, rather than forcibly interrupting GPU inference.

Fullscreen controls fade after 1.6 seconds. Subtitles and word lookup stay interactive. Move to the bottom of the video or focus a control with the keyboard to reveal transport controls; Escape still closes lookup and exits fullscreen. Motion is reduced when the system requests it. Cue rendering reuses the active subtitle index when safe and avoids unnecessary play-button DOM writes, and the hidden study page stops its visual work while Discover is open.

## Hover dismissal and split-word reading repairs

Subtitle lookups no longer become pinned by a click. Pointer leave, leaving the web document and moving into the video close temporary lookups and resume playback only if that lookup originally paused it. Subtitle refreshes retain the hovered target until dismissal; explicit playback closes lookup, and explicit close briefly suppresses accidental reopening underneath the pointer. Manual pauses remain pauses.

The Mac checks adjacent cues around the current reading position for dictionary-confirmed words split across their boundary. For example, the reported `読` / `者` boundary becomes one readable `読者` block. This preserves every transcript character and the outer audio bounds, respects pauses and explicit clears, and does not guess missing particles or rewrite recognition errors. Repairs are cached and applied in the background. The original generated transcript remains unchanged on disk.

## General word boundaries, video-caption verification and typography

Reading repair uses a dictionary-backed morphological rule for Japanese compounds, kana vocabulary and inflected forms. It can join a lexical word split across up to four adjacent fragments, bounded to 12 seconds and 80 characters in the Mac reading view. It never inserts missing transcript characters or joins across a marked pause/clear. Cached group repairs are reapplied after subtitle refreshes, including words split over three or four cues. Names or words absent from the dictionary may remain unresolved.

Subtitle typography removes artificial button padding between Japanese tokens, uses consistent Japanese font metrics, strict line breaking and cleaner furigana. Long reading blocks align as natural paragraphs rather than widely spaced token labels; hover and keyboard lookup remain available.

Visible-caption verification now uses up to three HD source frames from a bounded 0.6-second sample. Strong OCR needs two matching readings; lower-confidence OCR requires three matches. Unmatched samples can retry at later positions, busy sampling does not consume attempts, and late responses are ignored. Comparison normalizes common spoken fillers without rewriting source text. A weaker quoted-title match additionally requires a dictionary-attested four-or-more-kanji compound, shared written characters and a matching phonetic ending. Unattested OCR such as 国成発揚 is rejected rather than used to correct 国威発揚.

The screenshot's lower-resolution frames produced 国成 at confidence 0.5. HD frames at the same source time produced the visible 国威発揚 consistently; the new matching path accepts that source text while retaining the original ASR in the local correction cache. These checks improve source-caption recovery, not model weights, and cannot guarantee correct transcription where no usable source captions exist. Creator captions can also be abbreviated or paraphrased.


### Local verification

See [development checks](../AGENTS.md) for the Mac-only test commands.

If you previously used the old checkout, remove the old tap with `brew untap Somamill/immersed`, then add the tap above. Your local library stays in the existing application data directory.

### YouTube discovery and subscriptions

Discover combines several Japanese searches per category, then spreads the first results across channels. Use Explore for topics and length filters. Use the search field for a creator’s name or a specific video.

**Discover → Subscriptions** can display your subscribed channels after Google consent in the system browser. Immersed uses the read-only YouTube scope and keeps the session in memory until you disconnect, quit, or the token expires.

For a developer or self-hosted Mac build, enable the YouTube Data API v3 in a Google Cloud project and create an OAuth client of type **Desktop app**. Configure the OAuth consent screen, including the Google account as a test user if the project is in Testing. Save the downloaded client JSON as `~/Library/Application Support/Immersed Mac/.data/youtube-oauth.json` with permissions restricted to your user. Then choose **Sign in with Google** under Discover → Subscriptions. Return to Immersed after Google confirms the connection. The OAuth client file stays local. **Open my YouTube subscriptions** opens the feed in your browser when the app has no OAuth client configured.

See [Google’s desktop OAuth guide](https://developers.google.com/identity/protocols/oauth2/native-app) and [the YouTube subscriptions API](https://developers.google.com/youtube/v3/docs/subscriptions/list).

## ABEMA Live TV

Open **Discover → ABEMA · Live TV**, or paste an official `https://abema.tv/now-on-air/...` address. On native Mac, **Open in Immersed** opens a separate experimental standard WKWebView window with no user-agent override, scripts, ad blocking or native bridge. **Open in browser** remains available if playback or login fails. ABEMA officially supports current Safari/Chrome on Mac, not this embedded environment; native playback is unverified. ABEMA controls playback, subscription, region availability and its own captions. The app does not capture or transcribe ABEMA broadcasts. **Study an authorized local media file** opens the existing local speech-engine workflow for media you have permission to process. [ABEMA supported devices](https://help.abema.tv/hc/ja/articles/360013743211) · [Availability outside Japan](https://help.abema.tv/hc/ja/articles/360013447232).
