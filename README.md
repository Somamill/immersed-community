# immersed-community

Immersed. community edition for studying Japanese on Mac with video, audio, subtitle lookup and vocabulary tools.

[Mac downloads](https://github.com/Somamill/immersed-community/releases) · [Support](SUPPORT.md)

**Documentation:** English · [日本語](OVERVIEW.ja.md) · [Deutsch](OVERVIEW.de.md)

<p align="center"><img src="assets/icon.png" width="72" alt="Immersed app icon" /></p>
<h1 align="center">Immersed.</h1>
<p align="center"><strong>Learn Japanese from what you want to watch.</strong><br />A free, open-source Japanese immersion player. Full Mac edition and Windows/Linux previews.</p>

<p align="center">
  <a href="https://github.com/Somamill/immersed-community/releases/latest"><img src="https://img.shields.io/github/v/release/Somamill/immersed-community?style=flat-square&amp;logo=apple&amp;label=Mac%20release&amp;color=36754e" alt="Latest Mac release" /></a>
  <a href="https://github.com/Somamill/immersed-community/releases"><img src="https://img.shields.io/github/downloads/Somamill/immersed-community/total?style=flat-square&amp;logo=github&amp;label=Downloads&amp;color=36754e" alt="GitHub release downloads" /></a>
  <a href="https://github.com/Somamill/immersed-community/stargazers"><img src="https://img.shields.io/github/stars/Somamill/immersed-community?style=flat-square&amp;logo=github&amp;label=Stars&amp;color=866419" alt="GitHub stars" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/Code-MIT-476253?style=flat-square" alt="MIT code license" /></a>
</p>

<p align="center">
  <a href="https://github.com/Somamill/immersed-community/releases/latest"><strong>Download for Mac</strong></a> |
  <a href="#mac-features">Mac features</a> |
  <a href="#install-on-mac">Install guide</a> |
  <a href="#windows-and-linux-previews">Windows and Linux</a> |
  <a href="CHANGELOG.md">Changelog</a> |
  <a href="SUPPORT.md">Support</a>
</p>

<img src="docs/images/mac/watch-lookup.webp" alt="Immersed Mac app playing an original bookstore demo beside an interactive Japanese caption and the dictionary entry for 本屋" width="1600" />

Watch Japanese YouTube, study with original Netflix subtitles, or bring a video or audiobook of your own. Hover a word for its reading and meaning, replay the line, and save it with the sentence that made it click.

## Mac features

### Find Japanese worth watching

Browse conversations, podcasts, interviews, books, news and more in **Discover**. Choose a video length beside the topics, search for a creator, or paste a YouTube link. Results open in Immersed. The optional **Subscriptions** view can list your channels when a Google desktop client is configured. [YouTube search and account setup](docs/MACOS.md#youtube-discovery-and-subscriptions)

<img src="docs/images/mac/discover.webp" alt="Live Japanese YouTube videos in Discover, with topic buttons, a duration selector and the Subscriptions tab" width="1600" />

### Look up the word in the scene

Hover to pause playback and see readings, dictionary senses and available pitch accents. Immersed recognizes many inflected forms and compounds. For ambiguous words, it can rank existing senses using the surrounding Japanese. Choose an English or German Kotoba Atlas dictionary, adjust furigana and vocabulary highlighting, and keep a lookup open while you explore neighboring words. [Dictionary and context guide](docs/MACOS.md#contextual-dictionary-on-apple-silicon)

### Keep the original timing

| Where you watch | How Immersed handles subtitles |
| --- | --- |
| **YouTube** | Uses available Japanese source captions or, for media you have permission to use, local Whisper when accessible audio has no usable track. Provider restrictions trigger a cooldown; you can import your own UTF-8 SRT/WebVTT instead. |
| **ABEMA Live TV** | Discover opens official live channels, news and the timetable in an experimental native Mac browser window or your normal browser. ABEMA controls playback, regions, subscriptions and captions. No broadcast capture, downloads or automated live captions. |
| **Netflix** | Uses Netflix’s original subtitles and follows the selected track. Interactive lookup, subtitle seek and transparent fullscreen captions work with compatible playback. [Netflix compatibility](docs/MACOS.md#netflix-original-subtitles) |
| **Local video and audio** | Reads compatible embedded Japanese captions or generates them from accessible audio. Cached captions and the installed dictionary work offline. [Supported media](docs/MACOS.md#local-video-and-japanese-audiobooks) |

Use keyboard or trackpad controls to jump by subtitle, replay a line, and change playback speed. In builds with **Find in subtitles**, use the magnifier beside **Watch & read** or press `/` to search the available transcript and jump to a match. In video fullscreen, interactive Japanese text stays on the video and controls fade when idle. Hover can pause playback and resume it when you leave the lookup. [Mac controls](docs/MACOS.md#study-settings-and-mac-controls)

### Bring your audiobooks and videos

Open MP4, MOV, M4B, M4A, MP3 and other supported formats from Finder or drag a file into the app. Audiobooks show available cover art and chapters, can keep playing in the background, and reopen at your saved position. Eligible YouTube videos can be saved to the same offline library. [Local media and offline library](docs/MACOS.md#local-video-and-japanese-audiobooks)

<img src="docs/images/mac/audiobook.webp" alt="The Immersed audiobook player showing embedded cover artwork, chapter selection and Japanese reading text" width="1600" />

### Build vocabulary from real lines

Save words with the original sentence and source. Revisit recent lookups, set words to Unknown, Learning, Known or Ignored, and see an estimate of your vocabulary coverage for the material you’re watching. Preview cards before sending them to Anki Desktop through AnkiConnect. [Vocabulary and Anki guide](docs/MACOS.md#save-words-and-send-them-to-anki)

**Make it yours.** Set the completed JLPT level, choose the Atlas dictionary language, and export your settings and saved words to a local backup. Dictionary and app updates have separate controls.

<img src="docs/images/mac/settings.webp" alt="Immersed Settings showing Kotoba Atlas, local setup, app updates and the dictionary language selector" width="1600" />

### What happens automatically

- **Captions appear around the playhead first.** Immersed prioritizes the active video or audiobook section, prepares more as you go, and reuses completed captions.
- **Japanese stays readable.** Dictionary-backed reading repairs can rejoin a word that was split across subtitle blocks. Furigana and highlights follow your settings and vocabulary.
- **Your place is saved.** Reopen local media at the stored position and speed, with audiobook chapters and lookup history available.
- **Setup runs as you use the app.** Dictionary data and speech models download on demand. Settings shows setup progress and provides retries. Media processing and vocabulary storage stay on the Mac.

<sub>Mac interface captured from the public 0.22.15 release. Bookstore media is an original demo with an AI-generated still; Discover shows live YouTube results. Screens are framed for display. <a href="docs/SCREENSHOTS.md">Screenshot details</a></sub>

## Install on Mac

**[Download the latest Apple Silicon DMG](https://github.com/Somamill/immersed-community/releases/latest).** Open it, drag **immersed.** into Applications, and open it from Applications. The download is signed and notarized, includes its runtime tools, and opens on macOS 13.5 or later. First-time dictionary and model downloads need internet access.

<details>
<summary>Install or update with Homebrew</summary>

```sh
brew tap Somamill/immersed-community https://github.com/Somamill/immersed-community.git
brew install Somamill/immersed-community/immersed-mac
immersed-mac
```

To update a stable install, run `brew update` and `brew upgrade Somamill/immersed-community/immersed-mac`. The [Mac guide](docs/MACOS.md#install-and-launch) covers updating a direct download, older taps and HEAD installs.

</details>

## Windows and Linux previews

[Download the Windows 11 or Linux x64 archive](https://github.com/Somamill/immersed-community/releases/latest). Extract and open the portable app. [Setup and platform differences](docs/WINDOWS-LINUX.md) lists the local tools for importing media, dictionary setup and CPU speech recognition.

## iPhone and iPad

**[narai. on the App Store](https://apps.apple.com/us/app/immersed-learn-japanese/id6834110293)** is the separate iPhone and iPad edition for video and subtitle files you bring.

## Project and support

[Mac guide](docs/MACOS.md) · [Dictionary data](docs/DICTIONARY.md) · [Subtitle quality](docs/SUBTITLE_QUALITY.md) · [Development](AGENTS.md) · [Privacy](PRIVACY.md) · [Credits](THIRD_PARTY.md)

Questions, ideas and bug reports are welcome. [Email Max](mailto:max@miller-max.com?subject=Immersed%20feedback) to open a draft, or [open a GitHub issue](https://github.com/Somamill/immersed-community/issues/new/choose).

[Support Max on Ko-fi](https://ko-fi.com/somamill) · [Max’s dot. profile on Reddit](https://www.reddit.com/user/dot-app/)

© 2027 Max Miller
