import { useState, useEffect, useMemo, useCallback } from 'react';
import { ref, listAll, getMetadata, getDownloadURL, deleteObject } from 'firebase/storage';
import { storage, STORAGE_FOLDER } from '../firebase';
import { fmtBytes } from '../utils';

const SORT_OPTIONS = [
  { value: 'date',  label: 'Date' },
  { value: 'name',  label: 'Name' },
  { value: 'size',  label: 'Size' },
  { value: 'type',  label: 'Type' },
];

function isVideo(contentType, name) {
  return contentType?.startsWith('video/') ||
    /\.(mp4|mov|avi|mkv|webm|m4v)$/i.test(name ?? '');
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('en-TT', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ── Confirm dialog ────────────────────────────────────────────────────────────
function ConfirmDialog({ count, onConfirm, onCancel, deleting }) {
  return (
    <div className="confirm-backdrop" onClick={onCancel}>
      <div className="confirm-card" onClick={e => e.stopPropagation()}>
        <div className="confirm-icon">🗑</div>
        <h3 className="confirm-title">Delete {count} file{count !== 1 ? 's' : ''}?</h3>
        <p className="confirm-msg">
          This will permanently remove {count === 1 ? 'this file' : `these ${count} files`} from
          Firebase Storage. This action cannot be undone.
        </p>
        <div className="confirm-actions">
          <button className="confirm-cancel" onClick={onCancel} disabled={deleting}>Cancel</button>
          <button className="confirm-delete" onClick={onConfirm} disabled={deleting}>
            {deleting ? 'Deleting…' : `Delete ${count} file${count !== 1 ? 's' : ''}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Preview modal ─────────────────────────────────────────────────────────────
function PreviewModal({ files, index, onClose, onNavigate }) {
  const file = files[index];
  if (!file) return null;
  const video = isVideo(file.contentType, file.name);

  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft'  && index > 0)               onNavigate(index - 1);
      if (e.key === 'ArrowRight' && index < files.length - 1) onNavigate(index + 1);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [index, files.length, onClose, onNavigate]);

  return (
    <div className="admin-preview-backdrop" onClick={onClose}>
      <div className="admin-preview-inner" onClick={e => e.stopPropagation()}>
        <button className="admin-preview-close" onClick={onClose}>✕</button>

        {index > 0 && (
          <button className="admin-preview-nav admin-preview-prev" onClick={() => onNavigate(index - 1)}>‹</button>
        )}
        {index < files.length - 1 && (
          <button className="admin-preview-nav admin-preview-next" onClick={() => onNavigate(index + 1)}>›</button>
        )}

        {video
          ? <video src={file.url} controls autoPlay muted playsInline />
          : <img src={file.url} alt={file.name} />
        }

        <p className="admin-preview-caption">
          {file.name} · {fmtBytes(file.size)} · {fmtDate(file.timeCreated)}
        </p>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function MediaGrid() {
  const [files,       setFiles]       = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [loadError,   setLoadError]   = useState('');
  const [selected,    setSelected]    = useState(new Set());
  const [sortBy,      setSortBy]      = useState('date');
  const [sortDir,     setSortDir]     = useState('desc');
  const [filter,      setFilter]      = useState('all');
  const [confirmIds,  setConfirmIds]  = useState(null); // Set of names to confirm-delete
  const [deleting,    setDeleting]    = useState(false);
  const [previewIdx,  setPreviewIdx]  = useState(null);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    setSelected(new Set());
    try {
      const folderRef = ref(storage, STORAGE_FOLDER);
      const { items } = await listAll(folderRef);
      const results = await Promise.all(
        items.map(async (itemRef) => {
          const [meta, url] = await Promise.all([getMetadata(itemRef), getDownloadURL(itemRef)]);
          return {
            ref:         itemRef,
            name:        itemRef.name,
            url,
            size:        meta.size,
            contentType: meta.contentType,
            timeCreated: meta.timeCreated,
            updated:     meta.updated,
          };
        })
      );
      setFiles(results);
    } catch (err) {
      setLoadError(`Failed to load files: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadFiles(); }, [loadFiles]);

  // ── Sorted + filtered view ─────────────────────────────────────────────────
  const visible = useMemo(() => {
    let list = [...files];
    if (filter === 'images') list = list.filter(f => !isVideo(f.contentType, f.name));
    if (filter === 'videos') list = list.filter(f =>  isVideo(f.contentType, f.name));

    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.name.localeCompare(b.name);
      if (sortBy === 'date') cmp = new Date(a.timeCreated) - new Date(b.timeCreated);
      if (sortBy === 'size') cmp = a.size - b.size;
      if (sortBy === 'type') cmp = (a.contentType ?? '').localeCompare(b.contentType ?? '');
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [files, filter, sortBy, sortDir]);

  // ── Stats ──────────────────────────────────────────────────────────────────
  const stats = useMemo(() => ({
    total:  files.length,
    images: files.filter(f => !isVideo(f.contentType, f.name)).length,
    videos: files.filter(f =>  isVideo(f.contentType, f.name)).length,
    size:   fmtBytes(files.reduce((s, f) => s + (f.size ?? 0), 0)),
  }), [files]);

  // ── Selection ──────────────────────────────────────────────────────────────
  const toggleSelect = useCallback((name) => {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(name) ? next.delete(name) : next.add(name);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelected(prev =>
      prev.size === visible.length
        ? new Set()
        : new Set(visible.map(f => f.name))
    );
  }, [visible]);

  // ── Delete ─────────────────────────────────────────────────────────────────
  const requestDelete = useCallback((names) => {
    setConfirmIds(new Set(names));
  }, []);

  const confirmDelete = useCallback(async () => {
    if (!confirmIds) return;
    setDeleting(true);
    try {
      await Promise.all(
        [...confirmIds].map(name => {
          const fileRef = files.find(f => f.name === name)?.ref;
          return fileRef ? deleteObject(fileRef) : Promise.resolve();
        })
      );
      setFiles(prev => prev.filter(f => !confirmIds.has(f.name)));
      setSelected(prev => { const n = new Set(prev); confirmIds.forEach(id => n.delete(id)); return n; });
    } finally {
      setDeleting(false);
      setConfirmIds(null);
    }
  }, [confirmIds, files]);

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <>
      {/* Stats */}
      <div className="admin-stats">
        <div className="stat-chip"><span className="stat-chip-val">{stats.total}</span><span className="stat-chip-label">Total files</span></div>
        <div className="stat-chip"><span className="stat-chip-val">{stats.images}</span><span className="stat-chip-label">📷 Images</span></div>
        <div className="stat-chip"><span className="stat-chip-val">{stats.videos}</span><span className="stat-chip-label">🎬 Videos</span></div>
        <div className="stat-chip"><span className="stat-chip-val">{stats.size}</span><span className="stat-chip-label">Total size</span></div>
        {selected.size > 0 && (
          <div className="stat-chip" style={{ borderColor: 'rgba(240,192,64,0.4)', color: '#f0c040' }}>
            <span className="stat-chip-val">{selected.size}</span>
            <span className="stat-chip-label">selected</span>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="admin-controls">
        <div className="ctrl-group">
          <span className="ctrl-label">Sort</span>
          <select className="ctrl-select" value={sortBy} onChange={e => setSortBy(e.target.value)}>
            {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <button
            className="ctrl-dir-btn"
            onClick={() => setSortDir(d => d === 'asc' ? 'desc' : 'asc')}
            title={sortDir === 'asc' ? 'Ascending' : 'Descending'}
          >
            {sortDir === 'asc' ? '↑' : '↓'}
          </button>
        </div>

        <div className="ctrl-group">
          <span className="ctrl-label">Show</span>
          {['all', 'images', 'videos'].map(f => (
            <button
              key={f}
              className={`ctrl-filter-btn${filter === f ? ' active' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f === 'all' ? 'All' : f === 'images' ? '📷 Images' : '🎬 Videos'}
            </button>
          ))}
        </div>

        <div className="ctrl-spacer" />

        <button className="ctrl-select-all-btn" onClick={toggleSelectAll}>
          {selected.size === visible.length && visible.length > 0 ? 'Deselect all' : 'Select all'}
        </button>

        <button
          className="ctrl-delete-btn"
          disabled={selected.size === 0}
          onClick={() => requestDelete([...selected])}
        >
          🗑 Delete {selected.size > 0 ? `(${selected.size})` : ''}
        </button>

        <button className="ctrl-refresh-btn" onClick={loadFiles} title="Refresh">↻</button>
      </div>

      {/* Grid */}
      <div className="admin-body">
        {loading && (
          <div className="admin-state">
            <div className="admin-spinner" />
            <p className="admin-state-msg">Loading media…</p>
          </div>
        )}

        {!loading && loadError && (
          <div className="admin-state">
            <div className="admin-state-icon">⚠</div>
            <p className="admin-state-msg">{loadError}</p>
            <button className="ctrl-refresh-btn" onClick={loadFiles} style={{ fontSize: '.9rem', padding: '.5rem 1rem' }}>Retry</button>
          </div>
        )}

        {!loading && !loadError && visible.length === 0 && (
          <div className="admin-state">
            <div className="admin-state-icon">{filter === 'all' ? '📂' : filter === 'images' ? '📷' : '🎬'}</div>
            <p className="admin-state-msg">
              {filter === 'all' ? 'No files uploaded yet.' : `No ${filter} found.`}
            </p>
          </div>
        )}

        {!loading && !loadError && visible.length > 0 && (
          <div className="media-grid">
            {visible.map((file, idx) => {
              const video = isVideo(file.contentType, file.name);
              const sel   = selected.has(file.name);
              return (
                <div
                  key={file.name}
                  className={`media-card${sel ? ' selected' : ''}`}
                  onClick={() => setPreviewIdx(idx)}
                >
                  <input
                    type="checkbox"
                    className="media-checkbox"
                    checked={sel}
                    onChange={() => {}}
                    onClick={e => { e.stopPropagation(); toggleSelect(file.name); }}
                  />

                  <button
                    className="media-delete-btn"
                    title="Delete"
                    onClick={e => { e.stopPropagation(); requestDelete([file.name]); }}
                  >
                    ✕
                  </button>

                  <div className="media-thumb">
                    {video ? (
                      <>
                        <video src={file.url} muted preload="metadata" />
                        <div className="media-video-badge">▶ Video</div>
                      </>
                    ) : (
                      <img src={file.url} alt={file.name} loading="lazy" />
                    )}
                  </div>

                  <div className="media-info">
                    <span className="media-name" title={file.name}>{file.name}</span>
                    <div className="media-meta">
                      <span className="media-size">{fmtBytes(file.size)}</span>
                      <span className="media-date">{fmtDate(file.timeCreated)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirm delete dialog */}
      {confirmIds && (
        <ConfirmDialog
          count={confirmIds.size}
          onConfirm={confirmDelete}
          onCancel={() => setConfirmIds(null)}
          deleting={deleting}
        />
      )}

      {/* Preview modal */}
      {previewIdx !== null && (
        <PreviewModal
          files={visible}
          index={previewIdx}
          onClose={() => setPreviewIdx(null)}
          onNavigate={setPreviewIdx}
        />
      )}
    </>
  );
}
