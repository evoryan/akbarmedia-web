import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  initialSiteConfig,
  initialPromotions,
  initialPackages,
  initialInstallationServices,
  initialTestimonials,
  initialCoverageAreas,
  initialLeads,
} from './src/data/defaultData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Allow custom DB path via env var or default to the app directory (never depends on PM2/systemd cwd)
const DATA_FILE = process.env.DB_FILE_PATH || path.join(__dirname, 'db.json');

// Helper to get db state
const getDbData = () => {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const content = fs.readFileSync(DATA_FILE, 'utf-8');
      if (content && content.trim().length > 0) {
        const parsed = JSON.parse(content);
        return {
          siteConfig: parsed.siteConfig || initialSiteConfig,
          promotions: Array.isArray(parsed.promotions) ? parsed.promotions : initialPromotions,
          packages: Array.isArray(parsed.packages) ? parsed.packages : initialPackages,
          services: Array.isArray(parsed.services) ? parsed.services : initialInstallationServices,
          testimonials: Array.isArray(parsed.testimonials) ? parsed.testimonials : initialTestimonials,
          coverageAreas: Array.isArray(parsed.coverageAreas) ? parsed.coverageAreas : initialCoverageAreas,
          leads: Array.isArray(parsed.leads) ? parsed.leads : initialLeads,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        };
      }
    }
  } catch (err) {
    console.error('Error reading db.json:', err);
  }

  // Fallback / Initial seed
  const defaultData = {
    siteConfig: initialSiteConfig,
    promotions: initialPromotions,
    packages: initialPackages,
    services: initialInstallationServices,
    testimonials: initialTestimonials,
    coverageAreas: initialCoverageAreas,
    leads: initialLeads,
    updatedAt: new Date().toISOString(),
  };

  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(defaultData, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error initializing db.json:', err);
  }

  return defaultData;
};

