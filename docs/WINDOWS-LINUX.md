# Windows and Linux portable previews

From the [v1.1.0 preview release](https://github.com/Somamill/immersed-community/releases/tag/v1.1.0), choose the Windows or Linux archive for your x64 computer and verify its accompanying SHA-256. The newer v1.1.1 release is Mac-only; development package candidates are not published downloads. Keep the extracted files together. The previews include a native application window, Chromium and the local study service.

## Windows 11 x64

1. Use **Extract All** on the ZIP.
2. Open `Immersed.exe` from the extracted folder. The preview has no Windows Authenticode signature.

## Linux x64

1. Extract the `.tar.gz` archive.
2. Open a terminal in the extracted folder and run `./immersed` as a normal user. The build needs a graphical Linux desktop with the standard GTK, NSS and ALSA runtime libraries and Chromium's sandbox support. Linux smoke tests ran in an Ubuntu 24.04 x64 environment.

## Local tools

Install [FFmpeg and ffprobe](https://ffmpeg.org/download.html) to import media. Install [Python 3.13](https://www.python.org/downloads/) to prepare the dictionary and CPU Whisper. The portable app looks for `python` on Windows and `python3` on Linux. On Linux, install your distribution's separate Python venv package if it has one. Install an up-to-date [yt-dlp](https://github.com/yt-dlp/yt-dlp#installation) for audio extraction, offline downloads and search fallback. Make these programs available on your PATH and restart Immersed after installation. The setup panel shows progress on first use.

The previews use the same Discover, compatible YouTube embeds, local player, chapter support, dictionary and Words screens. The inline ABEMA player is a Mac feature. The player can import authorized UTF-8 SRT/WebVTT captions for YouTube, and respects provider cooldowns. The ABEMA site retains control over playback and region restrictions; the app does not record or transcribe broadcasts. Caption generation uses CPU Whisper on x64. Netflix integration, video-frame caption reading, and the MLX context model are features of the Mac release. Updates are downloaded manually from GitHub. Existing data stays in the platform's Immersed user-data folder when you replace the extracted app.

The shared study interface supports searching available subtitles in builds with **Find in subtitles**. Press `/` in the study view and pick a result to seek to it.

Downloaded media, subtitles, dictionaries and learning data are kept on your computer. Provider restrictions still apply to online video.


## Build and verify portable candidates

Build from a checked-out repository with Node 24+, npm, curl, unzip, rsync, zip, tar and shasum:
```sh
sh desktop/portable/build.sh ./dist linux
sh desktop/portable/build.sh ./dist win32
(cd dist && sha256sum -c immersed-1.1.1-linux-x64.tar.gz.sha256)
(cd dist && sha256sum -c immersed-1.1.1-windows-x64.zip.sha256 && unzip -tq immersed-1.1.1-windows-x64.zip)
```
The script pins Electron v45.5.0 and verifies its official runtime ZIP before installation: Linux x64 SHA-256 `36b44cd0c3d355ee74557bea2353e4539f96e1a09733a52a052bd093134a6142`; Windows x64 SHA-256 `20155c8b8aa5b1f575f3757bdf21490e0bac2f19a65a26ce9ba99bcf9f2c69bd`. It runs `npm ci --ignore-scripts` for the packaged runtime. Archive digests depend on packaging metadata; compare each output to its own generated checksum.

For Linux package smoke testing, extract the archive, install FFmpeg/ffprobe and the repository's pinned test dependencies with `npm ci --ignore-scripts`, then run the local test with an available Chromium binary:
```sh
node scripts/smoke-portable-package.cjs /path/to/immersed /path/to/chromium
```
The test runs the packaged Electron executable as its Node service, generates original synthetic VP9/WebVTT media through FFmpeg, exercises file import, original captions, library/progress, range reads, SRT/VTT import and provider cooldown, then drives the actual packaged renderer with a separate Chromium browser for playback, keyboard search/seek and the ABEMA category. External browser requests are intercepted; this is not a native Electron window test.

### Candidate verification record (source `1b34df6808207135dee33ce9a78d4c96809e9539`)

- Linux x64 candidate: 148,976,660 bytes, SHA-256 `1e7329eb09079fe46253c2ab19374f87350608aef1da82967241d7decb8f0a18`. ELF64 native executable and dependency resolution verified; packaged Electron Node v24.22.3 service and packaged Chromium renderer smoke passed. Actual Electron GUI launch attempted with normal security: isolated runner denied Chromium ProcessSingleton and Xorg local socket creation. Full Linux native window, dictionary pack and CPU Whisper recognition remain unverified.
- Windows x64 candidate: 184,377,152 bytes, SHA-256 `774e86e15aba8cd15eb1416059df8a63ce0c266eb8fbce4a1091198a917ba965`. Complete ZIP integrity pass, PE x86-64 executable and exact shared source/lockfile/runtime package match checked. No Windows device execution.
- Candidate archives are not published releases. Actual ABEMA playback or provider access was not tested, and no protected content was fetched.
