//! Telegram TinyASR (#511) through the vendored `tinyasr` crate, in-process on
//! the CPU. One language pack stays resident per selection; every recording
//! gets a fresh streaming `Session`, which also decodes completed audio (the
//! crate's whole-file API returned empty text on some Hindi clips that the
//! session transcribed). Packs stay as Telegram's hash-checked `.gz` files and
//! are unpacked in memory at load.
use crate::{check_cancelled, native, require_file, InferenceError, Result};
use crate::{TranscriptionProgress, TranscriptionProgressSink};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::{Instant, SystemTime};
use tinyasr::{Event, Files, Models, Options, Session, Word};
use vesper_audio::{MonoPcm, ASR_SAMPLE_RATE};
use vesper_core::{AdapterKind, AppConfig, AsrModel};

/// Telegram's model repository revision pinned in models/artifacts.json.
pub(crate) const REVISION: &str = "0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239";
pub(crate) const VAD_FILE: &str = "silero_vad.onnx.gz";
/// Completed audio enters the session in 100 ms pieces, so cancellation and
/// progress are checked between them.
const FEED_SAMPLES: usize = ASR_SAMPLE_RATE as usize / 10;
/// Upper bound on an unpacked file, far above the largest pinned pack (43 MB).
const MAX_UNPACKED_BYTES: u64 = 256 * 1024 * 1024;

#[derive(PartialEq, Eq)]
pub(crate) struct RecognizerKey {
    pack: PathBuf,
    vad: PathBuf,
    // Detect replacement at the same path without hashing on each warm request.
    // Loading still performs full verification.
    stamps: [Option<(u64, SystemTime)>; 2],
}

fn stamp(path: &Path) -> Option<(u64, SystemTime)> {
    let metadata = path.metadata().ok()?;
    Some((metadata.len(), metadata.modified().ok()?))
}

/// The selected pack and voice detector for the configured language.
fn files(config: &AppConfig, root: &Path) -> Result<(PathBuf, PathBuf)> {
    let selected = vesper_models::selected(config).map_err(|e| native("TinyASR selection", e))?;
    let mut pack = None;
    let mut vad = None;
    for file in selected.into_iter().filter(|file| {
        file.role == "asr" && file.model_id.as_deref() == Some(AsrModel::TinyAsr.id())
    }) {
        if file.name == VAD_FILE {
            vad = Some(root.join(&file.relative_path));
        } else if file.languages.is_some() {
            pack = Some(root.join(&file.relative_path));
        }
    }
    match (pack, vad) {
        (Some(pack), Some(vad)) => Ok((pack, vad)),
        _ => Err(InferenceError::UnsupportedAsr(config.models.asr.id())),
    }
}

pub(crate) fn key(config: &AppConfig, root: &Path) -> Result<RecognizerKey> {
    config.validate()?;
    if config.speech_adapter().kind != AdapterKind::TinyAsr {
        return Err(InferenceError::UnsupportedAsr(config.models.asr.id()));
    }
    let (pack, vad) = files(config, root)?;
    Ok(RecognizerKey {
        stamps: [stamp(&pack), stamp(&vad)],
        pack,
        vad,
    })
}

/// The pack's code for the configured language (Hinglish uses Hindi).
pub(crate) fn runtime_language(config: &AppConfig) -> Result<&'static str> {
    config
        .language
        .code()
        .and_then(|iso| vesper_core::runtime_language_code("tinyasr", AsrModel::TinyAsr.id(), iso))
        .ok_or_else(|| {
            native(
                "TinyASR language",
                "TinyASR needs one explicit language from its packs",
            )
        })
}

fn unpack(path: &Path, cancelled: &AtomicBool) -> Result<Vec<u8>> {
    require_file(path)?;
    let file = std::fs::File::open(path).map_err(|e| native("TinyASR unpack", e))?;
    let mut bytes = Vec::new();
    flate2::read::GzDecoder::new(file)
        .take(MAX_UNPACKED_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| native("TinyASR unpack", e))?;
    if bytes.len() as u64 > MAX_UNPACKED_BYTES {
        return Err(native("TinyASR unpack", "unpacked file is too large"));
    }
    check_cancelled(cancelled)?;
    Ok(bytes)
}

