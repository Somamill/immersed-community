# macOS reliability validation

The audit reviewed `8d11a2e25b3456f6e006430ccf4f6dfbadf78bf2`. The measured baseline was the current default branch at `a79365c2af66b661a2495cb601bb134a5d2ec104`, which already includes the merged Atlas mark. There were no open PRs at the start. The comparison used a separate baseline worktree and isolated candidate branch. The edition stayed at 0.22.13 during development.

## Measurements

Measured on a MacBook Pro `MacBookPro18,3`, Apple M1 Pro, 16 GiB RAM, arm64, macOS 27.2.1 (26B131), Node 26.13.1. The startup probe used a temporary launch home, loopback on a spare port, and APFS copy-on-write for warm dependencies/dictionary assets. It did not modify the installed app or its data. Timings are local observations, including launch and probe overhead.

| Probe | Default branch | Candidate |
| --- | ---: | ---: |
| Warm launcher to study, study script and Library API responses | 1,955 ms | 219 ms |
| Warm paired Chromium launcher to opening Library | 684 ms | 270 ms |
| Paired Chromium run, Node RSS about one second after opening Library | 889,664 KiB | 85,120 KiB |
| Idle transcript requests in a one-second quiet window | 0 | 0 |
| Transcript requests in ten seconds of visible, unchanged preparation | 28 | 5 |
| Transcript requests in ten seconds after hiding the study page | 28 | 0 |

The paired browser run started Chromium before starting the service, opened Library through the real controls, and intercepted only synthetic transcript progress and external browser traffic. It counted GET and PUT observations, excluding the one POST that started the job. Settings and media were empty. The warm RSS sample covers the Node service before any dictionary lookup, so some memory and CPU work has moved to first lookup. It does not establish peak memory, battery impact, or real subtitle accuracy.

For the offline sample the probe blocked HTTPS with a closed loopback proxy and started with warm JavaScript dependencies and missing dictionary assets. The default branch exited after 706 ms without serving the shell. The candidate served the shell at 169 ms, recorded a failed setup at 1,426 ms after launch following an explicit dictionary request, and still answered the shell request. The failure timestamp includes a one-second probe wait before requesting the setup.

For the native cold smoke, a staged arm64 ad-hoc bundle loaded the AppKit/WKWebView study shell at 1,938 ms from an empty isolated data directory. The test checked the Library API, confirmed that setup reported its resources still needed, then terminated the test host process and observed its owned server stop. The earlier app remained running on its normal port. Browser visibility tests exercise the native visibility callback with synthetic media and don't measure an AppKit window minimizing during live video.

## Reproduction and release

From the candidate checkout:

```sh
npm ci
npm ci --prefix desktop
npm run version:check
npm run test:mac:node
python3 -m unittest tests/test_mac_quality.py tests/test_mac_transcribe.py tests/test_mac_web_session.py tests/test_mac_focus.py tests/test_mac_install.py
./node_modules/.bin/playwright test --config playwright.mac.config.ts --retries=1
python3 .agent-tools/run.py requirements
```

The final run passed 71 Node tests, 17 Python tests and 164 Chromium/WebKit tests (the browser command used `--retries=1`, and all 164 passed on their first attempt). The old one-shot computed-style assertion could reproduce its detached-node race on the default branch. The updated assertion waits for the same style on the replacement element. The browser suite needs the pinned public dictionary fixtures or a compatible installed Atlas database copied into the ignored `.data` test directory. Reproduce warm/cold measurements with `/bin/sh desktop/launch.sh "$PWD" --service`, separate ports and temporary homes. A useful-shell sample waits for `/`, `/study.js`, and `/api/desktop/library`. Sample Node RSS with `ps -o rss= -p PID` after the Library opens. For paired polling use a stable synthetic response with status `processing` and count transcript requests over equal visible and hidden intervals. Keep the source pinned and identical across repetitions except for the candidate diff.

Build and package checks ran locally. An ad-hoc DMG and Homebrew source archive were built with `/bin/sh desktop/build-dmg.sh "$scratch"`. Both SHA-256 files checked, the tar archive contained the new runtime and attribution, and `hdiutil verify` passed. The staged Mach-O was arm64. A read-only mount verified the enclosed app’s identifier, development channel and code-signature integrity. That evidence is for the development package.

Native staging used `IMMERSED_APPLICATIONS_DIR="$scratch" IMMERSED_BUNDLE_RUNTIME=1 /bin/sh desktop/install-app.sh` and `codesign --verify --deep --strict "$scratch/immersed.app"`. A second native install removed a deliberately obsolete resource. Installer fixtures also exercised wrong identity, failed rename, failed final verification, signature rejection and recovery from an interrupted backup. The native smoke used the staged app binary with an isolated `IMMERSED_APP_HOME` and spare `IMMERSED_MAC_PORT`.

Release readiness is separate from these checks. The updater verifies the official repository, stable tag, exact channel asset and published SHA-256 metadata. The direct channel also requires the publisher's signed/notarized release declaration. Use `Distribution: Developer ID signed and notarized.` only after verifying the release artifact. The artifact is still subject to normal macOS signature and Gatekeeper checks. No installer runs automatically. This branch has no new Developer ID-signed/notarized artifact or release tag. Actual release staging still requires a versioned formula archive with its matching checksum, a verified signed and notarized download, and an upgrade smoke on that artifact.

## Shared subtitle navigation and Discover filters

The renderer indexes cue start times and retains overlap information for regular rendering, subtitle navigation and pause-after-subtitle. Find in subtitles searches the available transcript locally and seeks to the timestamped result. It leaves playback paused so the selected line can be reviewed.

