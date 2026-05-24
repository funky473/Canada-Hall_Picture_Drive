import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './App.css';
import App from './App.jsx';
import GalleryApp from './gallery/GalleryApp.jsx';

const path = window.location.pathname;
const isUpload = path.startsWith('/upload');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {isUpload ? <App /> : <GalleryApp />}
  </StrictMode>,
);
