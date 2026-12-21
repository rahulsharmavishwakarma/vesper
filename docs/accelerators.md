# Device-aware accelerator choices

Screenshots mentioned below are local validation captures excluded from source
control. The written results and reproducible test fixtures remain in the repository.

Models → Device and storage detects the native operating system, application
architecture, and GPU backends exposed by this app build. Automatic and CPU are
always available. Explicit GPU choices are offered only when the corresponding
backend was compiled, a usable GPU was detected, and the existing speech-model
and platform rules permit it.

| Choice   | Device/build evidence required                      | Existing model limits                                                                                                                                                                                                                                                                                                                                |
| -------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Metal    | Apple Silicon macOS build with a detected Metal GPU | Native LFM and Nemotron paths are available; Apple Silicon builds also support English Parakeet/Qwen-ASR through MLX; Whisper Small can also use MLX (offered in the picker by owner decision 2026-10-07); Granite Speech 5.0 TurboCTC runs only here, for all seven of its languages, as do the English Phonon-2 and the 25-language Parakeet Redux |
| CUDA     | Windows/Linux GPU build with a detected CUDA device | Model-specific restrictions still apply; Automatic runs Parakeet v3 here as its unified GGUF                                                                                                                                                                                                                                                         |
| Vulkan   | Windows/Linux Vulkan build with a detected GPU      | Model-specific restrictions still apply; Automatic runs Parakeet v3 here as its unified GGUF                                                                                                                                                                                                                                                         |
| AMD ROCm | Windows/Linux ROCm build with a detected GPU        | Nemotron's existing profile uses Vulkan for speech; its package requires x86-64                                                                                                                                                                                                                                                                      |

