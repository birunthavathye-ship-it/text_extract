/* =================================================================
   Competition Crusher · app.js
   Full SPA: Analysis, Compare, History + Camera + Demo Data
   ================================================================= */

/* ── LocalStorage key */
const LS_KEY = 'cc_v2_history';

/* ── App State */
let historyData   = [];
let analysisFiles = [];
let compareFilesA = [];
let compareFilesB = [];
let cameraStream  = null;
let cameraBlobs   = [];   // captured photo blobs from camera

/* ─────────────────────────────────────────
   CAVIN'S DEMO DATA
   ───────────────────────────────────────── */
const DEMO_DATA = {
  brandName: "Cavin's",
  flavor:    "Kaju Butterscotch Milkshake",
  ingredients: [
    "Toned Milk (89%)",
    "Sugar",
    "Flavor (Nature Identical and Artificial Flavoring Substances)",
    "Stabilizers (INS 415, INS 452, INS 407)",
    "Sequestrant (INS 451(i))",
    "Iodized Salt",
    "Cashew Powder (0.05%)",
    "Emulsifier (INS 436)",
    "Mineral and Vitamin Premix (Zinc, Vitamin A and D)",
    "Synthetic Food Color (INS 110)"
  ],
  nutritionFacts: {
    "Serving Size":     "1 cup (200 ml)",
    "Energy (per 100ml)":    "108.6 kcal",
    "Protein (per 100ml)":   "3 g",
    "Carbohydrate (per 100ml)": "15 g",
    "Total Sugars (per 100ml)":  "14.8 g",
    "Added Sugars (per 100ml)":  "10.4 g",
    "Total Fat (per 100ml)":     "4.1 g",
    "Saturated Fat (per 100ml)": "2.7 g",
    "Trans Fat (per 100ml)":     "<0.1 g",
    "Cholesterol (per 100ml)":   "13 mg",
    "Sodium (per 100ml)":        "78.8 mg",
    "Calcium (per 100ml)":       "98.4 mg",
    "Vitamin A (per 100ml)":     "45 µg",
    "Vitamin D (per 100ml)":     "0.75 µg",
    "Zinc (per 100ml)":          "1.2 mg",
    "Energy (per 200ml)":        "217.3 kcal",
    "Protein (per 200ml)":       "6 g",
    "Total Fat (per 200ml)":     "8.2 g",
    "Carbohydrate (per 200ml)":  "30 g",
    "Calcium (per 200ml)":       "196.9 mg",
    "Sodium (per 200ml)":        "159.7 mg"
  },
  summary: `Product Type: UHT Treated Proprietary Food (Dairy Based Drink)
Net Quantity: 1 L
Allergen Advice: Contains Milk and Nut

Key Claims:
• 89% Milk, No added water
• Zinc supports healthy immune system
• Vitamin D & Calcium support strong bones
• Instant Energy
• No Added Preservatives

Usage: Shake well before use. Tastes great when served chilled. Pour & Drink.

Storage: Store in a cool & dry place away from direct sunlight. Needs no refrigeration till opened. After opening/breaking seal, store hygienically & continuously under refrigeration below 4°C and consume within 2 days.

Packaging: Paper based, fully recyclable carton

Manufactured by: CavinKare Private Ltd., SF No. 582, Bhavani to Anthiyur Main Road, Mylambadi, Kannadapalayam Post, Bhavani Taluk, Erode District - 638 314, Tamil Nadu, India
Marketed by: CavinKare Private Limited, No. 12, Poonamallee Road, Ekkattuthangal, Chennai - 600 032
FSSAI (Marketer): 10014042001362
FSSAI (Manufacturer): 10012042001121
Certification: ISO 22000 Certified Unit
Country of Origin: India
Barcode: 8902979051941
Consumer Care: 18004190671 | consumerfeedback@cavinkare.com`
};

/* ─────────────────────────────────────────
   UTILITY
   ───────────────────────────────────────── */
const $ = id => document.getElementById(id);

function showEl(id) { const e = $(id); if (e) e.classList.remove('hidden'); }
function hideEl(id) { const e = $(id); if (e) e.classList.add('hidden'); }
function fmtDate(iso) { return new Date(iso).toLocaleString(); }

