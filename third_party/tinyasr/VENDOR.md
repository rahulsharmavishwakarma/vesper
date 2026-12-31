# Vendored tinyasr

Unmodified source of the [tinyasr](https://github.com/dkaraush/tinyasr) crate
(Telegram TinyASR runtime) at commit
`c2e03f26442ab2e4b9e14c3919a85eede2f86d84` (29 December 2026), the first
commit published under Apache-2.0. Only the files the crate's own `include`
list packages are copied: `Cargo.toml`, `LICENSE`, `README.md`, `src/` and
`include/`. Vesper's only changes: an empty `[workspace]` table appended to
`Cargo.toml` (so the crate never joins an enclosing workspace), `rustfmt.toml`
(so `cargo fmt --all` leaves the upstream source unchanged) and this file.

Why vendored: the upstream repository keeps every model pack in its Git
history (about 1.9 GB), so a Git dependency would download that on every clean
build, and the crates.io release (0.1.0, 16 December 2026) predates the
relicence and is GPL-3.0-or-later.

To update, replace these files with `git archive <commit> Cargo.toml LICENSE
README.md src include` from the upstream repository, check the licence, update
the commit here and in `TINYASR_REVISION` (`crates/vesper-core/src/adapters.rs`),
and re-run the TinyASR checks described in `docs/offline-asr.md`.