A local Node 26.13.1 microbenchmark on Apple Silicon compared the previous linear seek/gap lookup with the indexed lookup. It used 30,000 cues across 15 synthetic hours and twelve batches of 3,000 deterministic seek and gap times. All query results matched. The median time per lookup went from 341 to 0.25 microseconds after building the index. The first indexed lookup took 2.9 ms, including setup. These figures cover cue selection. Regular playback already reuses the active cue when possible.

Discover caches the normalized provider listing for 30 seconds, independently of local filter results. The Node regression checks that concurrent duration filters use one provider listing and return distinct result sets. Language verification and its failure retry interval are covered separately.

Run `node --test tests/subtitle-playback.test.cjs tests/search.test.cjs` and `npx playwright test --config playwright.mac.config.ts --grep 'find in subtitles|Discover automatically|Discover shares length|more discovery results|Discovery fills'` for targeted coverage.

## Long-transcript search refresh

A corrected screen caption could replace a cue without changing the transcript array's identity or length. Find in subtitles therefore retained the old normalized text, even on the next keystroke. The candidate increments a search revision when text is corrected (including a deferred correction), refreshes only a live search input, and restores focus to the retained result or input. Longer normalized queries search the previous matching set; shorter or unrelated queries start again at the full index, as do changed cue arrays, lengths or revisions.

The actual Chromium renderer opened the search panel over 30,000 synthetic original Japanese cues, 200 of which contained a rare prefix. The baseline scanned 30,000 entries for each of four extending queries; the candidate scans 200 each (150× fewer inspected entries), and deliberately rescans all 30,000 for backspace and unrelated text. Both show the same 200 matches with at most 50 visible results. Nine batches timed the four input events after initial query in a paired fresh-cloud sample: median 1.625 ms per event before and 0.625 ms after. This is scoped search work, not whole-app or native responsiveness evidence. Very common prefixes can still require a broad scan.

A simulated screen-caption response changed a generated line from 猫 to 犬. The real correction handler updated the cue but the baseline search still showed no match both immediately and after typing. The candidate immediately showed the corrected line, retained it on further typing and sought the correct timestamp. The fresh-cloud repeat used the actual local renderer and stubbed language analysis/OCR only; no protected media, external provider session or user data was involved. Run `npx playwright test --config playwright.mac.config.ts tests/mac/subtitle-search.spec.ts` alongside native/browser acceptance.

## Subtitle recovery when YouTube throttles captions

The Mac service first keeps any usable original Japanese subtitle track. If automatic caption download returns an HTTP 429, it makes one bounded audio-only `yt-dlp` attempt with extractor retries disabled and sends available audio to the on-device speech recognizer. A separate sign-in verification failure does not trigger that retry. If audio is also unavailable, the player keeps its existing captions, shows the provider-specific limitation, and retries automatically with increasing delays while the video stays open. This reduces dependence on timed-text availability but cannot defeat a provider block that also prevents delivery of the video audio.

For the 1.1.1 change, run `npm run version:check`, `npm run test:mac:node`, `python3 -m unittest tests/test_mac_quality.py tests/test_mac_transcribe.py tests/test_mac_web_session.py tests/test_mac_focus.py tests/test_mac_install.py`, and `npx playwright test --config playwright.mac.config.ts`. The service fixture asserts that an HTTP 429 attempts audio once, that sign-in verification does not, and that a failed audio fallback retains the rate-limit classification. The caption review tests guard conservative text replacement and bounded cue-aligned sections. Live YouTube availability and subtitle recognition quality vary by video and account; deterministic fixtures do not establish universal provider access or accuracy.

## Long overlapping subtitle tracks

The previous prefix-end index could still inspect every expired overlay when an earlier long caption remained active. The candidate retains the ordinary path, bounds the backward scan to 16 prior cues and builds a maximum-end interval index only on demand. A subsequent search prunes entire expired ranges, preserving latest-active-cue priority and end-exclusive timing. Visible-only Netflix captions also invalidate the cache when a revisited line closes or extends without an append.

On Dot Cloud Linux (Node 24.24.0), direct calls to the public renderer's activeIndex were compared with the unchanged main implementation at `9c511b8c847468c4f271b8d3139e2cb727224c75`. The ordinary 30,000-cue track used 3,000 deterministic random times across 1.25-second spacing, including gaps. The overlap fixture used one long cue and 29,999 short overlays; its queries fell near the end after the overlays expired. All results matched. Nine batches alternated before/after order, warming each index first. First-lookups used new array identities. Median results:

| Fixture | Baseline warm µs / lookup | Candidate warm µs / lookup | Baseline first lookup ms | Candidate first lookup ms |
| --- | ---: | ---: | ---: | ---: |
| Ordinary | 0.94 | 0.87 | 1.31 | 1.29 |
| Long overlap | 100.10 | 0.41 | 0.60 | 1.94 |

The synthetic long-overlap case is roughly 246× faster in warm lookup; the first overlap lookup incurs extra index construction. This is not a native video rendering, energy or whole-app speed claim. The regression uses observable end-property reads (baseline 20,000 vs fewer than ten after the candidate warms). A 2,000-query deterministic linear-oracle test covers equal starts and seeks. Run `node --test tests/subtitle-playback.test.cjs` and the existing browser Netflix visible-only fixture plus the revisited live cue fixture.

Node regression suite passed all 83 tests when run serially. An initial parallel run passed 82/83; the unrelated server priority test timed out in that run and passed when run alone and in the serial suite. Native AppKit/WebKit playback, live provider access and signed/notarized packaging remain separate acceptance gates.

The browser fixture was prepared but could not be executed on this Linux host: its Chromium launcher had no executable, and the pinned Playwright browser download returned HTTP 403. No browser or native renderer pass is claimed for this change.
