import type { AppConfig, Language } from './config.ts';
import { writerLanguageSummary } from './config.ts';

/** The writer Vesper suggests to people still on the previous default (#475). */
export const SUGGESTED_WRITER = 'rahulsharmavishwakarma/vesper-quill-0.8b';
const PREVIOUS_DEFAULT = 'Qwen/Qwen3.5-0.8B';

/**
 * The writer to offer in the one-time "download and switch" notice, or null.
 * Only saved settings on the previous default qualify: a custom or imported
 * writer, an explicit Q8_0 precision, a declined suggestion or a language the
 * suggested writer does not declare all keep the notice hidden.
 */
export function writerSuggestion(settings: AppConfig): string | null {
  const { models } = settings;
  if (models.customRewriter || models.rewriter !== PREVIOUS_DEFAULT) return null;
  if (settings.rewriteQuantization === 'q8_0') return null;
  if (settings.dismissedWriterSuggestion === SUGGESTED_WRITER) return null;
  return writerSpeaks(SUGGESTED_WRITER, settings.language) ? SUGGESTED_WRITER : null;
}

function writerSpeaks(id: string, language: Language): boolean {
  const summary = writerLanguageSummary(id);
  return language === 'auto' || summary.unrestricted || summary.languages.includes(language);
}