pub(crate) struct Recognizer {
    models: Models,
    pub(crate) language: &'static str,
    pub(crate) load_us: u64,
    pub(crate) threads: usize,
}

impl Recognizer {
    pub(crate) fn load(config: &AppConfig, root: &Path, cancelled: &AtomicBool) -> Result<Self> {
        check_cancelled(cancelled)?;
        let key = key(config, root)?;
        let language = runtime_language(config)?;
        let started = Instant::now();
        let asr = unpack(&key.pack, cancelled)?;
        let vad = unpack(&key.vad, cancelled)?;
        let mut models = Models::load(Files {
            asr: &asr,
            vad: &vad,
        })
        .map_err(|e| native("TinyASR model load", e))?;
        drop((asr, vad));
        if !models
            .langs()
            .iter()
            .any(|code| *code == language || code.split(['-', '_']).next() == Some(language))
        {
            return Err(native(
                "TinyASR model load",
                format!("the selected pack has no '{language}' recognizer"),
            ));
        }
        let threads = crate::worker_threads().max(1) as usize;
        models.set_threads(threads);
        check_cancelled(cancelled)?;
        Ok(Self {
            models,
            language,
            load_us: started.elapsed().as_micros().min(u64::MAX as u128) as u64,
            threads,
        })
    }

    fn session(&self, config: &AppConfig) -> Result<Session<'_>> {
        let language = runtime_language(config)?;
        Session::new(&self.models, language, Options::default())
            .map_err(|e| native("TinyASR session", e))
    }

    pub(crate) fn transcribe(
        &self,
        audio: &MonoPcm,
        config: &AppConfig,
        cancelled: &AtomicBool,
        progress: &TranscriptionProgressSink,
    ) -> Result<String> {
        audio.require_sample_rate(ASR_SAMPLE_RATE)?;
        let mut session = self.session(config)?;
        let mut transcript = Transcript::default();
        let samples = audio.samples();
        let total = samples.len();
        for (index, piece) in samples.chunks(FEED_SAMPLES).enumerate() {
            check_cancelled(cancelled)?;
            transcript.apply(session.push(piece));
            progress(TranscriptionProgress {
                processed_samples: ((index + 1) * FEED_SAMPLES).min(total),
                total_samples: total,
            });
        }
        check_cancelled(cancelled)?;
        transcript.apply(session.finish());
        Ok(transcript.committed_text())
    }

    pub(crate) fn stream(&self, config: &AppConfig) -> Result<Live<'_>> {
        Ok(Live {
            session: self.session(config)?,
            converter: None,
            transcript: Transcript::default(),
            processed_samples: 0,
            updated: false,
            finished: false,
            final_sent: false,
        })
    }
}

/// Committed words plus the latest partial, as the session reports them.
#[derive(Default)]
struct Transcript {
    committed: Vec<Word>,
    partial: Vec<Word>,
}

fn join(words: &[Word]) -> String {
    let mut text = String::new();
    for word in words {
        if !text.is_empty() && !word.join {
            text.push(' ');
        }
        text.push_str(word.text.trim());
    }
    text
}

impl Transcript {
    /// Applies events in order; returns whether the visible text changed.
    fn apply(&mut self, events: Vec<Event>) -> bool {
        let mut changed = false;
        for event in events {
            match event {
                Event::Commit(words) => {
                    self.committed.extend(words);
                    self.partial.clear();
                    changed = true;
                }
                Event::Replace(words) => {
                    self.committed = words;
                    self.partial.clear();
                    changed = true;
                }
                Event::Partial { open, tail } => {
                    self.partial = open.into_iter().chain(tail).collect();
                    changed = true;
                }
                Event::Eou { .. } => {}
            }
        }
        changed
    }

    fn committed_text(&self) -> String {
        join(&self.committed)
    }

    fn visible_text(&self) -> String {
        let committed = join(&self.committed);
        let partial = join(&self.partial);
        match (committed.is_empty(), partial.is_empty()) {
            (_, true) => committed,
            (true, false) => partial,
            (false, false) => format!("{committed} {partial}"),
        }
    }
}

/// One recording's live session on the resident model.
pub(crate) struct Live<'a> {
    session: Session<'a>,
    converter: Option<vesper_audio::StreamingResampler>,
    transcript: Transcript,
    processed_samples: u64,
    updated: bool,
    finished: bool,
    final_sent: bool,
}

