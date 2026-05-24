import { useState, useEffect, useMemo, useCallback, memo } from 'react';
import { ref, listAll, getMetadata, getDownloadURL } from 'firebase/storage';
import { storage, STORAGE_FOLDER } from '../firebase';
import { fmtBytes } from '../utils';
import JSZip from 'jszip';
import './Gallery.css';

const CACHE_KEY  = 'g-files-v1';
const CACHE_TTL  = 5 * 60 * 1000; // 5 min session cache
const CONCURRENCY = 6;             // parallel Firebase calls

function triggerDownload(href, name) {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

async function downloadFile(url, name) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.statusText);
    triggerDownload(URL.createObjectURL(await res.blob()), name);
  } catch {
    window.open(url, '_blank');
  }
}

function isVideo(contentType, name) {
  return contentType?.startsWith('video/') ||
    /\.(mp4|mov|avi|mkv|webm|m4v)$/i.test(name ?? '');
}

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-TT', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

// ── Preview modal ─────────────────────────────────────────────────────────────
function PreviewModal({ files, index, onClose, onNavigate }) {
  const file = files[index];

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape')                              onClose();
      if (e.key === 'ArrowLeft'  && index > 0)            onNavigate(index - 1);
      if (e.key === 'ArrowRight' && index < files.length - 1) onNavigate(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, files.length, onClose, onNavigate]);

  if (!file) return null;
  const video = isVideo(file.contentType, file.name);

  return (
    <div className="g-preview-backdrop" onClick={onClose}>
      <div className="g-preview-inner" onClick={e => e.stopPropagation()}>
        <span className="g-preview-counter">{index + 1} / {files.length}</span>
        <button className="g-preview-close" onClick={onClose}>✕</button>

        {index > 0 && (
          <button className="g-preview-nav g-preview-prev" onClick={() => onNavigate(index - 1)}>‹</button>
        )}
        {index < files.length - 1 && (
          <button className="g-preview-nav g-preview-next" onClick={() => onNavigate(index + 1)}>›</button>
        )}

        {video
          ? <video src={file.url} controls autoPlay playsInline />
          : <img src={file.url} alt={file.name} />
        }

        <div className="g-preview-footer">
          <p className="g-preview-caption">
            {file.name} · {fmtBytes(file.size)} · {fmtDate(file.timeCreated)}
          </p>
          <button
            className="g-preview-download-btn"
            onClick={() => downloadFile(file.url, file.name)}
          >
            ⬇ Download
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Gallery card (memoised to prevent re-renders during streaming) ─────────────
const GalleryCard = memo(function GalleryCard({
  file, idx, selectMode, isSelected, onSelect, onPreview,
}) {
  const video = isVideo(file.contentType, file.name);
  return (
    <div
      className={`g-card${selectMode && isSelected ? ' g-card-selected' : ''}`}
      onClick={() => selectMode ? onSelect(file.name) : onPreview(idx)}
      role="button"
      tabIndex={0}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ')
          selectMode ? onSelect(file.name) : onPreview(idx);
      }}
      aria-label={selectMode
        ? `${isSelected ? 'Deselect' : 'Select'} ${file.name}`
        : `Preview ${file.name}`}
    >
      {selectMode && (
        <div className={`g-check-overlay${isSelected ? ' g-check-checked' : ''}`}>
          {isSelected ? '✓' : ''}
        </div>
      )}
      <div className="g-thumb">
        {video ? (
          <>
            <video src={file.url} muted preload="metadata" />
            <div className="g-video-badge">▶ Video</div>
          </>
        ) : (
          <img src={file.url} alt={file.name} loading="lazy" decoding="async" />
        )}
        {!selectMode && (
          <div className="g-hover-overlay">
            <span className="g-zoom-icon">🔍</span>
          </div>
        )}
      </div>
      <div className="g-info">
        <span className="g-name" title={file.name}>{file.name}</span>
        <div className="g-meta">
          <span className="g-size">{fmtBytes(file.size)}</span>
          <span className="g-date">{fmtDate(file.timeCreated)}</span>
          {!selectMode && (
            <button
              className="g-download-btn"
              onClick={e => { e.stopPropagation(); downloadFile(file.url, file.name); }}
              title="Download"
            >⬇</button>
          )}
        </div>
      </div>
    </div>
  );
});

