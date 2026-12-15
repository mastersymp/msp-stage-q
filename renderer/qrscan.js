// Scan a QR code with the tablet's camera (StageQ GO: "Scan QR code" in StageQ Remote).
// Uses the built-in BarcodeDetector where there is one (Android Chrome) and the bundled
// jsQR decoder everywhere else (iPad Safari has no BarcodeDetector).
// scanQr() resolves with the text of the first QR code seen, or null if cancelled.

let jsqrLoading = null;
function loadJsQr() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  if (!jsqrLoading) {
    jsqrLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = new URL('./vendor/jsQR.min.js', import.meta.url).href;
      s.onload = () => (window.jsQR ? resolve(window.jsQR) : reject(new Error('QR decoder did not load')));
      s.onerror = () => { jsqrLoading = null; reject(new Error('QR decoder did not load')); };
      document.head.appendChild(s);
    });
  }
  return jsqrLoading;
}

async function makeDetector() {
  try {
    if ('BarcodeDetector' in window) {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (formats.includes('qr_code')) {
        const d = new window.BarcodeDetector({ formats: ['qr_code'] });
        return async (video) => { const r = await d.detect(video); return r[0]?.rawValue || null; };
      }
    }
  } catch { /* fall through to jsQR */ }
  const jsQR = await loadJsQr();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) return null;
    // Decode a scaled-down frame: faster, and plenty for a QR code on a screen.
    const scale = Math.min(1, 640 / Math.max(w, h));
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data || null;
  };
}

export function canScanQr() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext);
}

export function scanQr({ hint = 'Point the camera at the QR code' } = {}) {
  return new Promise((resolve, reject) => {
    const box = document.createElement('div');
    box.className = 'qr-scan';
    box.innerHTML = `
      <video playsinline muted autoplay></video>
      <div class="qr-frame"></div>
      <p class="qr-hint"></p>
      <button class="qr-cancel">Cancel</button>`;
    box.querySelector('.qr-hint').textContent = hint;
    document.body.appendChild(box);
    const video = box.querySelector('video');
    let stream = null, done = false, timer = 0;
    const finish = (val, err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (stream) for (const t of stream.getTracks()) t.stop();
      box.remove();
      if (err) reject(err); else resolve(val);
    };
    box.querySelector('.qr-cancel').addEventListener('click', () => finish(null));
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      } catch (e) {
        const msg = /NotAllowed|Permission|Security/i.test(e.name || e.message)
          ? 'The camera is blocked. Allow the camera for this app in the tablet\'s settings, then try again.'
          : `Can't open the camera: ${e.message || e.name}`;
        finish(null, new Error(msg));
        return;
      }
      if (done) { for (const t of stream.getTracks()) t.stop(); return; }
      video.srcObject = stream;
      try { await video.play(); } catch { /* autoplay attr covers it */ }
      let detect;
      try { detect = await makeDetector(); } catch (e) { finish(null, e); return; }
      const tick = async () => {
        if (done) return;
        let text = null;
        try { text = await detect(video); } catch { /* frame not ready */ }
        if (text) { finish(text); return; }
        timer = setTimeout(tick, 120);
      };
      tick();
    })();
  });
}

// "http://192.168.1.20:8640/?pin=1234" -> { addr: '192.168.1.20:8640', pin: '1234' }, else null.
export function parseRemoteQr(text) {
  try {
    const u = new URL(String(text).trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname) return null;
    const pin = u.searchParams.get('pin') || '';
    if (pin && !/^\d{4,8}$/.test(pin)) return null;
    return { addr: u.port ? `${u.hostname}:${u.port}` : u.hostname, pin };
  } catch { return null; }
}