function setLoading(spinnerId, btnId, loading, idleLabel) {
  const sp  = $(spinnerId);
  const btn = $(btnId);
  if (!sp || !btn) return;
  sp.style.display = loading ? 'block' : 'none';
  btn.disabled = loading;
  const lbl = btn.querySelector('.btn-label');
  if (lbl && !loading) lbl.textContent = idleLabel;
}

/* ─────────────────────────────────────────
   ROUTER
   ───────────────────────────────────────── */
function switchPage(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
  const pg = $('page-' + page); if (pg) pg.classList.add('active');
  const tb = $('tab-' + page);  if (tb) tb.classList.add('active');
  if (page === 'history') renderHistoryGrid();
}

/* ─────────────────────────────────────────
   PREVIEW STRIP
   ───────────────────────────────────────── */
function addFilesToStore(files, store, stripId) {
  Array.from(files).forEach(f => store.push(f));
  redrawStrip(store, stripId);
  updateBtns();
}

function redrawStrip(store, stripId) {
  const strip = $(stripId);
  if (!strip) return;
  strip.innerHTML = '';
  store.forEach((file, idx) => {
    const url = URL.createObjectURL(file);
    const div = document.createElement('div');
    div.className = 'preview-item';
    div.innerHTML = `
      <img src="${url}" alt="img ${idx+1}"/>
      <button class="rm-btn" title="Remove">✕</button>`;
    div.querySelector('.rm-btn').addEventListener('click', e => {
      e.stopPropagation();
      store.splice(idx, 1);
      redrawStrip(store, stripId);
      updateBtns();
    });
    strip.appendChild(div);
  });
}

function updateBtns() {
  const ab = $('analyseBtn');
  const cb = $('compareBtn');
  if (ab) ab.disabled = analysisFiles.length === 0;
  if (cb) cb.disabled = compareFilesA.length === 0 || compareFilesB.length === 0;
}

/* ─────────────────────────────────────────
   DRAG & DROP
   ───────────────────────────────────────── */
function wireDrop(zoneId, store, stripId) {
  const zone = $(zoneId);
  if (!zone) return;
  zone.addEventListener('dragenter',  e => { e.preventDefault(); zone.classList.add('drag-over'); });
  zone.addEventListener('dragover',   e => { e.preventDefault(); zone.classList.add('drag-over'); });
  zone.addEventListener('dragleave',  ()  => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    if (e.dataTransfer.files.length) addFilesToStore(e.dataTransfer.files, store, stripId);
  });
}

function wireInput(inputId, store, stripId) {
  const inp = $(inputId);
  if (!inp) return;
  inp.addEventListener('change', () => {
    if (inp.files.length) {
      addFilesToStore(inp.files, store, stripId);
      inp.value = '';   // reset so same file can be re-selected
    }
  });
}

/* ─────────────────────────────────────────
   ANALYSIS
   ───────────────────────────────────────── */