// ── Main gallery ──────────────────────────────────────────────────────────────
export default function GalleryApp() {
  const [files,       setFiles]       = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError,   setLoadError]   = useState('');
  const [sortBy,      setSortBy]      = useState('date');
  const [sortDir,     setSortDir]     = useState('desc');
  const [filter,      setFilter]      = useState('all');
  const [previewIdx,  setPreviewIdx]  = useState(null);
  const [selectMode,  setSelectMode]  = useState(false);
  const [selected,    setSelected]    = useState(new Set());
  const [zipProgress, setZipProgress] = useState(null);
  const [batchError,  setBatchError]  = useState('');

  const loadFiles = useCallback(async (bypassCache = false) => {
    setLoading(true);
    setLoadingMore(false);
    setLoadError('');
    setFiles([]);

    // Serve from session cache when fresh
    if (!bypassCache) {
      try {
        const raw = sessionStorage.getItem(CACHE_KEY);
        if (raw) {
          const { ts, data } = JSON.parse(raw);
          if (Date.now() - ts < CACHE_TTL) {
            setFiles(data);
            setLoading(false);
            return;
          }
        }
      } catch {}
    }

    try {
      const { items } = await listAll(ref(storage, STORAGE_FOLDER));
      if (!items.length) { setLoading(false); return; }

      const results  = new Array(items.length).fill(null);
      let   resolved = 0;

      const flush = (final = false) => {
        const ready = results.filter(Boolean);
        setFiles(ready);
        // Switch from full-screen spinner to subtle "loading more" after first batch
        if (resolved >= Math.min(CONCURRENCY, items.length) && loading) {
          setLoading(false);
          if (!final && items.length > CONCURRENCY) setLoadingMore(true);
        }
        if (final) setLoadingMore(false);
      };

      // Queue-based concurrency: CONCURRENCY workers pull from shared queue
      const queue = items.map((itemRef, idx) => ({ itemRef, idx }));

      const worker = async () => {
        while (queue.length) {
          const { itemRef, idx } = queue.shift();
          try {
            const [meta, url] = await Promise.all([
              getMetadata(itemRef),
              getDownloadURL(itemRef),
            ]);
            results[idx] = {
              name:        itemRef.name,
              url,
              size:        meta.size,
              contentType: meta.contentType,
              timeCreated: meta.timeCreated,
            };
          } catch { /* skip files that fail */ }
          resolved++;
          // Flush on first batch, then every 8, then on completion
          if (resolved === Math.min(CONCURRENCY, items.length) ||
              resolved % 8 === 0 ||
              resolved === items.length) {
            flush(resolved === items.length);
          }
        }
      };

      await Promise.all(Array.from({ length: CONCURRENCY }, worker));

      // Persist to session cache
      try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({
          ts: Date.now(), data: results.filter(Boolean),
        }));
      } catch {}

    } catch (err) {
      setLoadError(`Could not load media: ${err.message}`);
      setLoading(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { loadFiles(); }, [loadFiles]);

  const handleRefresh = useCallback(() => {
    try { sessionStorage.removeItem(CACHE_KEY); } catch {}
    loadFiles(true);
  }, [loadFiles]);

  const visible = useMemo(() => {
    let list = [...files];
    if (filter === 'images') list = list.filter(f => !isVideo(f.contentType, f.name));
    if (filter === 'videos') list = list.filter(f =>  isVideo(f.contentType, f.name));

    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'date') cmp = new Date(a.timeCreated) - new Date(b.timeCreated);
      if (sortBy === 'name') cmp = a.name.localeCompare(b.name);
      if (sortBy === 'size') cmp = a.size - b.size;
      if (sortBy === 'type') cmp = (a.contentType ?? '').localeCompare(b.contentType ?? '');
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [files, filter, sortBy, sortDir]);

  const stats = useMemo(() => ({
    total:  files.length,
    images: files.filter(f => !isVideo(f.contentType, f.name)).length,
    videos: files.filter(f =>  isVideo(f.contentType, f.name)).length,
  }), [files]);

  const toggleSelectMode = useCallback(() => {
    setSelectMode(m => !m);
    setSelected(new Set());
    setBatchError('');
  }, []);

  const toggleSelect = useCallback((name) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name); else next.add(name);
      return next;
    });
  }, []);

  const allVisibleSelected = selected.size === visible.length && visible.length > 0;

  const toggleSelectAll = useCallback(() => {
    setSelected(allVisibleSelected ? new Set() : new Set(visible.map(f => f.name)));
  }, [allVisibleSelected, visible]);

  const batchDownload = useCallback(async () => {
    const toDownload = visible.filter(f => selected.has(f.name));
    if (!toDownload.length) return;

    setBatchError('');
    setZipProgress({ done: 0, total: toDownload.length });
    try {
      const zip  = new JSZip();
      let   done = 0;
      await Promise.all(
        toDownload.map(async (file) => {
          const res = await fetch(file.url);
          if (!res.ok) throw new Error(`Could not fetch "${file.name}" (${res.status})`);
          zip.file(file.name, await res.blob());
          done++;
          setZipProgress({ done, total: toDownload.length });
        })
      );
      triggerDownload(
        URL.createObjectURL(await zip.generateAsync({ type: 'blob' })),
        'uwi-games-media.zip'
      );
    } catch (err) {
      setBatchError(err.message || 'Download failed. Please try again.');
    } finally {
      setZipProgress(null);
    }
  }, [visible, selected]);

  return (
    <div className="gallery-wrap">
      {/* Header */}
      <header className="gallery-header">
        <img src="/guild-logo.png" alt="UWI Guild STA" className="gallery-header-logo" />
        <div className="gallery-header-titles">
          <div className="gallery-header-title">Media Gallery</div>
          <div className="gallery-header-sub">UWI Guild STA · UWI Games 2026</div>
        </div>
        <a href="/upload" className="gallery-back-btn">📤 Upload</a>
      </header>

      {/* Stats */}
      {!loading && !loadError && (
        <div className="gallery-stats">
          <div className="g-stat">
            <span className="g-stat-val">{stats.total}</span>
            <span className="g-stat-label">files{loadingMore ? ' (loading…)' : ''}</span>
          </div>
          <div className="g-stat"><span className="g-stat-val">{stats.images}</span><span className="g-stat-label">📷 photos</span></div>
          <div className="g-stat"><span className="g-stat-val">{stats.videos}</span><span className="g-stat-label">🎬 videos</span></div>
          {loadingMore && <div className="g-loading-more-bar"><div className="g-loading-more-fill" /></div>}
        </div>
      )}

      {/* Controls */}
      {!loading && !loadError && files.length > 0 && (
        <div className="gallery-controls">
          <span className="g-ctrl-label">Sort</span>
          <select className="g-select" value={sortBy} onChange={e => setSortBy(e.target.value)}>
            {[
              { value: 'date', label: 'Date uploaded' },
              { value: 'name', label: 'File name' },
              { value: 'size', label: 'File size' },
              { value: 'type', label: 'Type' },
            ].map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <button
            className="g-dir-btn"
            onClick={() => setSortDir(d => d === 'asc' ? 'desc' : 'asc')}
            title={sortDir === 'asc' ? 'Ascending' : 'Descending'}
          >
            {sortDir === 'asc' ? '↑' : '↓'}
          </button>

          <div className="g-spacer" />

          {['all', 'images', 'videos'].map(f => (
            <button
              key={f}
              className={`g-filter-btn${filter === f ? ' active' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f === 'all' ? 'All' : f === 'images' ? '📷 Photos' : '🎬 Videos'}
            </button>
          ))}

          <button
            className={`g-filter-btn${selectMode ? ' active' : ''}`}
            onClick={toggleSelectMode}
            title="Select files to batch download"
          >
            ☑ Select
          </button>

          <button className="g-refresh-btn" onClick={handleRefresh} title="Refresh">↻</button>
        </div>
      )}

      {/* Body */}
      <div className="gallery-body">
        {loading && (
          <div className="gallery-state">
            <div className="g-spinner" />
            <p className="gallery-state-msg">Loading media…</p>
          </div>
        )}

        {!loading && loadError && (
          <div className="gallery-state">
            <div className="gallery-state-icon">⚠</div>
            <p className="gallery-state-msg">{loadError}</p>
            <button className="g-refresh-btn" style={{ fontSize: '.9rem', padding: '.5rem 1.1rem' }} onClick={handleRefresh}>
              Retry
            </button>
          </div>
        )}

        {!loading && !loadError && visible.length === 0 && (
          <div className="gallery-state">
            <div className="gallery-state-icon">{filter === 'videos' ? '🎬' : '📷'}</div>
            <p className="gallery-state-msg">
              {files.length === 0 ? 'No media uploaded yet.' : `No ${filter} found.`}
            </p>
          </div>
        )}

        {!loading && !loadError && visible.length > 0 && (
          <div className="gallery-grid">
            {visible.map((file, idx) => (
              <GalleryCard
                key={file.name}
                file={file}
                idx={idx}
                selectMode={selectMode}
                isSelected={selected.has(file.name)}
                onSelect={toggleSelect}
                onPreview={setPreviewIdx}
              />
            ))}
          </div>
        )}
      </div>

      {/* Batch download action bar */}
      {selectMode && (
        <div className="g-action-bar">
          <button className="g-action-select-all" onClick={toggleSelectAll}>
            {allVisibleSelected ? 'Deselect all' : `Select all (${visible.length})`}
          </button>
          <span className="g-action-count">{selected.size} selected</span>
          {batchError && <span className="g-action-error">⚠ {batchError}</span>}
          <button
            className="g-action-download"
            onClick={batchDownload}
            disabled={selected.size === 0 || zipProgress !== null}
          >
            {zipProgress
              ? `Zipping… ${zipProgress.done}/${zipProgress.total}`
              : `⬇ Download${selected.size > 0 ? ` (${selected.size})` : ''}`}
          </button>
          <button className="g-action-cancel" onClick={toggleSelectMode}>Cancel</button>
        </div>
      )}

      {previewIdx !== null && !selectMode && (
        <PreviewModal
          files={visible}
          index={previewIdx}
          onClose={() => setPreviewIdx(null)}
          onNavigate={setPreviewIdx}
        />
      )}
    </div>
  );
}
