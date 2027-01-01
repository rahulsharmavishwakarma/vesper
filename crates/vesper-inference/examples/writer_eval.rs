//! Run a built-in writing model over a prompt set through the app path (#474):
//! the resident `InferenceManager` writer with its prompt, prefix cache, time
//! limits and meaning check. A rejected rewrite keeps the input, as the app does.
//!
//! cargo run --release -p vesper-inference --example writer_eval -- \
//!   MODEL_ROOT PROMPTS.jsonl OUTPUT.jsonl --writer quill|qwen \
//!   [--quantization q4_0|q8_0] [--backend cpu|auto] [--limit N]
//!
//! PROMPTS.jsonl rows need `id`, `preset` (minimal|balanced) and `input`.
//! Optional personalization per row: `intent` (verbatim|note|message|technical),
//! `automaticWriting` (bool) and `vocabulary` ([{phrase, aliases?, context?}]).
//! Optional checks on the final text (case-insensitive substrings): `mustContain`
//! (each item a string or a list of acceptable alternatives) and `mustNotContain`.
//! OUTPUT.jsonl gets one row per prompt: `id`, `output` (the writer's text),
//! `final` (after the app's exact spelling replacement), `missing`, `unwanted`,
//! `error`, `ms` and the first pass's timings. An existing OUTPUT is resumed:
//! finished ids are skipped.
//! Run it under `/usr/bin/time -l` for peak resident memory.

use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs::{File, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::Instant;
use vesper_core::{
    AppConfig, AsrModel, CleanupPreset, ComputeBackend, Language, OutputIntent,
    PersonalizationProfile, RewriteModel, RewriteQuantization, VocabularyEntry,
};
use vesper_inference::InferenceManager;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let usage = "usage: writer_eval MODEL_ROOT PROMPTS.jsonl OUTPUT.jsonl --writer quill|qwen [--quantization q4_0|q8_0] [--backend cpu|auto] [--limit N]";
    if args.len() < 3 {
        return Err(usage.into());
    }
    let (root, prompts, output) = (
        PathBuf::from(&args[0]),
        PathBuf::from(&args[1]),
        PathBuf::from(&args[2]),
    );
    let flag = |name: &str| {
        args.iter()
            .position(|a| a == name)
            .and_then(|i| args.get(i + 1))
            .map(String::as_str)
    };
    let mut config = AppConfig {
        cleanup_enabled: true,
        language: Language::Auto,
        ..Default::default()
    };
    // Only the writer runs here, but the app validates the whole configuration:
    // pair automatic language with a speech model that supports it.
    config.models.asr = AsrModel::ParakeetTdt06bV3;
    config.models.rewriter = match flag("--writer") {
        Some("quill") => RewriteModel::VesperQuill08b,
        Some("qwen") => RewriteModel::Qwen35_08b,
        _ => return Err(usage.into()),
    };
    config.rewrite_quantization = match flag("--quantization").unwrap_or("q4_0") {
        "q4_0" => RewriteQuantization::Q4_0,
        "q8_0" => RewriteQuantization::Q8_0,
        _ => return Err(usage.into()),
    };
    config.compute_backend = match flag("--backend").unwrap_or("auto") {
        "cpu" => ComputeBackend::Cpu,
        "auto" => ComputeBackend::Auto,
        _ => return Err(usage.into()),
    };
    let limit = flag("--limit").map(str::parse::<usize>).transpose()?;

    let done: HashSet<String> = File::open(&output)
        .map(|file| {
            BufReader::new(file)
                .lines()
                .map_while(Result::ok)
                .filter_map(|line| serde_json::from_str::<Value>(&line).ok())
                .filter_map(|row| row["id"].as_str().map(str::to_owned))
                .collect()
        })
        .unwrap_or_default();
    let mut out = OpenOptions::new().create(true).append(true).open(&output)?;
    let manager = InferenceManager::new()?;
    let started = Instant::now();
    let (mut ran, mut rejected) = (0usize, 0usize);
    for (index, line) in BufReader::new(File::open(&prompts)?).lines().enumerate() {
        if limit.is_some_and(|limit| index >= limit) {
            break;
        }
        let row: Value = serde_json::from_str(&line?)?;
        let id = row["id"].as_str().ok_or("prompt without id")?.to_owned();
        if done.contains(&id) {
            continue;
        }
        let input = row["input"].as_str().ok_or("prompt without input")?;
        config.cleanup_preset = match row["preset"].as_str() {
            Some("balanced") => CleanupPreset::Balanced,
            _ => CleanupPreset::Minimal,
        };
        let profile = profile_for(&row)?;
        let operation = format!("writer-eval-{index}");
        let call = Instant::now();
        let result = manager.rewrite_personalized(
            input,
            &config,
            &root,
            &operation,
            Arc::new(AtomicBool::new(false)),
            &profile,
        );
        let ms = call.elapsed().as_secs_f64() * 1000.0;
        let metrics = &manager.execution_evidence(&operation)["rewriter"]["metrics"];
        let passes = metrics["passes"].as_array().cloned().unwrap_or_default();
        let first = passes.first().cloned().unwrap_or(Value::Null);
        let (text, error) = match result {
            Ok(text) => (text, None),
            Err(error) => {
                rejected += 1;
                (input.to_owned(), Some(error.to_string()))
            }
        };
        // The app applies saved spellings to the writer's text afterwards.
        let final_text = profile.personalize(&text, config.language).text;
        let (missing, unwanted) = checks(&row, &final_text);
        let record = json!({
            "id": id,
            "output": text,
            "final": final_text,
            "missing": missing,
            "unwanted": unwanted,
            "error": error,
            "ms": ms,
            "passes": passes.len(),
            "firstTokenMs": first["firstTokenUs"].as_f64().map(|us| us / 1000.0),
            "prefixHit": first["prefixHit"],
            "promptTokens": first["promptTokens"],
            "generatedTokens": passes.iter().filter_map(|p| p["generatedTokens"].as_u64()).sum::<u64>(),
            "formattingRecovery": metrics["formattingRecovery"],
        });
        writeln!(out, "{record}")?;
        ran += 1;
        if ran % 250 == 0 {
            eprintln!(
                "{ran} rewritten, {rejected} kept raw, {:.0} s",
                started.elapsed().as_secs_f64()
            );
        }
    }
    eprintln!(
        "{}",
        json!({"rewritten": ran, "keptRaw": rejected, "seconds": started.elapsed().as_secs_f64(),
               "writer": config.models.rewriter.id(), "quantization": config.rewrite_quantization,
               "backend": config.compute_backend, "evidence": manager.latest_execution_evidence()["rewriter"]["initializedProvider"]})
    );
    Ok(())
}

