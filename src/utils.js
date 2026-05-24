/**
 * Format a byte count into a human-readable string.
 */
export function fmtBytes(b) {
  if (b < 1024)       return `${b} B`;
  if (b < 1048576)    return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1073741824) return `${(b / 1048576).toFixed(1)} MB`;
  return `${(b / 1073741824).toFixed(2)} GB`;
}

/** Maximum allowed upload size per file (500 MB). */
export const MAX_FILE_SIZE = 500 * 1024 * 1024;

/**
 * Guess a MIME type from the file extension.
 * Needed when file.type is empty — common with .mov on Android/some iOS browsers.
 */
export function guessContentType(name) {
  const ext = name.split('.').pop().toLowerCase();
  const map = {
    mp4: 'video/mp4',  mov: 'video/quicktime', avi: 'video/x-msvideo',
    mkv: 'video/x-matroska', webm: 'video/webm', m4v: 'video/x-m4v',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
    heic: 'image/heic', heif: 'image/heif', gif: 'image/gif', webp: 'image/webp',
  };
  return map[ext] ?? 'application/octet-stream';
}

/**
 * Convert a Firebase Storage error into a short, user-friendly message.
 */
export function friendlyErrorMsg(err) {
  const code = err?.code ?? '';
  if (code.includes('unauthorized') || code.includes('permission-denied'))
    return 'Upload not permitted — storage rules may need updating.';
  if (code.includes('canceled'))
    return 'Upload was cancelled.';
  if (code.includes('quota-exceeded'))
    return 'Storage quota exceeded. Try again later.';
  if (code.includes('object-not-found'))
    return 'File path not found — try again.';
  if (code.includes('retry-limit-exceeded') || code.includes('network'))
    return 'Network error — check your connection and retry.';
  // Fall back to the raw message but strip any internal Firebase prefix
  return (err?.message ?? 'Upload failed. Please try again.').replace(/^Firebase:\s*/i, '');
}
