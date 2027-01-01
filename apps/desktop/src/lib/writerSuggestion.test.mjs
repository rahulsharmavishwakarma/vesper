import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultSettings } from './config.ts';
import { SUGGESTED_WRITER, writerSuggestion } from './writerSuggestion.ts';

const onQwen = (changes = {}) => {
  const settings = { ...defaultSettings(), ...changes };
  settings.models = { ...settings.models, rewriter: 'Qwen/Qwen3.5-0.8B', ...changes.models };
  return settings;
};

test('new settings already use Vesper Quill, so nothing is suggested', () => {
  assert.equal(defaultSettings().models.rewriter, SUGGESTED_WRITER);
  assert.equal(writerSuggestion(defaultSettings()), null);
});

test('saved settings on the previous default are offered Vesper Quill once', () => {
  assert.equal(writerSuggestion(onQwen()), SUGGESTED_WRITER);
  assert.equal(writerSuggestion(onQwen({ language: 'auto' })), SUGGESTED_WRITER);
  assert.equal(writerSuggestion(onQwen({ rewriteQuantization: 'q4_0' })), SUGGESTED_WRITER);
  assert.equal(writerSuggestion(onQwen({ dismissedWriterSuggestion: SUGGESTED_WRITER })), null);
  // A different, older suggestion does not hide this one.
  assert.equal(
    writerSuggestion(onQwen({ dismissedWriterSuggestion: 'other/model' })),
    SUGGESTED_WRITER,
  );
});

test('explicit choices are left alone', () => {
  assert.equal(writerSuggestion(onQwen({ rewriteQuantization: 'q8_0' })), null);
  const custom = onQwen();
  custom.models = {
    ...custom.models,
    customRewriter: { id: 'x', name: 'Imported', repository: 'a/b', files: [] },
  };
  assert.equal(writerSuggestion(custom), null);
});

test('Vesper Quill declares no language limit, so every language is offered it', () => {
  for (const language of ['en', 'hi', 'hinglish', 'ta', 'fr'])
    assert.equal(writerSuggestion(onQwen({ language })), SUGGESTED_WRITER, language);
});