impl Live<'_> {
    pub(crate) fn push(&mut self, samples: &[f32], rate: u32) -> Result<()> {
        if self.finished
            || self
                .converter
                .as_ref()
                .is_some_and(|converter| converter.source_rate() != rate)
        {
            return Err(native(
                "TinyASR live audio",
                "closed session or changed sample rate",
            ));
        }
        if self.converter.is_none() {
            self.converter = Some(vesper_audio::StreamingResampler::new(rate)?);
        }
        let pcm = self
            .converter
            .as_mut()
            .expect("live converter")
            .push(samples)?;
        self.feed(&pcm);
        Ok(())
    }

    fn feed(&mut self, pcm: &[f32]) {
        if pcm.is_empty() {
            return;
        }
        self.processed_samples += pcm.len() as u64;
        let events = self.session.push(pcm);
        self.updated |= self.transcript.apply(events);
    }

    pub(crate) fn finish(&mut self) -> Result<()> {
        if self.finished {
            return Ok(());
        }
        if let Some(converter) = &mut self.converter {
            let tail = converter.finish()?;
            self.feed(&tail);
        }
        let events = self.session.finish();
        self.transcript.apply(events);
        self.finished = true;
        Ok(())
    }

    pub(crate) fn poll(&mut self) -> Result<Option<crate::adapters::LiveSnapshot>> {
        let audio_processed_seconds = self.processed_samples as f32 / ASR_SAMPLE_RATE as f32;
        if self.finished {
            if self.final_sent {
                return Ok(None);
            }
            self.final_sent = true;
            return Ok(Some(crate::adapters::LiveSnapshot {
                text: self.transcript.committed_text(),
                audio_processed_seconds,
                is_final: true,
            }));
        }
        if !std::mem::take(&mut self.updated) {
            return Ok(None);
        }
        Ok(Some(crate::adapters::LiveSnapshot {
            text: self.transcript.visible_text(),
            audio_processed_seconds,
            is_final: false,
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn word(text: &str, join: bool) -> Word {
        Word {
            text: text.into(),
            start: 0.0,
            end: 0.0,
            join,
        }
    }

    #[test]
    fn commits_accumulate_and_partials_replace_each_other() {
        let mut transcript = Transcript::default();
        assert!(transcript.apply(vec![Event::Partial {
            open: vec![word("नमस्ते", false)],
            tail: vec![word("दो", false)],
        }]));
        assert_eq!(transcript.visible_text(), "नमस्ते दो");
        assert_eq!(transcript.committed_text(), "");
        transcript.apply(vec![Event::Commit(vec![
            word("नमस्ते", false),
            word("दोस्तों।", false),
        ])]);
        transcript.apply(vec![Event::Partial {
            open: vec![],
            tail: vec![word("command", false), word("line", false)],
        }]);
        assert_eq!(transcript.visible_text(), "नमस्ते दोस्तों। command line");
        transcript.apply(vec![Event::Eou { at: 1.0, p: 0.9 }]);
        transcript.apply(vec![Event::Commit(vec![
            word("Command", false),
            word("line", false),
            word(".", true),
        ])]);
        assert_eq!(transcript.committed_text(), "नमस्ते दोस्तों। Command line.");
        assert_eq!(transcript.visible_text(), transcript.committed_text());
    }

    #[test]
    fn hinglish_runs_the_hindi_recognizer_and_english_is_rejected() {
        let mut config = AppConfig::default();
        config.models.asr = AsrModel::TinyAsr;
        config.language = vesper_core::Language::Hinglish;
        assert_eq!(runtime_language(&config).unwrap(), "hi");
        config.language = vesper_core::Language::Tamil;
        assert_eq!(runtime_language(&config).unwrap(), "ta");
        config.language = vesper_core::Language::English;
        assert!(runtime_language(&config).is_err());
    }

    #[test]
    fn missing_packs_fail_before_loading() {
        let root = tempfile::tempdir().unwrap();
        let mut config = AppConfig::default();
        config.models.asr = AsrModel::TinyAsr;
        config.language = vesper_core::Language::Hindi;
        let cancelled = AtomicBool::new(false);
        assert!(matches!(
            Recognizer::load(&config, root.path(), &cancelled),
            Err(InferenceError::MissingModel(_))
        ));
    }
}
