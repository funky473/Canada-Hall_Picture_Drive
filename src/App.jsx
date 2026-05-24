import { useState, useCallback, useEffect, useRef } from 'react';
import { ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import { storage, STORAGE_FOLDER } from './firebase';
import { friendlyErrorMsg, guessContentType, MAX_FILE_SIZE } from './utils';
import UploadView   from './components/UploadView';
import ProgressView from './components/ProgressView';
import SuccessView  from './components/SuccessView';
import PreviewModal from './components/PreviewModal';
import Sparkles     from './components/Sparkles';

let _toastId = 0;

export default function App() {
  const [step,         setStep]         = useState('upload');
  const [fileEntries,  setFileEntries]  = useState([]);
  const [previewOpen,  setPreviewOpen]  = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [fileProgress, setFileProgress] = useState([]);
  const [overallPct,   setOverallPct]   = useState(0);
  const [toasts,       setToasts]       = useState([]);

  const activeTasksRef = useRef([]);   // currently uploading Firebase tasks
  const hiddenSinceRef = useRef(null); // when the page was backgrounded

  // On mobile, locking the screen or switching apps suspends XHR connections.
  // Detect page-hidden → visible transitions and cancel stalled tasks so
  // uploadOne's retry logic restarts them immediately.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        hiddenSinceRef.current = Date.now();
      } else if (hiddenSinceRef.current) {
        const hiddenMs = Date.now() - hiddenSinceRef.current;
        hiddenSinceRef.current = null;
        if (hiddenMs > 5_000) {
          activeTasksRef.current.forEach(t => { try { t.cancel(); } catch (_) {} });
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const addToast = useCallback((msg, type = 'ok') => {
    const id = ++_toastId;
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 5000);
  }, []);

  const addFiles = useCallback((list) => {
    const all   = Array.from(list);
    // Also accept by extension — .mov from iPhones often has an empty file.type
    const typed = all.filter(
      f => f.type.startsWith('image/') ||
           f.type.startsWith('video/') ||
           /\.(mp4|mov|avi|mkv|webm|m4v|jpg|jpeg|png|heic|heif|gif|webp)$/i.test(f.name)
    );
    if (!typed.length) { addToast('No supported image or video files found.', 'error'); return; }

    const tooBig  = typed.filter(f => f.size > MAX_FILE_SIZE);
    const accepted = typed.filter(f => f.size <= MAX_FILE_SIZE);

    if (tooBig.length) {
      addToast(
        `${tooBig.length} file${tooBig.length > 1 ? 's' : ''} exceed 500 MB and were skipped.`,
        'error'
      );
    }
    if (!accepted.length) return;

    setFileEntries(prev => [
      ...prev,
      ...accepted.map(file => ({ file, blobUrl: URL.createObjectURL(file) })),
    ]);
  }, [addToast]);

  const removeFile = useCallback((idx) => {
    setFileEntries(prev => {
      URL.revokeObjectURL(prev[idx].blobUrl);
      return prev.filter((_, i) => i !== idx);
    });
  }, []);

  const clearAll = useCallback(() => {
    setFileEntries(prev => { prev.forEach(e => URL.revokeObjectURL(e.blobUrl)); return []; });
  }, []);

  const openPreview  = useCallback((i) => { setPreviewIndex(i); setPreviewOpen(true); }, []);
  const closePreview = useCallback(() => setPreviewOpen(false), []);

  const startUpload = useCallback(async () => {
    if (!fileEntries.length) { addToast('No files selected.', 'error'); return; }

    const entries   = [...fileEntries];
    const perPct    = new Array(entries.length).fill(0);
    // Track last flush time per file to throttle React state updates (~10 fps)
    const lastFlush = new Array(entries.length).fill(0);

    setFileProgress(entries.map(() => ({ pct: 0, done: false, ok: false, error: '', retrying: false })));
    setOverallPct(0);
    setStep('progress');

    const flushOverall = () =>
      Math.round(perPct.reduce((a, b) => a + b, 0) / entries.length);

    const updateFilePct = (i, pct) => {
      perPct[i] = pct;
      const now = Date.now();
      if (pct < 100 && now - lastFlush[i] < 100) return;
      lastFlush[i] = now;
      setFileProgress(prev => prev.map((p, idx) => idx === i ? { ...p, pct, retrying: false } : p));
      setOverallPct(flushOverall());
    };

    const markDone = (i, ok, error = '') => {
      perPct[i] = 100;
      setFileProgress(prev =>
        prev.map((p, idx) => idx === i ? { ...p, pct: 100, done: true, ok, error, retrying: false } : p)
      );
      setOverallPct(flushOverall());
    };

    const markRetrying = (i) => {
      setFileProgress(prev =>
        prev.map((p, idx) => idx === i ? { ...p, pct: 0, retrying: true } : p)
      );
    };

    // 30 s stall timeout — more responsive on mobile cellular connections
    const STALL_MS       = 30_000;
    const MAX_RETRY      = 3;
    // 1 concurrent on mobile prevents cellular connection starvation for large videos
    const isMobile       = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const MAX_CONCURRENT = isMobile ? 1 : 2;

    // Screen wake lock — prevents iOS/Android from sleeping and killing XHR mid-upload
    let wakeLock = null;
    try {
      if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
    } catch (_) { /* not supported or denied — continue without it */ }

    const uploadOne = (file, i, path, attempt = 0) => new Promise((resolve, reject) => {
      const contentType = file.type || guessContentType(file.name);
      const task = uploadBytesResumable(
        storageRef(storage, path), file, { contentType }
      );

      // Register so visibilitychange handler can cancel this if page is backgrounded
      activeTasksRef.current.push(task);
      const removeTask = () => {
        activeTasksRef.current = activeTasksRef.current.filter(t => t !== task);
      };

      let lastBytesTransferred = 0;
      let lastProgressTime     = Date.now();
      let stalledByUs          = false;

      const stallChecker = setInterval(() => {
        if (Date.now() - lastProgressTime > STALL_MS) {
          clearInterval(stallChecker);
          stalledByUs = true;
          try { task.cancel(); } catch (_) {}
        }
      }, 5_000);

      task.on(
        'state_changed',
        snap => {
          if (snap.bytesTransferred > lastBytesTransferred) {
            lastBytesTransferred = snap.bytesTransferred;
            lastProgressTime     = Date.now();
          }
          const total = snap.totalBytes;
          const pct   = total > 0 ? Math.round((snap.bytesTransferred / total) * 100) : 0;
          updateFilePct(i, pct);
        },
        err => {
          clearInterval(stallChecker);
          removeTask();
          const code        = err?.code ?? '';
          // 'cancel' covers: stall cancels AND page-backgrounded cancels from visibilitychange
          const isRetryable = stalledByUs ||
            code.includes('cancel') ||
            code.includes('network') ||
            code.includes('retry-limit-exceeded');
          if (isRetryable && attempt < MAX_RETRY) {
            markRetrying(i); // shows 🔄 Reconnecting… in the UI
            setTimeout(
              () => uploadOne(file, i, path, attempt + 1).then(resolve).catch(reject),
              1500 * (attempt + 1)
            );
          } else {
            markDone(i, false, friendlyErrorMsg(err));
            reject(err);
          }
        },
        () => {
          clearInterval(stallChecker);
          removeTask();
          markDone(i, true);
          resolve();
        }
      );
    });

    // Build queue with pre-generated paths (path is reused across retries)
    const queue = entries.map(({ file }, i) => ({
      file, i,
      path: `${STORAGE_FOLDER}/${Date.now()}_${i}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
    }));
    const resultMap = new Array(entries.length);

    await Promise.all(
      Array.from({ length: MAX_CONCURRENT }, async () => {
        while (queue.length) {
          const { file, i, path } = queue.shift();
          resultMap[i] = await uploadOne(file, i, path)
            .then(() => 'ok')
            .catch(() => 'fail');
        }
      })
    );

    wakeLock?.release().catch(() => {});
    activeTasksRef.current = [];
    setOverallPct(100);
    const failed = resultMap.filter(r => r === 'fail').length;
    if (failed === 0) {
      setTimeout(() => setStep('success'), 600);
    } else {
      addToast(
        `${entries.length - failed} uploaded, ${failed} failed.`,
        failed === entries.length ? 'error' : 'ok'
      );
    }
  }, [fileEntries, addToast]);

  const resetUpload = useCallback(() => {
    fileEntries.forEach(e => URL.revokeObjectURL(e.blobUrl));
    setFileEntries([]);
    setFileProgress([]);
    setOverallPct(0);
    setStep('upload');
  }, [fileEntries]);

  return (
    <>
      <div className="bg-canvas">
        <div className="bg-gradient" />
        <Sparkles />
      </div>

      <div className="page-wrap">
        <header className="site-header">
          <div className="hall-logos">
            <img
              src="https://firebasestorage.googleapis.com/v0/b/val-dinner.firebasestorage.app/o/logo%2FWhatsApp_Image_2026-03-21_at_2.47.55_PM-removebg-preview.png?alt=media&token=68c02ba3-b47c-4370-8286-1ddbbec345b5"
              alt="Canada Hall"
              className="hall-logo"
            />
            <span className="hall-logo-divider">✦</span>
            <img
              src="https://firebasestorage.googleapis.com/v0/b/val-dinner.firebasestorage.app/o/logo%2FWhatsApp_Image_2026-03-21_at_2.47.55_PM__1_-removebg-preview.png?alt=media&token=94780395-d6f2-4563-b846-bdc02c2e7c21"
              alt="Freedom Hall"
              className="hall-logo"
            />
          </div>
          <div className="header-badge">
            <span className="badge-dot" />
            Canada Hall &amp; Freedom Hall · UWI St. Augustine
          </div>
          <h1 className="site-title">
            <span className="title-script">Valedictory Dinner</span>
            <span className="title-year">2026</span>
          </h1>
          <p className="site-sub">
            A joint celebration of Canada Hall and Freedom Hall — two halls,
            one unforgettable night. Upload your photos &amp; videos to be
            featured in our highlight reel.
          </p>
          <div className="hall-tags">
            <span className="hall-tag hall-canada">🏛 Canada Hall</span>
            <span className="hall-tag hall-freedom">🏛 Freedom Hall</span>
          </div>
        </header>

        {step === 'upload' && (
          <UploadView
            fileEntries={fileEntries}
            onAddFiles={addFiles}
            onRemove={removeFile}
            onClearAll={clearAll}
            onUpload={startUpload}
            onPreview={openPreview}
          />
        )}

        {step === 'progress' && (
          <ProgressView
            fileEntries={fileEntries}
            fileProgress={fileProgress}
            overallPct={overallPct}
          />
        )}

        {step === 'success' && <SuccessView onUploadMore={resetUpload} />}

        <footer className="site-footer">
          <p>🎓 Canada Hall &amp; Freedom Hall · UWI St. Augustine · Valedictory Dinner 2026</p>
        </footer>
      </div>

      {previewOpen && (
        <PreviewModal
          entries={fileEntries}
          index={previewIndex}
          onClose={closePreview}
          onNavigate={setPreviewIndex}
        />
      )}

      <div className="toast-container" role="status" aria-live="polite">
        {toasts.map(t => (
          <div key={t.id} className={`toast toast-${t.type}`} role="alert">
            {t.type === 'error' ? '⚠ ' : '✓ '}{t.msg}
          </div>
        ))}
      </div>
    </>
  );
}
