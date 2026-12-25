//! Run a built-in writing model over a prompt set through the app path (#474):
//! the resident `InferenceManager` writer with its prompt, prefix cache, time
//! limits and meaning check. A rejected rewrite keeps the input, as the app does.
//!
//! cargo run --release -p vesper-inference --example writer_eval -- \
//!   MODEL_ROOT PROMPTS.jsonl OUTPUT.jsonl --writer quill|qwen \
//!   [--quantization q4_0|q8_0] [--backend cpu|auto] [--limit N]
//!
//! PROMPTS.jsonl rows need `id`, `preset` (minimal|balanced) and `input`.
//! OUTPUT.jsonl gets one row per prompt: `id`, `output`, `error`, `ms` and the
//! first pass's timings. An existing OUTPUT is resumed: finished ids are skipped.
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
    AppConfig, AsrModel, CleanupPreset, ComputeBackend, Language, PersonalizationProfile,
    RewriteModel, RewriteQuantization,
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
    let profile = PersonalizationProfile::default();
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
        let record = json!({
            "id": id,
            "output": text,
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
