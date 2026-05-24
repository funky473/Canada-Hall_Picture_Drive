export default function ProgressView({ fileEntries, fileProgress, overallPct }) {
  return (
    <section className="step">
      <div className="card progress-card">
        <h2 className="progress-title">
          <span className="spin">⏳</span>
          Uploading your memories…
        </h2>

        <div className="overall-progress">
          <div
            className="progress-track"
            role="progressbar"
            aria-label="Overall upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={overallPct}
          >
            <div className="progress-fill" style={{ width: `${overallPct}%` }} />
          </div>
          <span className="overall-pct-text">{overallPct}%</span>
        </div>

        <p className="upload-mobile-tip">
          📱 Keep this page open — locking your screen or switching apps may pause video uploads.
        </p>

        <div className="file-progress-list">
          {fileEntries.map((entry, i) => {
            const prog    = fileProgress[i] ?? { pct: 0, done: false, ok: false, error: '' };
            const isVideo = entry.file.type.startsWith('video/') || /\.(mp4|mov|avi|mkv|webm|m4v)$/i.test(entry.file.name);
            return (
              <div key={entry.blobUrl} className="fp-item">
                <div className="fp-header">
                  <span className="fp-type">{isVideo ? '🎬' : '📷'}</span>
                  <span className="fp-name" title={entry.file.name}>{entry.file.name}</span>
                  <span className="fp-pct">
                    {prog.retrying ? '🔄' : prog.done && !prog.ok ? 'Failed' : `${prog.pct}%`}
                  </span>
                </div>
                <div className="fp-track">
                  <div
                    className={`fp-fill${prog.done ? (prog.ok ? ' done' : ' error') : ''}`}
                    style={{ width: `${prog.pct}%` }}
                  />
                </div>
                {prog.retrying && (
                  <div className="fp-status retrying">🔄 Reconnecting…</div>
                )}
                {prog.done && (
                  <div className={`fp-status ${prog.ok ? 'ok' : 'err'}`}>
                    {prog.ok ? '✓ Uploaded' : `✗ ${prog.error}`}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <p className="contact-hint">
          If it fails or is taking too long, please contact{' '}
          <strong>Henry Sylvester</strong> at{' '}
          <a href="tel:+14734239023">+1 (473) 423-9023</a>.
        </p>
      </div>
    </section>
  );
}
