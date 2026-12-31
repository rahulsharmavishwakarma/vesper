# ADR-0027: Add Telegram TinyASR as a small CPU engine for Indian languages

Status: Accepted
Date: 2026-12-31
Related: [#511](https://github.com/rahulsharmavishwakarma/vesper/issues/511)

## Context and approval

Vesper offered no speech model for Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi or Urdu, and
these languages were missing from the language list. Hinglish had no picker value. The only qualified Hindi model,
Nemotron 3.5 Streaming, needs about 1 GB of memory.

Telegram's [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) ships INT4 Zipformer packs of 30–40 MB that each
cover a few languages, with a pure-Rust runtime and an Apache-2.0 licence for code and models. A standalone screen on
Vesper's FLEURS manifests ([record](../validation/tinyasr-2026-12-31.md)) found it clearly behind Vesper's models in
English and European languages and level with Nemotron in Hindi word accuracy at a fifth of the memory. The owner chose
to rely on Telegram's published figures for the languages Vesper cannot test yet, and approved the proposal in #511 on
31 December 2026.

## Decision

- **Engine:** a `TinyAsr` adapter runs the `tinyasr` crate in-process on the CPU, with resident weights and native
  streaming. The crate is vendored unchanged in `third_party/tinyasr` at `c2e03f26` (the first Apache-2.0 commit):
  the upstream repository keeps every pack in Git history (about 1.9 GB), and the crates.io 0.1.0 release is still
  GPL-3.0. [VENDOR.md](../../third_party/tinyasr/VENDOR.md) records the procedure.
- **One session API for everything:** each recording gets a fresh streaming `Session` on the resident pack. Live
  dictation shows committed words plus the current partial; completed audio and imported files feed the same session
  in 100 ms pieces. The crate's whole-file API is not used, because it returned empty text on some Hindi clips that
  the session transcribed.
- **Per-language downloads:** each pack is its own pinned artifact (`models/artifacts.json`, TelegramMessenger/TinyASR
  `0b8ad96`) with a `languages` list. The installer selects a language-scoped file only when the configured language is
  in its list, so only one pack plus the 2 MB Silero voice detector is ever needed. Packs stay as Telegram's
  hash-checked `.gz` files and are unpacked in memory at load.
- **Languages:** ten values are added to `Language` (`bn`, `gu`, `kn`, `ml`, `mr`, `pa`, `ta`, `te`, `ur` and
  `hinglish`); values are only added, never renamed. TinyASR declares exactly these plus Hindi. Hinglish runs the
  Hindi recognizer, which already writes English words in Latin script inside Hindi speech.
- **Scope:** English and European packs are not offered. Automatic language detection (`tinylid`) is deferred: the app
  uses one transcription language at a time. TinyASR is never a default; the recommendation ranking shows it as
  _Not tested by Vesper_ with Telegram's figure until an app-path run exists for a language.

## Consequences

- A small, CPU-only option leaves the GPU to the writer and covers languages Vesper could not serve before.
- Hindi output mixes scripts for English loanwords, which some users want and others do not.
- The nine newly covered languages ship on publisher evidence only. Where Vesper measured, Telegram's figures were
  optimistic (Hindi 10.4% claimed, 14.7% measured).
- The vendored crate must be updated by hand; its tests and the TinyASR validation checks repeat on every update.
