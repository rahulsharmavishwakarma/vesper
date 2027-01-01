<script lang="ts">
  /** One-time offer to move from the previous default writer to the current one (#475).
   * The switch happens only after the download is verified; "Not now" is remembered. */
  let {
    name,
    size,
    downloaded,
    busy,
    disabled,
    onAccept,
    onDismiss,
  }: {
    name: string;
    size: string;
    downloaded: boolean;
    busy: boolean;
    disabled: boolean;
    onAccept: () => void;
    onDismiss: () => void;
  } = $props();
</script>

<div class="writer-suggestion" role="group" aria-labelledby="writer-suggestion-text">
  <p id="writer-suggestion-text">
    <strong>{name} is now the recommended writer.</strong>
    It punctuates dictation more accurately and keeps the same meaning checks.
    {downloaded ? 'It is already downloaded.' : `The download is ${size}.`}
  </p>
  <div class="writer-suggestion-actions">
    <button type="button" class="primary" disabled={disabled || busy} onclick={onAccept}>
      {busy ? 'Downloading…' : downloaded ? `Switch to ${name}` : 'Download and switch'}
    </button>
    <button type="button" class="quiet" disabled={busy} onclick={onDismiss}>Not now</button>
  </div>
</div>

<style>
  .writer-suggestion {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-tint);
  }
  .writer-suggestion p {
    margin: 0;
  }
  .writer-suggestion-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
