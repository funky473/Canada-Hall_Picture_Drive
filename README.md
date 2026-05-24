# Canada Hall Valedictory Dinner 2026 — Upload Portal

A front-end upload page for collecting photos and videos from the Canada Hall Valedictory Dinner at UWI St. Augustine. Files upload **directly from the browser to Firebase Storage** — no sign-in required.

---

## Why Firebase Storage?

- No Google sign-in required — anyone with the link can upload
- Large video support with built-in resumable uploads
- Files stored in a dedicated Firebase bucket (not mixed with anyone's Google Drive)
- Generous free tier: 5 GB storage, 1 GB/day download
- Real-time upload progress per file

---

## Quick Setup (5 steps)

### Step 1 — Create a Firebase project

1. Go to https://console.firebase.google.com
2. Click **Add project** → name it (e.g. `canada-hall-val-dinner`) → Continue
3. Disable Google Analytics if you don't need it → **Create project**

---

### Step 2 — Enable Firebase Storage

1. In the left sidebar go to **Build → Storage**
2. Click **Get started**
3. Choose **Start in test mode** (we'll lock it down in Step 3) → Next
4. Pick a Cloud Storage location closest to Trinidad (e.g. `us-central1`) → **Done**

---

### Step 3 — Set Storage Rules (allow uploads without sign-in)

1. In Storage, click the **Rules** tab
2. Replace the rules with:

```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /valedictory-dinner-2026/{allPaths=**} {
      allow read:  if false;
      allow write: if request.resource.size < 500 * 1024 * 1024
                   && (request.resource.contentType.matches('image/.*')
                       || request.resource.contentType.matches('video/.*'));
    }
  }
}
```

3. Click **Publish**

This allows anyone to upload images/videos up to 500 MB each into the event folder, but prevents public reading (only you can view files in the console).

---

### Step 4 — Get your Firebase config

1. In the Firebase console, click the gear icon ⚙ → **Project settings**
2. Scroll to **Your apps** → click **</>** (Web) → Register app (name it anything)
3. Copy the `firebaseConfig` object — it looks like:

```js
const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project",
  storageBucket: "your-project.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123:web:abc123"
};
```

---

### Step 5 — Paste into index.html

Open `index.html` and find the `CONFIG` block:

```js
const CONFIG = {
  firebase: {
    apiKey:            'YOUR_API_KEY',
    authDomain:        'YOUR_PROJECT_ID.firebaseapp.com',
    ...
  },
  storageFolder: 'valedictory-dinner-2026',
};
```

Replace each `YOUR_*` value with the values from your `firebaseConfig`.

---

## Running the Page

Serve the file over HTTP (not file://) — use any of these:

**VS Code Live Server** (easiest):
Right-click `index.html` → Open with Live Server

**Python:**
```bash
python -m http.server 5500
```

**Node (already installed):**
```bash
npx http-server . -p 5500 -o
```

---

## Features

- Drag & drop or click to browse
- Thumbnail preview grid — click any thumbnail to open a full-screen preview modal
- Arrow key / button navigation between previewed files
- Videos play inline in the preview modal
- Concurrent resumable uploads to Firebase Storage
- Per-file progress bars + overall progress
- No Google sign-in required

## File Types Supported

Photos: JPG, PNG, GIF, WEBP, HEIC, AVIF
Videos: MP4, MOV, AVI, MKV, WEBM (up to 500 MB each)

---

## Viewing Uploaded Files

Go to **Firebase Console → Storage → Files → valedictory-dinner-2026** to see and download all uploaded files.
