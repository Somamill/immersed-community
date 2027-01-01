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

The previews use the same Discover, compatible YouTube embeds, local player, chapter support, dictionary and Words screens. Caption generation uses CPU Whisper on x64. Netflix integration, video-frame caption reading, and the MLX context model are features of the Mac release. Updates are downloaded manually from GitHub. Existing data stays in the platform's Immersed user-data folder when you replace the extracted app.

The shared study interface supports searching available subtitles in builds with **Find in subtitles**. Press `/` in the study view and pick a result to seek to it.

Downloaded media, subtitles, dictionaries and learning data are kept on your computer. Provider restrictions still apply to online video.
