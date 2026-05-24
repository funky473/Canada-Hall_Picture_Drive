import { initializeApp } from 'firebase/app';
import { getStorage } from 'firebase/storage';
import { getAuth } from 'firebase/auth';

const firebaseConfig = {
  apiKey:            'AIzaSyCp0zN0pVB12SVa0UC0IGkPF-MD_L87hi4',
  authDomain:        'val-dinner.firebaseapp.com',
  projectId:         'val-dinner',
  storageBucket:     'val-dinner.firebasestorage.app',
  messagingSenderId: '853573643645',
  appId:             '1:853573643645:web:602dcc420a44981e7cb014',
};

export const STORAGE_FOLDER = 'valedictory-dinner-2026';

const app = initializeApp(firebaseConfig);
export const storage = getStorage(app);
export const auth    = getAuth(app);