The Apple Neural Engine is not a processing-device choice. For English Parakeet
v3 on Apple Silicon, the **Neural Engine** speech engine runs the encoder there
with **Automatic** or **Metal** selected; see
[Parakeet on the Neural Engine](offline-asr.md#parakeet-on-the-neural-engine).

Imported speech profiles still run on CPU. With cleanup enabled, the accelerator
preference applies to cleanup; with cleanup off, their menu retains only Automatic
and CPU. An AMD CPU or an AMD vendor label alone never enables ROCm.

A saved unavailable preference stays visible as a disabled entry, accompanied by
an explanation. Detection never changes saved settings. Choose Automatic or CPU
and explicitly save to recover. Loading, failed detection and browser preview do
not invent devices; unknown saved GPU choices remain labelled not checked. Detection
errors have a retry action, and a slow request reports its status after five seconds
while the fallback choices remain usable.

## Scope and implementation

The `llama-cpp-2` dependency (Vesper fork with llama.cpp v1.2.0 since #485, see [development](development.md)) exposes
`list_llama_ggml_backend_devices()`. The app calls it once on a background worker
and caches the result for the process lifetime. It maps MTL/CUDA/Vulkan/ROCm registry
names to the existing preferences, retaining GPU/integrated-GPU records with a
nonempty description and positive total memory. Those checks reject Metal's empty
default-device slot when native detection fails.

Enumeration initializes compiled driver/device registries and can create native
queues/contexts or run tiny capability probes. It does not load model weights,
create another `LlamaBackend`, or change the inference worker's model ownership.
There is no periodic hardware scan or new dependency. Restart after changing GPU
drivers, hardware visibility, or the app build.

This is discovery through the bundled cleanup runtime, not a complete physical
hardware inventory. A CPU-only build cannot discover GPU backends that were not
compiled. The menu conservatively withholds unconfirmed explicit GPU choices even
when a separately downloaded speech runtime might support them.

LFM and cleanup share a native selection plan that chooses a detected device
index matching the requested backend. Automatic tries detected Metal, CUDA,
Vulkan and ROCm in that order; with none available it chooses CPU. Explicit GPU
selection fails if that backend is unavailable. CPU supplies an empty native
device list and disables layer/KQV/operator offload. LFM also requests GPU
execution for its mtmd audio projector, whose public API does not expose exact
device/operator placement.

Automatic may retry complete model/context initialization on CPU if GPU
initialization fails, preserving the fallback reason. Explicit GPU requests and
cancellation never silently retry on CPU. Nemotron retains its separate native
runtime/package selection. A selected GPU or successful context probe is not
proof that every operator executes there; reports retain unknown placement.

**What a recording records.** Each saved recording keeps two views of hardware.
`inference` holds what the settings selected (`requestedBackend`,
`selectedProvider`) and is marked `executionEvidence: "not-observed"`. `execution`
holds what each loaded model actually initialized on (`initializedProvider`) and,
after an automatic retry, why (`fallbackReason`). The writer, Nemotron and the
Parakeet GGUF engine record the CPU after a failed GPU load. The Neural Engine
engine records `neural_engine+metal`, or `metal` or `cpu+metal` when Core ML loaded
its encoder for the GPU or the CPU instead, with the encoder's compute units. Models
→ **Local engine** shows it as a chip under the last operation's Transcribe and
Polish text steps, with a warning chip for a fallback. Operator placement inside a
runtime is still not attested.
The [measured Metal screen](inference-performance.md#native-gpu-implementation-and-screening--23-september-2026)
records exact models, runtime pins, accuracy, cold/resident timings and limits.

The MLX application path shares the existing worker and architecture contracts. [ADR-0021](adrs/0021-automatic-accelerator-artifacts.md) extends ADR-0020: Automatic prefers the qualified English Parakeet/Qwen-ASR MLX exports when the application runtime verifies and its Metal device probe succeeds. Whisper Small uses this policy and is offered in the desktop picker by owner decision (2026-10-07) despite failed quality gates. CPU remains an explicit override. This does not change the default model. Cohere and Whisper Turbo remain on CPU because their MLX screens included quality regressions. MLX is a runtime; Metal is its backend. CUDA support for the four Sherpa speech
families is also not established by the llama.cpp Cargo feature; it needs a
compatible Sherpa/ONNX Runtime build and model-specific operator evidence.

At Sherpa 1.13.8 (`11afbd009a7f8c08f4bcf2fc1b265d0df4670fbf`), the revision pinned when this was checked, GPU mode
[forces shared libraries](https://github.com/k2-fsa/sherpa-onnx/blob/11afbd009a7f8c08f4bcf2fc1b265d0df4670fbf/CMakeLists.txt#L173).
Its Linux x86-64 GPU package pins ONNX Runtime 1.28.2 with CUDA 12/cuDNN 9;
the application's current Sherpa script builds GPU off and static libraries.
The native [session factory](https://github.com/k2-fsa/sherpa-onnx/blob/11afbd009a7f8c08f4bcf2fc1b265d0df4670fbf/sherpa-onnx/csrc/session.cc#L334)
can log CPU fallback when CUDA is unavailable, so a requested provider string
cannot serve as initialized-provider evidence.

Source and installed-graph inspection also found dynamically quantized UINT8
activations feeding `MatMulInteger` in the current CPU exports. The official
[ORT 1.28.2 CUDA kernel table](https://github.com/microsoft/onnxruntime/blob/v1.28.2/docs/OperatorKernels.md)
lists only INT8×INT8 for that operator and lacks `DynamicQuantizeLinear`;
Parakeet additionally uses integer convolution and dynamic LSTM operators without
matching CUDA kernels. This establishes a compatibility gap, not measured
placement or latency. Separate GPU-compatible exports must be pinned and tested.

Cohere/Whisper already have native CUDA I/O-binding code for attention caches;
Qwen's pinned CUDA branch [binds decoder outputs, including KV state, to CPU](https://github.com/k2-fsa/sherpa-onnx/blob/af2d8d81dbfa61c4cea4c568da78f3982edca005/sherpa-onnx/csrc/offline-qwen3-asr-model.cc#L466).
Reusing the existing bindings is runtime integration; changing Qwen cache placement
is runtime-internal work. Neither requires training, and neither is enabled by
this Mac patch. One shared Sherpa GPU package/probe policy is the proposed reuse
boundary, with architecture-specific decoding and artifact checks retained.

Primary sources, as reviewed on the earlier pin (the API still compiles unchanged on the #485 fork): binding revision
[`63e549708237b16b39018288582655539e0a9d5b`](https://github.com/utilityai/llama-cpp-rs/blob/63e549708237b16b39018288582655539e0a9d5b/llama-cpp-2/src/lib.rs),
its [backend initialization guard](https://github.com/utilityai/llama-cpp-rs/blob/63e549708237b16b39018288582655539e0a9d5b/llama-cpp-2/src/llama_backend.rs),
and bundled llama.cpp revision
[`d81235049384534c167caea52b85a694f6103d14`](https://github.com/ggml-org/llama.cpp/blob/d81235049384534c167caea52b85a694f6103d14/ggml/src/ggml-backend-reg.cpp).

## Validation

The explicit native probe reported macOS/aarch64, Metal compiled with device
Apple M5 Pro, and CUDA/Vulkan/ROCm not compiled. It confirmed the same cached
snapshot on repeat access and loaded no model. Reproduce with:

```sh
source scripts/dev-env.sh
cargo test --locked -p vesper-inference capabilities::tests::observe_native_accelerators -- --ignored --exact --nocapture
```

The observation archived at `.cache/benchmarks/results/accelerator-capabilities/debug-summary.json` is local hardware
evidence. Windows/Linux/NVIDIA/AMD cases are synthetic rule tests, not native
cross-platform qualification. Tests also cover CPU-only builds, empty devices,
unsupported architectures, model restrictions, saved-choice preservation and
detection failure/retry. The menu screenshot
uses synthetic app settings with the native Mac observation as its device fixture.

## Building the Apple Silicon application

Normal `npm run desktop:dev`, `npm run desktop:build` and `make build-debug` prepare the pinned MLX runtime and include it for native Apple Silicon builds targeting `aarch64-apple-darwin`. Full Xcode with the Metal compiler, Swift 6.2 or newer, and macOS 14 or newer are required. Debug packaging remains app-only; release packaging retains app and DMG. Intel, universal and other-platform builds keep MLX off. `VESPER_MLX=0` explicitly builds the portable path. A missing native prerequisite fails the intended GPU build instead of silently removing acceleration.

Pass a cross-compilation target through Tauri's `--target` before the Cargo `--` separator. The launcher forwards `CARGO_BUILD_TARGET` when no explicit target is supplied and requires an explicit target for custom Cargo target configuration. It never downloads speech model weights. Standalone evaluator builds still use:

```sh
node scripts/mlx-runtime.mjs
cargo build -p vesper-eval --features mlx --release
```

Leave the device preference on Automatic, select English and Parakeet or Qwen ASR, save, and use Download. The installer prepares the pinned files for the preferred runtime. An existing CPU export remains ready until the optimized files are installed; the card reports **Ready · update available**. Download prepares the update. CPU and MLX occupy separate directories; Remove inventories and removes both declared exports for that model while preserving shared runtime files. Other languages and automatic language detection retain their supported CPU path and may require that export to be installed.

Granite Speech 5.0 TurboCTC, Phonon-2 and Parakeet Redux are the exceptions to this fallback: none has a CPU export. Automatic resolves to Metal for every language each declares. A failed GPU initialization is reported as an error that names the missing CPU version. CPU and other GPU backends are not offered for it, and builds without the MLX bridge reject it. See [its adapter](offline-asr.md#granite-speech-50-turboctc-apple-gpu).

Inference does not download. If automatic MLX model initialization fails, the same model/language can run on an installed CPU export after verification. With no CPU export installed, the error explains how to prepare it. The worker remembers a failed initialization for the same artifact identity until selection changes or models unload, avoiding repeated failed GPU loads. Cancellation, corrupt files, incomplete decoding and quality failures do not trigger this retry. Explicit Metal never retries on CPU. The saved preference remains Automatic and the writer resolves its backend independently. Per-request evidence records requested/preferred/effective backend, artifact identities, actual initialized provider and fallback reason.

The build refuses stale native source/provenance. The process verifies the library, kernels and preparation tool before probing the device and verifies them again before a model load. A corrupt, altered or missing feature-on runtime is a broken package and fails. If the files are intact but the operating system refuses to load or probe the library (for example library validation under the hardened runtime, [issue #245](https://github.com/rahulsharmavishwakarma/vesper/issues/245)), the GPU path is treated as unavailable: the full system reason, including the dyld text from the error's source chain, is recorded as the speech selection's `fallbackReason`, and Automatic uses the model's CPU export (download it as for any CPU model). Explicit Metal still never retries on CPU. Feature-off builds use the portable policy. Resources belong in `Contents/Resources/mlx-runtime`; a packaged app never falls back to developer files. Native signing changes binary hashes, so release signing must be incorporated before binding final native identities. Local bundle validation is not a signed/notarized release claim.

The pinned Parakeet MLX weights are bfloat16 (1.25 GB). An [8-bit research build](validation/parakeet-mlx-quantization-2026-10-22.md) of its `Linear` layers is 749 MB with WER identical to float32 on 100 English test clips in Python mlx-audio; it is not used by the app until it passes the Swift loader and held-out MLX lanes.

Model-source attribution is pinned per artifact. Parakeet MLX derives from NVIDIA Parakeet TDT v3 under CC-BY4.0 ([conversion card](https://huggingface.co/mlx-community/parakeet-tdt-0.6b-v3/blob/ed2b7e8c15f9aaa0b5772e2efb986255eaef7e15/README.md)). Vesper installs a bfloat16 copy of that conversion ([card](https://huggingface.co/rahulsharmavishwakarma/vesper-parakeet-tdt-0.6b-v3-mlx-bf16/blob/5668bb2ddf29647ad38cecda5f09371a306381e5/README.md)); see [Parakeet MLX precision](offline-asr.md#parakeet-mlx-precision); Qwen's conversion declares Apache2.0 ([card](https://huggingface.co/mlx-community/Qwen3-ASR-0.6B-8bit/blob/89e96d92ba34aca20b3e29fb10cc284097d1219f/README.md)). Whisper Small's [conversion](https://huggingface.co/mlx-community/whisper-small-fp16/blob/fa19eb05939653a9334d81bec7e053db81970170/README.md) and [pinned tokenizer card](https://huggingface.co/openai/whisper-small/blob/973afd24965f72e36ca33b3055d56a652f456b4d/README.md) declare Apache2.0; OpenAI's [source repository](https://github.com/openai/whisper/blob/v20250625/LICENSE) separately uses MIT. These cards name original model families but do not prove exact checkpoint equivalence with CPU exports. The project does not gain a license from its dependencies.