// Atomic helper to save db state reliably to VPS disk
const saveDbData = (data: any): { ok: boolean; error?: string } => {
  const tempFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    data.updatedAt = new Date().toISOString();
    fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tempFile, DATA_FILE);
    return { ok: true };
  } catch (err: any) {
    console.error('Error writing to db.json:', err);
    try {
      if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
    } catch {
      // Ignore cleanup errors
    }
    try {
      // Direct write fallback if rename fails across mounts
      fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
      return { ok: true };
    } catch (fallbackErr: any) {
      return { ok: false, error: fallbackErr?.message || 'Gagal menulis file db.json di VPS' };
    }
  }
};

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Enable CORS & JSON body parsing for VPS reverse proxy / multi-origin access
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Cache-Control, Pragma');
    if (req.method === 'OPTIONS') {
      res.sendStatus(200);
      return;
    }
    next();
  });

  // Never expose server database file or PHP fallback source via Express
  app.use((req, res, next) => {
    const reqPath = req.path.toLowerCase();
    if (
      reqPath === '/db.json' ||
      reqPath.endsWith('/db.json') ||
      reqPath.endsWith('.tmp') ||
      reqPath === '/api.php' ||
      reqPath.endsWith('/api.php') ||
      reqPath === '/.htaccess'
    ) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    next();
  });

  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  // Disable caching on all API routes so browsers always get fresh VPS server data
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
    next();
  });

  // Health & DB Diagnostics endpoint (uses probe file so db.json is never rewritten on GET)
  app.get('/api/status', (_req, res) => {
    let writable = false;
    const probeFile = `${DATA_FILE}.probe`;
    try {
      const dir = path.dirname(DATA_FILE);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(probeFile, 'ok', 'utf-8');
      fs.unlinkSync(probeFile);
      writable = true;
    } catch {
      try {
        if (fs.existsSync(probeFile)) fs.unlinkSync(probeFile);
      } catch {
        // Ignore cleanup errors
      }
      writable = false;
    }
    res.json({
      status: 'online',
      engine: 'vps_express_node',
      dbPath: DATA_FILE,
      writable,
      serverTime: new Date().toISOString(),
    });
  });

  // API REST Endpoints
  app.get('/api/data', (_req, res) => {
    const data = getDbData();
    res.json(data);
  });

  app.post('/api/site-config', (req, res) => {
    const data = getDbData();
    data.siteConfig = req.body;
    const result = saveDbData(data);
    if (!result.ok) {
      res.status(500).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, siteConfig: data.siteConfig, updatedAt: data.updatedAt });
  });

  app.post('/api/promotions', (req, res) => {
    const data = getDbData();
    data.promotions = req.body;
    const result = saveDbData(data);
    if (!result.ok) {
      res.status(500).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, promotions: data.promotions, updatedAt: data.updatedAt });
  });

  app.post('/api/packages', (req, res) => {
    const data = getDbData();
    data.packages = req.body;
    const result = saveDbData(data);
    if (!result.ok) {
      res.status(500).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, packages: data.packages, updatedAt: data.updatedAt });
  });

  app.post('/api/services', (req, res) => {
    const data = getDbData();
    data.services = req.body;
    const result = saveDbData(data);
    if (!result.ok) {
      res.status(500).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, services: data.services, updatedAt: data.updatedAt });
  });

  app.post('/api/testimonials', (req, res) => {
    const data = getDbData();
    data.testimonials = req.body;
    const result = saveDbData(data);
    if (!result.ok) {
      res.status(500).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, testimonials: data.testimonials, updatedAt: data.updatedAt });
  });

  app.post('/api/coverage', (req, res) => {
    const data = getDbData();
    data.coverageAreas = req.body;
    const result = saveDbData(data);
    if (!result.ok) {
      res.status(500).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, coverageAreas: data.coverageAreas, updatedAt: data.updatedAt });
  });

  app.post('/api/leads', (req, res) => {
    const data = getDbData();
    data.leads = req.body;
    const result = saveDbData(data);
    if (!result.ok) {
      res.status(500).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, leads: data.leads, updatedAt: data.updatedAt });
  });

  app.post('/api/leads/add', (req, res) => {
    const data = getDbData();
    const newLead = {
      ...req.body,
      id: 'lead-' + Date.now(),
      status: 'Baru',
      createdAt: new Date().toLocaleString('id-ID', {
        dateStyle: 'short',
        timeStyle: 'short',
      }),
    };
    data.leads = [newLead, ...(data.leads || [])];
    const result = saveDbData(data);
    if (!result.ok) {
      res.status(500).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, newLead, leads: data.leads, updatedAt: data.updatedAt });
  });

  app.post('/api/reset', (_req, res) => {
    const defaultData = {
      siteConfig: initialSiteConfig,
      promotions: initialPromotions,
      packages: initialPackages,
      services: initialInstallationServices,
      testimonials: initialTestimonials,
      coverageAreas: initialCoverageAreas,
      leads: initialLeads,
      updatedAt: new Date().toISOString(),
    };
    const result = saveDbData(defaultData);
    if (!result.ok) {
      res.status(500).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, data: defaultData });
  });

  app.post('/api/import', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const current = getDbData();
    const newData = {
      siteConfig: body.siteConfig && typeof body.siteConfig === 'object' ? body.siteConfig : current.siteConfig,
      promotions: Array.isArray(body.promotions) ? body.promotions : current.promotions,
      packages: Array.isArray(body.packages) ? body.packages : current.packages,
      services: Array.isArray(body.services) ? body.services : current.services,
      testimonials: Array.isArray(body.testimonials) ? body.testimonials : current.testimonials,
      coverageAreas: Array.isArray(body.coverageAreas)
        ? body.coverageAreas
        : Array.isArray(body.coverage)
        ? body.coverage
        : current.coverageAreas,
      leads: Array.isArray(body.leads) ? body.leads : current.leads,
      updatedAt: new Date().toISOString(),
    };
    const result = saveDbData(newData);
    if (!result.ok) {
      res.status(500).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, data: newData });
  });

  // Serve static assets from public folder (relative to app directory)
  app.use(express.static(path.join(__dirname, 'public')));

  const distPath = path.join(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server active on http://0.0.0.0:${PORT} (VPS Express Backend, DB: ${DATA_FILE})`);
  });
}

startServer();