async function runAnalysis() {
  if (!analysisFiles.length) return;
  setLoading('analyseSpinner', 'analyseBtn', true, '');
  hideEl('analysisResults');
  try {
    const fd = new FormData();
    analysisFiles.forEach(f => fd.append('images', f));
    const res  = await fetch('/api/extract', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Extraction failed');
    renderAnalysis(data);
    showEl('analysisResults');
    $('analysisResults').scrollIntoView({ behavior: 'smooth', block: 'start' });
    saveHistory({ id: data.historyId || Date.now().toString(), timestamp: new Date().toISOString(), type: 'analysis', data, imageCount: analysisFiles.length });
  } catch (err) { alert('❌ ' + err.message); }
  finally { setLoading('analyseSpinner', 'analyseBtn', false, 'Analysis'); }
}

function renderAnalysis(d) {
  $('brandName').textContent = d.brandName || 'Unknown Brand';
  const fb = $('flavorBadge');
  fb.textContent   = d.flavor || '';
  fb.style.display = d.flavor ? 'inline-block' : 'none';
  fillIngredients('ingredientsTbody', d.ingredients);
  fillNutrition('nutritionTbody', d.nutritionFacts, true);
  $('summaryText').textContent = buildSummaryText(d.summary);
}

function buildSummaryText(s) {
  if (!s) return '—';
  if (typeof s === 'string') return s;
  // If it's an object (structured summary), flatten it
  return Object.entries(s).map(([k,v]) => {
    if (Array.isArray(v)) return `${k}:\n` + v.map(i => `  • ${i}`).join('\n');
    if (v && typeof v === 'object') return `${k}: ${JSON.stringify(v)}`;
    return `${k}: ${v}`;
  }).join('\n\n');
}

/* Load Demo */
function loadDemo() {
  renderAnalysis(DEMO_DATA);
  showEl('analysisResults');
  $('analysisResults').scrollIntoView({ behavior: 'smooth', block: 'start' });
  saveHistory({
    id:         'demo-' + Date.now(),
    timestamp:  new Date().toISOString(),
    type:       'analysis',
    data:       DEMO_DATA,
    imageCount: 0,
    isDemo:     true
  });
}

/* Load Demo Comparison (Cavin's vs itself for demo) */
function loadDemoComparison() {
  const demoB = { ...DEMO_DATA, flavor: 'Strawberry Milkshake', brandName: "Cavin's" };
  renderComparison(DEMO_DATA, demoB);
  showEl('compareResults');
  $('compareResults').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ─────────────────────────────────────────
   TABLE FILLS
   ───────────────────────────────────────── */
function fillIngredients(tbodyId, arr) {
  const tbody = $(tbodyId);
  if (!tbody) return;
  tbody.innerHTML = '';
  if (arr && arr.length) {
    arr.forEach((ing, i) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${i+1}</td><td>${ing}</td>`;
      tbody.appendChild(tr);
    });
  } else {
    tbody.innerHTML = '<tr><td colspan="2" style="color:var(--text-3)">No ingredients found.</td></tr>';
  }
}

function fillNutrition(tbodyId, facts, twoCol) {
  const tbody = $(tbodyId);
  if (!tbody) return;
  tbody.innerHTML = '';
  const entries = facts ? Object.entries(facts).filter(([,v]) => v != null && v !== '') : [];
  if (entries.length) {
    entries.forEach(([k, v]) => {
      const tr = document.createElement('tr');
      if (twoCol) {
        tr.innerHTML = `<td>${k}</td><td colspan="2">${v}</td>`;
      } else {
        tr.innerHTML = `<td>${k}</td><td>${v}</td>`;
      }
      tbody.appendChild(tr);
    });
  } else {
    tbody.innerHTML = `<tr><td colspan="${twoCol ? 3 : 2}" style="color:var(--text-3)">No nutrition facts found.</td></tr>`;
  }
}

/* ─────────────────────────────────────────
   COMPARE
   ───────────────────────────────────────── */
async function runComparison() {
  if (!compareFilesA.length || !compareFilesB.length) return;
  setLoading('compareSpinner', 'compareBtn', true, '');
  hideEl('compareResults');
  try {
    const fd = new FormData();
    compareFilesA.forEach(f => fd.append('imagesA', f));
    compareFilesB.forEach(f => fd.append('imagesB', f));
    const res  = await fetch('/api/compare', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Comparison failed');
    renderComparison(data.productA, data.productB);
    showEl('compareResults');
    $('compareResults').scrollIntoView({ behavior: 'smooth', block: 'start' });
    saveHistory({ id: data.historyId || Date.now().toString(), timestamp: new Date().toISOString(), type: 'comparison', dataA: data.productA, dataB: data.productB });
  } catch (err) { alert('❌ ' + err.message); }
  finally { setLoading('compareSpinner', 'compareBtn', false, '⚖️ Compare Products'); }
}

function renderComparison(a, b) {
  $('compareHeaderA').textContent = a.brandName || 'Product A';
  $('compareHeaderB').textContent = b.brandName || 'Product B';
  // Brand/Flavor
  $('cmpBrandA').textContent = a.brandName || '—';
  $('cmpBrandB').textContent = b.brandName || '—';
  const fa = $('cmpFlavorA'), fb = $('cmpFlavorB');
  fa.textContent   = a.flavor || ''; fa.style.display = a.flavor ? 'inline-block' : 'none';
  fb.textContent   = b.flavor || ''; fb.style.display = b.flavor ? 'inline-block' : 'none';
  // Ingredients
  fillIngredients('cmpIngA', a.ingredients);
  fillIngredients('cmpIngB', b.ingredients);
  // Nutrition
  fillNutrition('cmpNutA', a.nutritionFacts, false);
  fillNutrition('cmpNutB', b.nutritionFacts, false);
  // Summary
  $('cmpSumA').textContent = buildSummaryText(a.summary);
  $('cmpSumB').textContent = buildSummaryText(b.summary);
}

/* ─────────────────────────────────────────
   CAMERA
   ───────────────────────────────────────── */
async function openCamera() {
  cameraBlobs = [];
  $('cameraSnaps').innerHTML = '';
  hideEl('useCameraBtn');
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    $('cameraStream').srcObject = cameraStream;
    showEl('cameraModal');
  } catch (err) { alert('Could not access camera: ' + err.message); }
}

function snapPhoto() {
  const video  = $('cameraStream');
  const canvas = $('captureCanvas');
  canvas.width  = video.videoWidth  || 640;
  canvas.height = video.videoHeight || 480;
  canvas.getContext('2d').drawImage(video, 0, 0);
  canvas.toBlob(blob => {
    if (!blob) return;
    cameraBlobs.push(blob);
    const url = URL.createObjectURL(blob);
    const img = document.createElement('img');
    img.src = url; img.className = 'camera-snap-img'; img.title = 'Snap ' + cameraBlobs.length;
    $('cameraSnaps').appendChild(img);
    showEl('useCameraBtn');
  }, 'image/jpeg', 0.92);
}

function useCameraPhotos() {
  const files = cameraBlobs.map((b, i) => new File([b], `snap_${Date.now()}_${i}.jpg`, { type: 'image/jpeg' }));
  closeCamera();
  addFilesToStore(files, analysisFiles, 'previewStrip');
  switchPage('analysis');
}

function closeCamera() {
  if (cameraStream) { cameraStream.getTracks().forEach(t => t.stop()); cameraStream = null; }
  hideEl('cameraModal');
}

/* ─────────────────────────────────────────
   HISTORY — LocalStorage
   ───────────────────────────────────────── */
function loadHistory() {
  try { historyData = JSON.parse(localStorage.getItem(LS_KEY) || '[]'); }
  catch { historyData = []; }
}

function persistHistory() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(historyData)); } catch {}
}

function saveHistory(entry) {
  historyData = historyData.filter(e => e.id !== entry.id);
  historyData.unshift(entry);
  persistHistory();
}

function clearHistory() {
  if (!confirm('Clear all history?')) return;
  historyData = []; persistHistory(); renderHistoryGrid();
}

function filterHistory() {
  renderHistoryGrid(($('historySearch').value || '').trim().toLowerCase());
}

function renderHistoryGrid(filter) {
  const grid  = $('historyGrid');
  grid.querySelectorAll('.history-card').forEach(c => c.remove());

  let items = historyData;
  if (filter) items = items.filter(e => {
    const brands = e.type === 'analysis'
      ? (e.data?.brandName + ' ' + (e.data?.flavor || ''))
      : ((e.dataA?.brandName || '') + ' ' + (e.dataB?.brandName || ''));
    return brands.toLowerCase().includes(filter);
  });

  if (!items.length) { showEl('historyEmpty'); return; }
  hideEl('historyEmpty');

  items.forEach(entry => {
    const card = document.createElement('div');
    card.className = 'history-card type-' + entry.type;
    card.addEventListener('click', () => openHistoryModal(entry));

    if (entry.type === 'analysis') {
      card.innerHTML = `
        <div class="hcard-type">📸 Analysis${entry.isDemo ? ' · Demo' : ''}</div>
        <div class="hcard-brand">${entry.data?.brandName || 'Unknown'}</div>
        <div class="hcard-flavor">${entry.data?.flavor || ''}</div>
        <div class="hcard-meta">🕓 ${fmtDate(entry.timestamp)} &nbsp;·&nbsp; ${entry.imageCount || 0} image(s)</div>
        <span class="hcard-cached">⚡ Cached</span>`;
    } else {
      card.innerHTML = `
        <div class="hcard-type">⚖️ Comparison</div>
        <div class="hcard-brand">${entry.dataA?.brandName || '?'} <span style="color:var(--text-3)">vs</span> ${entry.dataB?.brandName || '?'}</div>
        <div class="hcard-meta">🕓 ${fmtDate(entry.timestamp)}</div>
        <span class="hcard-cached">⚡ Cached</span>`;
    }
    grid.appendChild(card);
  });
}

/* ─────────────────────────────────────────
   HISTORY DETAIL MODAL
   ───────────────────────────────────────── */
function openHistoryModal(entry) {
  $('historyModalTitle').textContent = entry.type === 'analysis'
    ? `${entry.data?.brandName || 'Analysis'} — ${fmtDate(entry.timestamp)}`
    : `Comparison — ${fmtDate(entry.timestamp)}`;

  $('historyModalContent').innerHTML = entry.type === 'analysis'
    ? buildDetailHTML(entry.data)
    : `<div style="display:grid;grid-template-columns:1fr 1fr;gap:1.25rem">
         <div><p style="color:var(--blue);font-weight:700;margin-bottom:.75rem">Product A</p>${buildDetailHTML(entry.dataA)}</div>
         <div><p style="color:var(--teal);font-weight:700;margin-bottom:.75rem">Product B</p>${buildDetailHTML(entry.dataB)}</div>
       </div>`;

  showEl('historyModal');
}

function buildDetailHTML(d) {
  const ings = (d?.ingredients || []).map((i, idx) => `<tr><td>${idx+1}</td><td>${i}</td></tr>`).join('') || '<tr><td colspan="2">—</td></tr>';
  const nuts = Object.entries(d?.nutritionFacts || {}).filter(([,v]) => v).map(([k,v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('') || '<tr><td colspan="2">—</td></tr>';
  return `
    <div class="hm-section">
      <h4>Brand &amp; Flavor</h4>
      <strong>${d?.brandName || '—'}</strong>
      ${d?.flavor ? `<span class="flavor-badge" style="margin-left:.5rem;font-size:.8rem">${d.flavor}</span>` : ''}
    </div>
    <div class="hm-section">
      <h4>Ingredients</h4>
      <table class="data-table"><thead><tr><th>#</th><th>Ingredient</th></tr></thead><tbody>${ings}</tbody></table>
    </div>
    <div class="hm-section">
      <h4>Nutrition Facts</h4>
      <table class="data-table"><thead><tr><th>Nutrient</th><th>Amount</th></tr></thead><tbody>${nuts}</tbody></table>
    </div>
    <div class="hm-section">
      <h4>Additional Info</h4>
      <p class="summary-text">${buildSummaryText(d?.summary)}</p>
    </div>`;
}

function closeHistoryModal() { hideEl('historyModal'); }

/* ─────────────────────────────────────────
   INIT
   ───────────────────────────────────────── */
(function init() {
  loadHistory();

  // Drop zones
  wireDrop('dropZone',  analysisFiles, 'previewStrip');
  wireDrop('dropZoneA', compareFilesA, 'previewStripA');
  wireDrop('dropZoneB', compareFilesB, 'previewStripB');

  // File inputs
  wireInput('fileInput',  analysisFiles, 'previewStrip');
  wireInput('fileInputA', compareFilesA, 'previewStripA');
  wireInput('fileInputB', compareFilesB, 'previewStripB');

  // Analyse button
  $('analyseBtn').addEventListener('click', runAnalysis);

  // Compare button
  $('compareBtn').addEventListener('click', runComparison);

  // Demo buttons
  $('demoBtn')   .addEventListener('click', loadDemo);
  $('demoCmpBtn').addEventListener('click', loadDemoComparison);

  // Camera button
  $('cameraBtn')    .addEventListener('click', openCamera);
  $('snapBtn')      .addEventListener('click', snapPhoto);
  $('useCameraBtn') .addEventListener('click', useCameraPhotos);
  $('closeCameraBtn')  .addEventListener('click', closeCamera);
  $('cancelCameraBtn') .addEventListener('click', closeCamera);

  // History modal close
  $('closeHistoryBtn').addEventListener('click', closeHistoryModal);

  // Close modals on overlay click
  $('cameraModal') .addEventListener('click', e => { if (e.target === $('cameraModal'))  closeCamera(); });
  $('historyModal').addEventListener('click', e => { if (e.target === $('historyModal')) closeHistoryModal(); });
})();
