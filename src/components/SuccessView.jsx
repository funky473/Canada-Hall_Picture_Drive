export default function SuccessView({ onUploadMore }) {
  return (
    <section className="step">
      <div className="card success-card">
        <div className="success-anim">🎉</div>
        <h2>All done!</h2>
        <p>Your memories have been saved. Thank you for sharing your night with Canada Hall!</p>
        <p className="success-note">
          <em>The highlight video will be compiled and shared soon. ✨</em>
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