/// The row's personalization: an explicit output form, automatic writing and
/// spellings. An empty row gives the default profile used by the #474 runs.
fn profile_for(row: &Value) -> Result<PersonalizationProfile, Box<dyn std::error::Error>> {
    let mut profile = PersonalizationProfile::default();
    if let Some(intent) = row.get("intent") {
        profile.output_intent = serde_json::from_value::<OutputIntent>(intent.clone())?;
    }
    profile.automatic_writing = row["automaticWriting"].as_bool().unwrap_or(false);
    for (index, word) in row["vocabulary"]
        .as_array()
        .into_iter()
        .flatten()
        .enumerate()
    {
        profile.vocabulary.push(VocabularyEntry {
            id: format!("v{index}"),
            phrase: word["phrase"]
                .as_str()
                .ok_or("vocabulary without phrase")?
                .into(),
            language: Language::Auto,
            context: word["context"].as_str().unwrap_or_default().into(),
            enabled: true,
            aliases: word["aliases"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|alias| alias.as_str().map(str::to_owned))
                .collect(),
            confirmed: true,
            ..Default::default()
        });
    }
    profile.validate()?;
    Ok(profile)
}

/// Case-insensitive substring checks: required items (any alternative in a
/// list counts) that are missing, and forbidden strings that appear.
fn checks(row: &Value, text: &str) -> (Vec<Value>, Vec<Value>) {
    let text = text.to_lowercase();
    let has = |needle: &Value| {
        needle
            .as_str()
            .is_some_and(|needle| text.contains(&needle.to_lowercase()))
    };
    let missing = row["mustContain"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|item| match item.as_array() {
            Some(any) => !any.iter().any(has),
            None => !has(item),
        })
        .cloned()
        .collect();
    let unwanted = row["mustNotContain"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|item| has(item))
        .cloned()
        .collect();
    (missing, unwanted)
}
