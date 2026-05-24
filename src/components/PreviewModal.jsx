import { useEffect, useRef } from 'react';
import { fmtBytes } from '../utils';

export default function PreviewModal({ entries, index, onClose, onNavigate }) {
  const entry    = entries[index];
  const isVideo  = entry.file.type.startsWith('video/');
  const total    = entries.length;
  const closeRef = useRef(null);
  const videoRef = useRef(null);

  // Lock body scroll and focus the close button when modal opens
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => { document.body.style.overflow = ''; };
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape')     onClose();
      if (e.key === 'ArrowLeft')  onNavigate(i => (i - 1 + total) % total);
      if (e.key === 'ArrowRight') onNavigate(i => (i + 1) % total);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total, onClose, onNavigate]);

  // Trigger video play manually and swallow autoplay-policy rejections
  useEffect(() => {
    if (isVideo && videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
  }, [isVideo, entry.blobUrl]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="File preview"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="modal-inner">
        <button ref={closeRef} className="modal-close" onClick={onClose} aria-label="Close preview">✕</button>

        {total > 1 && (
          <button
            className="modal-nav modal-prev"
            onClick={() => onNavigate(i => (i - 1 + total) % total)}
            aria-label="Previous file"
          >
            ‹
          </button>
        )}

        {isVideo
          ? <video ref={videoRef} key={entry.blobUrl} src={entry.blobUrl} controls muted playsInline />
          : <img   key={entry.blobUrl} src={entry.blobUrl} alt={entry.file.name} />
        }

        <p className="modal-caption">
          {entry.file.name} · {fmtBytes(entry.file.size)} · {index + 1} / {total}
        </p>

        {total > 1 && (
          <button
            className="modal-nav modal-next"
            onClick={() => onNavigate(i => (i + 1) % total)}
            aria-label="Next file"
          >
            ›
          </button>
        )}
      </div>
    </div>
  );
}
