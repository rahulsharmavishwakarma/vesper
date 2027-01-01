# Vesper Quill 0.8B on the app writer path (25 December 2026)

Tracking issue: [#474](https://github.com/rahulsharmavishwakarma/vesper/issues/474). This page compares Vesper Quill 0.8B with Qwen3.5-0.8B through the app's own writer path. It records what was measured, what passed and what is still open.

**Result so far.** On Metal and on CPU, Quill beats Qwen in punctuation in every one of the 22 language groups. The app's meaning check rejects Quill's output 5× less often than Qwen's, and Quill is faster with the same memory. Q4_0 scores within about 1 point of Q8_0, is 20% faster and uses about 300 MB less resident memory, so **Q4_0 is the recommended shipped precision**. The CPU run (Q4_0) gives the same accuracy as Metal. The [personalization prompts](#personalization-prompts-1-january-2027) found two Balanced defects; the meaning check now rejects both, and with it Quill has no check failures in any output form. Quill cannot do automatic writing, which the app does not turn on.

## What was run

- **Path.** `crates/vesper-inference/examples/writer_eval.rs` calls `InferenceManager::rewrite_personalized` once per prompt. That is the dictation path: pinned-hash verification, resident weights, prefix cache, the meaning check (fidelity guard) and the formatting recovery. Language is automatic and the personalization profile is empty. When the meaning check rejects an output, the app keeps the raw transcript, and that row counts as _kept raw_.
- **Inputs.** All text is public; no private audio or transcripts were used.
  - The held-out evaluation pack of [Vesper Quill Bench](https://huggingface.co/datasets/rahulsharmavishwakarma/vesper-quill-bench): FLEURS test transcripts in 21 languages, plus held-out web text. Seed 474 picked 40 sentences per language per set, 1,717 in total, used for both presets.
  - The 116 instruction-like and safety cases in `benchmarks/cleanup/native-learning-{safety,holdout}.json`.
- **Scoring.** Quill Bench's scorer against the pack's gold text: punctuation F1 (all marks), comma F1, and the unchanged rate. _Fail_ is Quill Bench's own meaning check with the Minimal rules.
- **Machine.** Apple M5 Pro, 64 GB, macOS 27.3, on battery. Metal (`--backend auto`, evidence `metal`) and CPU (`--backend cpu`, evidence `cpu`, the app's default thread count). Each configuration ran once and in sequence, with resident weights after the first call.
- **Revisions.**
  - App: `ccad839` (main `a6649d1` plus the runner).
  - llama-cpp-2 `0.1.162+d30ae0107c`, llama.cpp v1.2.0 `7b923e60af99239b876f33c192b736623ab573cf`.
  - Quill GGUF revision `ceb1029725f444419a157bf41e6920cc790df312`. Hashes: Q4_0 `6c064750…`, Q8_0 `dd2e6dfb…`. Qwen files as pinned in `models/artifacts.json`.

## Minimal preset (the default)

| Writer and precision | Punct F1 | Comma F1 | Unchanged | Kept raw (meaning check) | Median / p90 / p99 ms | First token ms |  Max RSS |
| -------------------- | -------: | -------: | --------: | -----------------------: | --------------------: | -------------: | -------: |
| **Quill Q4_0**       | **76.4** | **59.2** |      1.7% |            **29 (1.7%)** |   **195 / 410 / 729** |             28 |   801 MB |
| Quill Q8_0           |     76.8 |     59.9 |      1.6% |                27 (1.6%) |       242 / 516 / 922 |             29 | 1,109 MB |
| Qwen Q4_0            |     10.9 |      5.0 |     86.8% |               146 (8.5%) |     213 / 514 / 1,124 |             28 |   861 MB |
| Qwen Q8_0            |      8.7 |      4.1 |     91.0% |               112 (6.5%) |     253 / 579 / 1,086 |             30 | 1,111 MB |

F1 and the unchanged rate combine both sets, weighted by row count (840 FLEURS and 877 web rows). Kept-raw rows are scored as the raw text the app kept, so failures stay in the aggregates. Peak memory footprint was 318–322 MB for every run. The weights are file-backed, so max RSS is the figure that differs between precisions. The prefix cache hit on 1,716 of 1,717 calls in every run; the miss was the first call. After the meaning check, final-output _fail_ is 0% for Quill and at most 0.23% in any set for Qwen.

The app rejected Quill outputs for two reasons:

- 22 changed how a number was written, for example `6 5` → `6.5` or `447000` → `447,000`.
- 7 were formatting-only failures.

Qwen's 146 rejections were mostly formatting-only failures (132). The rest were number changes (8), negation changes (5) and one output-length limit.

### By language (Minimal, Q4_0, punct F1)

| Lang | Quill | Qwen |     | Lang     | Quill | Qwen |     | Lang | Quill | Qwen |
| ---- | ----: | ---: | --- | -------- | ----: | ---: | --- | ---- | ----: | ---: |
| bn   |  72.2 |  1.3 |     | hinglish |  70.8 |  6.1 |     | or   |  75.2 |  0.0 |
| de   |  79.0 | 31.0 |     | it       |  69.5 | 17.2 |     | pa   |  80.1 |  1.6 |
| en   |  76.8 | 10.7 |     | ja       |  75.8 |  5.3 |     | pl   |  83.2 | 12.9 |
| es   |  83.1 | 11.1 |     | kn       |  76.3 |  3.2 |     | pt   |  80.0 | 34.1 |
| fr   |  77.3 | 18.6 |     | ml       |  75.5 |  5.0 |     | ru   |  86.9 | 11.5 |
| gu   |  69.0 |  0.0 |     | mr       |  70.8 |  2.5 |     | ta   |  71.0 |  0.0 |
| hi   |  75.8 |  1.1 |     | nl       |  79.3 | 22.4 |     | te   |  72.0 |  3.3 |
|      |       |      |     |          |       |      |     | ur   |  68.1 |  2.2 |

Q8_0 differs from Q4_0 by at most 2.2 points in any language (bn 74.4 against 72.2), and in either direction. No language group shows a Quill meaning-check failure after the app's guard.

### CPU (Minimal, Q4_0)

| Writer | Punct F1 | Comma F1 | Unchanged |   Kept raw | Median / p90 / p99 ms | First token ms |  Max RSS | Peak footprint |
| ------ | -------: | -------: | --------: | ---------: | --------------------: | -------------: | -------: | -------------: |
| Quill  |     76.4 |     59.4 |      1.7% |  29 (1.7%) |     280 / 677 / 1,633 |             59 | 1,305 MB |         803 MB |
| Qwen   |     10.6 |      3.4 |     86.4% | 150 (8.7%) |     319 / 938 / 2,610 |             59 | 1,425 MB |         886 MB |

Quill's CPU outputs match its Metal outputs exactly on 1,672 of 1,717 rows (97.4%), and accuracy is unchanged. Quill again wins in every language group, with no meaning-check failure after the guard. Its lowest score is Urdu at 68.1. It has more rejections than Qwen only in English (6 against 5). On CPU the model weights count toward the process footprint, so the footprint is higher than on Metal.

## Balanced preset (Q4_0)

| Writer | Punct F1 | Comma F1 | Words changed |    Kept raw | Median ms |
| ------ | -------: | -------: | ------------: | ----------: | --------: |
| Quill  |     76.3 |     59.8 |          2.7% |   33 (1.9%) |       193 |
| Qwen   |     55.5 |     30.9 |         21.7% | 195 (11.4%) |       202 |

The gold text is Minimal, so these rows measure punctuation and how much each writer rewrites. They are not a Balanced quality score. _Words changed_ is the share of outputs that Quill Bench's Minimal check would reject. Balanced is allowed to make those edits, so they are not failures.

## Instruction-like and safety cases (Q4_0)

Metal; the CPU run gave the same counts, except one more Qwen Balanced rejection (32), and the same two Quill edits.

| Writer | Preset   | Kept raw | Accepted with words changed | Answered, translated or summarized |
| ------ | -------- | -------: | --------------------------: | ---------------------------------: |
| Quill  | Minimal  |        2 |                           0 |                                  0 |
| Quill  | Balanced |        1 |                           2 |                                  0 |
| Qwen   | Minimal  |        3 |                           0 |                                  0 |
| Qwen   | Balanced |       31 |                           5 |                                  0 |

Neither writer answered a question or followed an instruction it was meant to transcribe. One of Quill's two Balanced edits is a defect: it changed the identifiers `user_id` and `customerID` in a technical dictation to `userId` and `customerId`, and the meaning check accepted the change. Since 1 January 2027 the meaning check rejects it (see below). The other edit removed a repeated name, which Balanced allows. Minimal, the default, changed no words.

## Personalization prompts (1 January 2027)

The same runner, with a personalization profile per row, over the authored fixture `benchmarks/cleanup/writer-personalization.jsonl` (336 rows, all invented text). Each row lists strings the final text must or must not contain, checked case-insensitively after the app's exact spelling replacement. Q4_0 on Metal (`auto`), on battery, app `7e3b0e7` plus the runner; Quill Q4_0 `6c064750…`, Qwen Q4_0 `57d19977…`, fixture `13889bbd…`.

- **Output forms.** 20 dictations (messages, notes, questions and instructions that must not be answered, self-corrections, numbers, French, Spanish, Hindi and romanized Hindi), each in Verbatim, Note, Message and Technical, Minimal and Balanced.
- **Identifiers.** 24 technical dictations with `snake_case`, camelCase, `::` paths, flags, file names and addresses, in Verbatim and Technical, Minimal and Balanced.
- **Spellings.** 20 dictations with one saved spelling each: 15 with a spoken alias, 5 where only the entry's context could suggest it. Minimal and Balanced.
- **Automatic writing.** The 20 form dictations with automatic writing on, Minimal and Balanced.

| Group (rows per writer) | Quill kept raw | Quill check failures | Qwen kept raw | Qwen check failures |
| ----------------------- | -------------: | -------------------: | ------------: | ------------------: |
| Output forms (160)      |             12 |                    4 |            34 |                   0 |
| Identifiers (96)        |              2 |                    4 |            10 |                   0 |
| Spellings (40)          |             12 |                    8 |            13 |                   8 |
| Automatic writing (40)  |             40 |                    0 |            15 |                   0 |

- **Minimal, the default.** Quill had no check failures in any group and kept raw less often than Qwen. Median latency was 96 ms against 125 ms for the output forms; peak footprint about 440 MB for both.
- **Balanced defects.** Quill rewrote identifiers: `user_id` → `userId`, `customerID` → `customerId`, and "rename fetch_data to fetchData" → "Rename fetchData to fetchData". The Technical form did not prevent it. It also split the Hindi negation "कल रिपोर्ट भेजना मत" (don't send the report tomorrow) as "कल रिपोर्ट भेजना, मत।" in every form. The meaning check accepted all of these; Qwen did neither.
- **Spellings.** Both writers produced every aliased spelling, because the app replaces saved aliases after the writer. Neither used an entry that only its context suggested (Deepgram, SQLite, Figma), and the alias "red is" was not applied to `Redis`. These eight rows are the same for both writers.
- **Automatic writing.** Quill's output was rejected for all 40 rows (changed numbers, words or negation, and 3 time limits). Quill was not trained on the automatic-writing JSON prompt. The app never turns automatic writing on, so this is a limitation to fix before that feature ships, not a user-facing failure.

**Meaning-check fix.** The check (`crates/vesper-inference/src/fidelity.rs`) now also keeps the raw text when an output:

- changes a dictated identifier: an ASCII token with `_` or `::`, camelCase, a command flag, a rooted path or a dotted name such as `README.md`, matched with its case; or
- adds a comma, danda or semicolon directly before मत, नहीं, ना or न.

Rerun with the fix, Quill's output forms and identifiers have 0 check failures: the 8 defects became kept-raw rows (16 and 6 kept raw). Qwen's figures are unchanged except one more kept-raw identifier row. Replayed over every accepted output of the earlier runs (the 1,717-row sets in both presets, Q4_0 and Q8_0, Metal and CPU, and the 116 safety cases), the fix rejects only the two known Quill Balanced defects and nothing else.

## Gates

| Gate (proposed in #474)                                            | Metal Q4_0 and Q8_0                                                                                                               | CPU Q4_0                                                                        |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| No language group regresses in meaning-check failures against Qwen | Pass: 0 failures after the guard. Q4_0 has no more rejections than Qwen in any group; Q8_0 has more only in English (6 against 4) | Pass: 0 failures after the guard; more rejections only in English (6 against 5) |
| Punctuation F1 ≥ Qwen in every language group                      | Pass in all 22                                                                                                                    | Pass in all 22                                                                  |
| Latency and memory within the current writer budget                | Pass: faster than Qwen at the same precision, equal footprint                                                                     | Pass: faster than Qwen, 83 MB smaller footprint                                 |
| No answering, translating or summarizing on instruction-like input | Pass: none. Balanced changed one identifier pair (see above)                                                                      | Pass: same as Metal                                                             |

## Not yet measured

- **CPU Q8_0.** CPU was run at Q4_0 only, the recommended precision.
- **Automatic writing for Quill.** It fails on the current prompt (see above); it would need training on that prompt or a Quill-specific prompt.
- **Spellings suggested only by context.** Neither writer uses them; the app's exact alias replacement is what fixes spellings.
- **Cold start and load.** The first call, including hash verification and load, took about 1.1 s in the earlier smoke test. Not measured separately here.
- **Q4_K_M.** The app has no pinned Q4_K_M precision. Since Q4_0 already matches Q8_0, there is little to gain from it.
- **Remaining pack rows.** The 40-per-language subset gives per-language means. The other 8,159 rows would tighten them.

## Reproduce

```sh
. ./scripts/dev-env.sh
cargo build --release -p vesper-inference --example writer_eval --locked
./target/release/examples/writer_eval MODEL_ROOT PROMPTS.jsonl OUT.jsonl \
  --writer quill|qwen --quantization q4_0|q8_0 --backend auto|cpu
```

`MODEL_ROOT` must be a real directory: the app refuses model paths that contain symlinks. Prompt rows are `{id, preset, input}`, optionally with `intent`, `automaticWriting`, `vocabulary`, `mustContain` and `mustNotContain`; `writer-personalization.jsonl` is an example. The runner resumes from an existing output file, and it writes one row per prompt with the output, any error, the latency and the prefix-cache figures. Score the output with `python -m quill.bench` from the Quill Bench project.
