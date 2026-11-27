const express = require('express');
const cors    = require('cors');
const multer  = require('multer');
const { GoogleGenerativeAI } = require('@google/generative-ai');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.static('public'));

// In-memory history store
const extractionHistory = [];

// Multer — memory storage
const upload = multer({ storage: multer.memoryStorage() });

// Model priority list — tries each in order until one succeeds
const MODEL_PRIORITY = [
  'gemini-2.0-flash-lite',
  'gemini-2.0-flash',
  'gemini-1.5-flash-latest',
  'gemini-1.5-pro-latest'
];

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Convert multer files -> Gemini inline parts
function toImageParts(files) {
  return files.map(f => ({
    inlineData: { data: f.buffer.toString('base64'), mimeType: f.mimetype }
  }));
}

// Extraction system prompt
function extractionPrompt(label) {
  return `You are a precise product label data extraction assistant.
${label ? `Label: ${label}.` : ''}

I have given you one or more images of a product label (could be front, back, side).
Extract EVERY piece of text visible on the label. Do NOT fabricate anything. Do NOT omit anything.

Return ONLY a valid raw JSON object (no markdown fences, no extra commentary):
{
  "brandName": "exact brand name",
  "flavor": "exact flavor/variant, or null",
  "ingredients": ["ingredient 1", "ingredient 2"],
  "nutritionFacts": {
    "Serving Size": "...",
    "Energy": "...",
    "Protein": "...",
    "Carbohydrate": "...",
    "Total Sugars": "...",
    "Added Sugars": "...",
    "Total Fat": "...",
    "Saturated Fat": "...",
    "Trans Fat": "...",
    "Cholesterol": "...",
    "Sodium": "...",
    "Calcium": "...",
    "Vitamin A": "...",
    "Vitamin D": "...",
    "Zinc": "..."
  },
  "summary": "All other text: manufacturer info, claims, certifications, storage, barcode, FSSAI, etc."
}

Only include nutrition keys actually printed on the label. Use values exactly as printed.
Split comma-separated ingredients into individual array entries.`;
}

function parseGeminiResponse(text) {
  const cleaned = text.trim()
    .replace(/^```json[\s]*/i, '')
    .replace(/^```[\s]*/i, '')
    .replace(/```[\s]*$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

// Try each model in priority order; skip on 429/quota errors
async function generateWithFallback(parts) {
  let lastErr;
  for (const modelName of MODEL_PRIORITY) {
    try {
      console.log(`Trying model: ${modelName}`);
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent(parts);
      console.log(`Success with model: ${modelName}`);
      return result;
    } catch (err) {
      const msg = err.message || '';
      if (msg.includes('429') || msg.includes('quota') || msg.includes('RESOURCE_EXHAUSTED')) {
        console.warn(`Model ${modelName} quota exceeded, trying next...`);
        lastErr = err;
        continue;
      }
      throw err; // non-quota error — rethrow immediately
    }
  }
  throw new Error('All Gemini models are currently rate-limited. Please wait a minute and try again.');
}

// ── POST /api/extract — single product
app.post('/api/extract', upload.array('images', 10), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0)
      return res.status(400).json({ error: 'No images uploaded.' });

    const result = await generateWithFallback([extractionPrompt(''), ...toImageParts(req.files)]);
    const parsed = parseGeminiResponse(result.response.text());

    const entry = {
      id:         Date.now().toString(),
      timestamp:  new Date().toISOString(),
      type:       'analysis',
      data:       parsed,
      imageCount: req.files.length
    };
    extractionHistory.unshift(entry);

    res.json({ ...parsed, historyId: entry.id });
  } catch (err) {
    console.error('Extraction error:', err.message);
    const status = (err.message || '').includes('rate-limited') ? 429 : 500;
    res.status(status).json({ error: err.message });
  }
});

// ── POST /api/compare — two products
app.post('/api/compare',
  upload.fields([{ name: 'imagesA', maxCount: 10 }, { name: 'imagesB', maxCount: 10 }]),
  async (req, res) => {
    try {
      const filesA = req.files?.imagesA;
      const filesB = req.files?.imagesB;
      if (!filesA?.length || !filesB?.length)
        return res.status(400).json({ error: 'Upload images for both Product A and Product B.' });

      // Run sequentially to avoid parallel quota issues
      const rA = await generateWithFallback([extractionPrompt('Product A'), ...toImageParts(filesA)]);
      const rB = await generateWithFallback([extractionPrompt('Product B'), ...toImageParts(filesB)]);

      const dataA = parseGeminiResponse(rA.response.text());
      const dataB = parseGeminiResponse(rB.response.text());

      const entry = {
        id:        Date.now().toString(),
        timestamp: new Date().toISOString(),
        type:      'comparison',
        dataA, dataB,
        imageCountA: filesA.length,
        imageCountB: filesB.length
      };
      extractionHistory.unshift(entry);

      res.json({ productA: dataA, productB: dataB, historyId: entry.id });
    } catch (err) {
      console.error('Compare error:', err.message);
      const status = (err.message || '').includes('rate-limited') ? 429 : 500;
      res.status(status).json({ error: err.message });
    }
  }
);

// ── GET /api/history
app.get('/api/history', (_req, res) => res.json(extractionHistory));

// ── GET /api/history/:id
app.get('/api/history/:id', (req, res) => {
  const entry = extractionHistory.find(e => e.id === req.params.id);
  if (!entry) return res.status(404).json({ error: 'Not found.' });
  res.json(entry);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`✅ Server running → http://localhost:${PORT}`));
