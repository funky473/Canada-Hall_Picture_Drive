import { useEffect, useRef } from 'react';

const SYMBOLS = ['✦', '✧', '★', '✶', '✸', '◆', '⬥', '●'];
const COLORS  = ['#f0c040', '#1a5fd4', '#cc2222', '#f0c040', '#ffe066', '#1a5fd4'];

export default function Sparkles() {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    for (let i = 0; i < 22; i++) {
      const s = document.createElement('div');
      s.className   = 'sparkle';
      s.textContent = SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
      s.style.setProperty('--fs', `${0.55 + Math.random() * 0.9}rem`);
      s.style.setProperty('--sc', COLORS[Math.floor(Math.random() * COLORS.length)]);
      s.style.left              = `${Math.random() * 100}%`;
      s.style.animationDuration = `${16 + Math.random() * 26}s`;
      s.style.animationDelay    = `${Math.random() * 20}s`;
      el.appendChild(s);
    }

    return () => { while (el.firstChild) el.removeChild(el.firstChild); };
  }, []);

  return <div ref={ref} />;
}
