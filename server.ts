import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const FLASK_HOST = '127.0.0.1';
const FLASK_PORT = Number(process.env.FLASK_PORT || 5001);
const RAW_EXTERNAL_PYTHON_API_URL = (process.env.PYTHON_API_URL || '').trim();
let EXTERNAL_PYTHON_API_URL = '';
if (RAW_EXTERNAL_PYTHON_API_URL) {
  const parsed = new URL(RAW_EXTERNAL_PYTHON_API_URL);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid PYTHON_API_URL protocol: ${parsed.protocol}`);
  }
  EXTERNAL_PYTHON_API_URL = RAW_EXTERNAL_PYTHON_API_URL;
}

type BackendStatus = 'starting' | 'bootstrapping' | 'ready' | 'missing_deps' | 'error';

let flaskProcess: ChildProcess | null = null;
let backendStatus: BackendStatus = 'starting';
let backendDetail = 'Starting Python Flask analytics backend...';
let bootstrapStarted = false;
let consecutiveCrashCount = 0;
let shuttingDown = false;

function resolvePythonExecutable(): string {
  const venvCandidates = [
    path.resolve(__dirname, 'backend', '.venv', 'bin', 'python'),
    path.resolve(__dirname, 'backend', 'venv', 'bin', 'python'),
    path.resolve(__dirname, '.venv', 'bin', 'python'),
  ];
  for (const candidate of venvCandidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return 'python3';
}

function checkPythonDependencies(pythonBin: string): { ok: boolean; detail: string } {
  const res = spawnSync(
    pythonBin,
    ['-c', 'import flask, pandas, numpy, matplotlib, reportlab; print("OK")'],
    { encoding: 'utf-8', timeout: 8000 },
  );
  if (res.status === 0) {
    return { ok: true, detail: 'Python dependencies verified.' };
  }
  const errText = (res.stderr || res.error?.message || 'Unknown Python import error').trim();
  return { ok: false, detail: errText };
}

function canAutoInstallWithApt(): boolean {
  if (process.env.DISABLE_PYTHON_AUTO_INSTALL === 'true') return false;
  const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
  return isRoot && fs.existsSync('/usr/bin/apt-get');
}

function bootstrapPythonWithApt(): void {
  if (bootstrapStarted || shuttingDown) return;
  bootstrapStarted = true;
  backendStatus = 'bootstrapping';
  backendDetail =
    'Installing Python analytics packages (Flask, Pandas, NumPy, Matplotlib, ReportLab)...';
  console.log(`[server] ${backendDetail}`);

  const installProc = spawn(
    'sh',
    [
      '-c',
      'apt-get update && apt-get install -y --no-install-recommends python3-flask python3-pandas python3-numpy python3-matplotlib python3-reportlab',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  installProc.stdout?.on('data', (chunk: Buffer) => {
    const line = chunk.toString().trim().split('\n').pop();
    if (line) console.log(`[python-setup] ${line}`);
  });

  installProc.stderr?.on('data', (chunk: Buffer) => {
    const line = chunk.toString().trim().split('\n').pop();
    if (line) console.error(`[python-setup] ${line}`);
  });

  installProc.on('exit', (code) => {
    if (shuttingDown) return;
    if (code === 0) {
      console.log('[server] Python dependencies installed successfully. Launching Flask backend...');
      startFlaskBackend();
    } else {
      backendStatus = 'missing_deps';
      backendDetail =
        'Automatic Python package installation failed. Start the Flask backend separately (`pip install -r backend/requirements.txt && python backend/app.py`) and configure PYTHON_API_URL or VITE_API_BASE_URL.';
      console.error(`[server] ${backendDetail}`);
    }
  });
}

function startFlaskBackend(): void {
  if (shuttingDown || EXTERNAL_PYTHON_API_URL) return;

  const pythonBin = resolvePythonExecutable();
  const depCheck = checkPythonDependencies(pythonBin);
  if (!depCheck.ok) {
    console.warn(`[server] Missing Python dependencies (${depCheck.detail})`);
    if (canAutoInstallWithApt()) {
      bootstrapPythonWithApt();
    } else {
      backendStatus = 'missing_deps';
      backendDetail =
        'Python runtime dependencies (Flask, Pandas, NumPy, Matplotlib, ReportLab) are not installed in this container. Run the Flask backend separately (`pip install -r backend/requirements.txt && python backend/app.py`) and set PYTHON_API_URL or VITE_API_BASE_URL.';
    }
    return;
  }

  const backendScript = path.resolve(__dirname, 'backend', 'app.py');
  backendStatus = 'starting';
  backendDetail = 'Starting Python Flask analytics backend...';

  flaskProcess = spawn(pythonBin, [backendScript], {
    cwd: path.resolve(__dirname, 'backend'),
    env: {
      ...process.env,
      FLASK_PORT: String(FLASK_PORT),
      PYTHONUNBUFFERED: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let recentStderr = '';

  flaskProcess.stdout?.on('data', (chunk: Buffer) => {
    const text = chunk.toString().trim();
    if (text) console.log(`[flask] ${text}`);
  });

  flaskProcess.stderr?.on('data', (chunk: Buffer) => {
    const text = chunk.toString().trim();
    if (text) {
      recentStderr = text.slice(-500);
      console.error(`[flask] ${text}`);
    }
  });

  flaskProcess.on('exit', (code) => {
    flaskProcess = null;
    if (shuttingDown) return;

    consecutiveCrashCount += 1;
    if (consecutiveCrashCount >= 3) {
      backendStatus = 'error';
      backendDetail = recentStderr
        ? `Python Flask backend failed to stay running: ${recentStderr}`
        : `Python Flask backend exited repeatedly with code ${code}.`;
      console.error(`[server] Stopping restart loop: ${backendDetail}`);
      return;
    }

    backendStatus = 'starting';
    console.warn(`[server] Flask backend exited with code ${code}; restarting in 1.5s...`);
    setTimeout(startFlaskBackend, 1500);
  });
}

function getTargetUrl(): URL {
  if (EXTERNAL_PYTHON_API_URL) {
    return new URL(EXTERNAL_PYTHON_API_URL);
  }
  return new URL(`http://${FLASK_HOST}:${FLASK_PORT}`);
}

