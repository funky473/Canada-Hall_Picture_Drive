export default function SuccessView({ onUploadMore }) {
  return (
    <section className="step">
      <div className="card success-card">
        <div className="success-anim">🏅</div>
        <h2>Media submitted!</h2>
        <p>Your files have been added to the UWI Guild STA media drive. Thank you for contributing to UWI Games 2026!</p>
        <p className="success-note">
          <em>The highlight reel will be compiled and shared soon. 🎬</em>
        </p>
        <button className="btn btn-primary btn-large" onClick={onUploadMore}>
          Upload more files
        </button>
        <p className="contact-hint">
          Issues? Contact <strong>Henry Sylvester</strong> at{' '}
          <a href="tel:+14734239023">+1 (473) 423-9023</a>.
        </p>
      </div>
    </section>
  );
}
