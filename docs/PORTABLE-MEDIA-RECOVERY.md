# Portable local-media recovery — 2027-01-01

Scope: community desktop local service, shared by the direct Mac app and Windows/Linux previews. Based on main `9c511b8c847468c4f271b8d3139e2cb727224c75`, package version 1.1.1. This is an unreleased fix; no Store, provider, native package or release changes.

## Real local loopback reproduction

`tests/portable-media-recovery.test.cjs` starts the actual `desktop/server.cjs` with the portable channel and a fresh disposable data root. It imports a generated, original one-second PCM silent WAV through the local request-header-gated route (FFprobe), saves playback progress, then exercises the actual media route using full GET, HEAD and byte ranges. No external media or network provider, credentials, speech downloads, user data, or third-party recordings enter the test.

The previous media handler called stat by path, sent headers before discovering an empty/nonregular file, and opened the file by path a second time. On the Linux host the observed baseline returned:

| Owned file state | HEAD | GET | Range GET |
| --- | --- | --- | --- |
| Empty | 200 | Connection error | 416 |
| Missing | 400 | 400, raw filesystem error (148-byte synthetic response) | 400, raw filesystem error |
| Directory | 200 | Connection error | Connection error |

The candidate checks a regular, nonempty owned file, verifies an opened file descriptor before media headers, and reads ranges from that same descriptor. A known manifest entry with unavailable local bytes returns **410 with zero-length body**, not a raw path or a misleading successful read. An unknown library ID remains 404. HEAD and rejected range paths release the descriptor; the actual range stream takes ownership on successful reads. Existing range semantics, manifest and recorded progress remain unchanged. A local symlink replacement is rejected; this is not a claim of complete filesystem sandboxing or native Windows race coverage.

The actual candidate returned 410/empty for all twelve Linux combinations (empty, missing, directory, synthetic symlink × HEAD, GET, range). Full and partial bytes, suffix ranges, valid HEAD and unsatisfiable 416 remained correct. A restored exact synthetic file became playable without altering its library manifest; saved 0.4-second position and 1.25× speed were retained. Repeated HEAD/416 requests did not grow the Linux process descriptor count beyond test tolerance. Service health remained available.

## Local commands

```sh
node --test tests/portable-media-recovery.test.cjs
node --test tests/mac-media.test.cjs tests/transcript-windows.test.cjs tests/portable-media-recovery.test.cjs
npm run version:check
```

The new regression is also in the existing `test:mac:node` command. All 15 tests across the three listed Node test files passed (no skips); the actual version check passed for 1.1.1, and the updated media module syntax checked. Linux Node 24 and local FFmpeg/FFprobe only; actual signed Mac AppKit/WebKit and graphical Windows/Linux portable Electron package/player checks and the complete all-module suite remain pending. Native warning/UI behavior is not changed by this endpoint-level fix; if a recorded file is unavailable, restore its bytes or reimport your original local media. There is no automatic deletion, content fetch, recovery download, provider limit bypass or version publication.