function checkFlaskHealth(): Promise<boolean> {
  const target = getTargetUrl();
  const client = target.protocol === 'https:' ? https : http;
  return new Promise((resolve) => {
    const req = client.get(
      {
        hostname: target.hostname,
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        path: `${target.pathname.replace(/\/$/, '')}/api/health`,
        timeout: 1200,
      },
      (res) => {
        res.resume();
        const ok = res.statusCode !== undefined && res.statusCode < 500;
        if (ok) {
          consecutiveCrashCount = 0;
        }
        resolve(ok);
      },
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function getBackendStatus(): BackendStatus {
  return backendStatus;
}

async function ensureFlaskReady(timeoutMs = 8000): Promise<{
  ready: boolean;
  code: string;
  message: string;
}> {
  const statusNow = getBackendStatus();
  if (statusNow === 'ready') {
    return { ready: true, code: 'OK', message: 'Ready' };
  }
  if (statusNow === 'bootstrapping') {
    return {
      ready: false,
      code: 'PYTHON_BOOTSTRAPPING',
      message:
        'Installing Python analytics packages (Flask, Pandas, NumPy, Matplotlib, ReportLab). Please retry in ~60 seconds.',
    };
  }
  if (statusNow === 'missing_deps') {
    return {
      ready: false,
      code: 'PYTHON_DEPS_MISSING',
      message: backendDetail,
    };
  }
  if (statusNow === 'error') {
    return {
      ready: false,
      code: 'PYTHON_BACKEND_ERROR',
      message: backendDetail,
    };
  }

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const current = getBackendStatus();
    if (current === 'bootstrapping' || current === 'missing_deps' || current === 'error') {
      return ensureFlaskReady(0);
    }
    if (await checkFlaskHealth()) {
      backendStatus = 'ready';
      backendDetail = 'Connected to Python Flask analytics service.';
      return { ready: true, code: 'OK', message: 'Ready' };
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  return {
    ready: false,
    code: 'PYTHON_BACKEND_TIMEOUT',
    message:
      'Python analytics service did not respond in time. Verify that Flask is running on port 5001 or retry shortly.',
  };
}

function proxyToFlask(req: Request, res: Response): void {
  const target = getTargetUrl();
  const client = target.protocol === 'https:' ? https : http;
  const basePath = target.pathname.replace(/\/$/, '');
  const isLongJob =
    req.originalUrl.startsWith('/api/upload') ||
    req.originalUrl.startsWith('/api/clean') ||
    req.originalUrl.startsWith('/api/reports/pdf');
  const timeoutMs = isLongJob ? 90000 : 30000;

  const proxyReq = client.request(
    {
      hostname: target.hostname,
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      path: `${basePath}${req.originalUrl}`,
      method: req.method,
      headers: {
        ...req.headers,
        host: target.host,
      },
      timeout: timeoutMs,
    },
    (proxyRes) => {
      res.status(proxyRes.statusCode || 502);
      Object.entries(proxyRes.headers).forEach(([key, value]) => {
        if (value !== undefined) {
          res.setHeader(key, value);
        }
      });
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('timeout', () => {
    proxyReq.destroy();
    if (!res.headersSent) {
      res.status(504).json({
        error: 'Python analytics request timed out while processing the dataset.',
        code: 'PROXY_TIMEOUT',
      });
    }
  });

  proxyReq.on('error', (err) => {
    if (!EXTERNAL_PYTHON_API_URL) {
      backendStatus = 'starting';
    }
    console.error('[proxy] Error forwarding request to Flask:', err.message);
    if (!res.headersSent) {
      res.status(503).json({
        error: 'Python analytics service is temporarily unavailable. Please retry.',
        code: 'PROXY_ERROR',
      });
    }
  });

  req.pipe(proxyReq);
}

async function createApp(): Promise<void> {
  if (EXTERNAL_PYTHON_API_URL) {
    console.log(`[server] Using external Python Flask backend at ${EXTERNAL_PYTHON_API_URL}`);
    backendStatus = 'starting';
  } else {
    startFlaskBackend();
  }

  const app = express();
  app.set('trust proxy', true);

  app.use('/api', async (req: Request, res: Response) => {
    const status = await ensureFlaskReady();
    if (!status.ready) {
      res.status(503).json({
        error: status.message,
        code: status.code,
      });
      return;
    }
    proxyToFlask(req, res);
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[server] SalesInsight listening on http://0.0.0.0:${PORT}`);
    void ensureFlaskReady(5000);
  });

  const shutdown = () => {
    shuttingDown = true;
    if (flaskProcess && !flaskProcess.killed) {
      flaskProcess.kill('SIGTERM');
    }
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('exit', () => {
    shuttingDown = true;
    if (flaskProcess && !flaskProcess.killed) {
      flaskProcess.kill('SIGTERM');
    }
  });

  fs.mkdirSync(path.resolve(__dirname, 'backend', 'uploads'), { recursive: true });
  fs.mkdirSync(path.resolve(__dirname, 'backend', 'outputs'), { recursive: true });
}

createApp().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
