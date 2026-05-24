import { useState, useRef, useCallback, memo } from 'react';
import { fmtBytes } from '../utils';

export default function UploadView({ fileEntries, onAddFiles, onRemove, onClearAll, onUpload, onPreview }) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);

  // Stable callbacks — prevent child re-renders caused by new function references
  const handleDragOver  = useCallback((e) => { e.preventDefault(); setDragging(true); }, []);
  const handleDragLeave = useCallback((e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }, []);
  const handleDrop      = useCallback((e) => { e.preventDefault(); setDragging(false); onAddFiles(e.dataTransfer.files); }, [onAddFiles]);
  const handleChange    = useCallback((e) => { onAddFiles(e.target.files); e.target.value = ''; }, [onAddFiles]);
  const handleZoneClick = useCallback(() => inputRef.current?.click(), []);
  const handleZoneKey   = useCallback((e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click(); } }, []);
  const handleBrowse    = useCallback((e) => { e.stopPropagation(); inputRef.current?.click(); }, []);

  return (
    <section className="step">
      <div className="card upload-card">
        <div
          className={`drop-zone${dragging ? ' drag-over' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={handleZoneClick}
          onKeyDown={handleZoneKey}
          role="button"
          tabIndex={0}
          aria-label="File drop area — click or press Enter to browse"
        >
          <div className="dz-icon">
            <UploadSVG size={32} strokeWidth={1.5} />
          </div>
          <h3 className="dz-title">Drop photos &amp; videos here</h3>
          <p className="dz-sub">
            or{' '}
            <span
              className="browse-link"
              onClick={handleBrowse}
            >
              browse your files
            </span>
          </p>
          <div className="dz-types">
            <span className="type-tag">📷 Photos</span>
            <span className="type-tag">🎬 Videos</span>
            <span className="type-tag">JPG · PNG · HEIC · MP4 · MOV</span>
          </div>
        </div>

        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*,video/*"
          style={{ display: 'none' }}
          onChange={handleChange}
          aria-label="Select files to upload"
        />

        {fileEntries.length > 0 && (
          <>
            <div className="file-grid" role="list" aria-label="Selected files">
              {fileEntries.map((entry, i) => (
                <FileItem
                  key={entry.blobUrl}
                  entry={entry}
                  index={i}
                  onRemove={onRemove}
                  onPreview={onPreview}
                />
              ))}
            </div>
            <div className="upload-actions">
              <p className="file-count-text">
                {fileEntries.length} file{fileEntries.length !== 1 ? 's' : ''} selected
              </p>
              <button className="btn btn-ghost" onClick={onClearAll}>Clear all</button>
              <button className="btn btn-primary btn-large" onClick={onUpload}>
                <UploadSVG size={18} strokeWidth={2} />
                Upload Files
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

// memo prevents re-rendering unchanged thumbnails when other files are added/removed
const FileItem = memo(function FileItem({ entry, index, onRemove, onPreview }) {
  const { file, blobUrl } = entry;
  const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|avi|mkv|webm|m4v)$/i.test(file.name);

  return (
    <div
      className="file-item"
      role="listitem"
      tabIndex={0}
      aria-label={`Preview ${file.name}`}
      onClick={() => onPreview(index)}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPreview(index);
        }
      }}
    >
      <div className={`file-thumb${isVideo ? ' video-thumb' : ''}`}>
        {isVideo ? (
          <>
            <video src={blobUrl} muted preload="metadata" tabIndex={-1} onError={e => { e.currentTarget.style.display = 'none'; }} />
            <div className="play-badge">▶</div>
          </>
        ) : (
          <img src={blobUrl} alt={file.name} loading="lazy" />
        )}
        <div className="preview-overlay">
          <span className="preview-icon">🔍</span>
        </div>
      </div>
      <div className="file-meta">
        <span className="file-name" title={file.name}>{file.name}</span>
        <span className="file-size">{fmtBytes(file.size)}</span>
      </div>
      <button
        className="remove-btn"
        aria-label={`Remove ${file.name}`}
        onClick={e => { e.stopPropagation(); onRemove(index); }}
      >
        ✕
      </button>
    </div>
  );
});

function UploadSVG({ size, strokeWidth }) {
  return (
    <svg
      width={size} height={size}
      viewBox="0 0 24 24" fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <polyline points="16 16 12 12 8 16" />
      <line x1="12" y1="12" x2="12" y2="21" />
      <path d="M20.39 18.39A5 5 0 0018 9h-1.26A8 8 0 103 16.3" />
    </svg>
  );
}
