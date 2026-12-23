#!/usr/bin/env node
/**
 * Unified B/S dev launcher for WenHe Plank:
 * 1. Checks whether the Python FastAPI + MediaPipe backend is already listening on 127.0.0.1:8788.
 * 2. If not, spawns `python3 -m server --no-https --port 8788 --no-tts` (or `python` on Windows).
 * 3. Launches Vite dev server on 0.0.0.0:3000 with /api and /ws proxied to 127.0.0.1:8788.
 * 4. Cleans up the backend child process when Vite exits or on SIGINT/SIGTERM.
 */
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import process from 'node:process';

const API_HOST = '127.0.0.1';
const API_PORT = Number(process.env.WENHE_HTTP_PORT || 8788);

function isPortOpen(host, port, timeoutMs = 400) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

function findPython() {
  const candidates =
    process.platform === 'win32'
      ? ['python', 'python3', 'py']
      : ['python3', 'python'];
  for (const bin of candidates) {
    const probe = spawnSync(bin, ['-c', 'import fastapi, uvicorn'], {
      stdio: 'ignore',
    });
    if (probe.status === 0) return bin;
  }
  return null;
}

async function waitForPort(host, port, maxMs = 15000) {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    if (await isPortOpen(host, port, 300)) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

async function main() {
  let pyProc = null;
  const alreadyUp = await isPortOpen(API_HOST, API_PORT);

  if (!alreadyUp) {
    const pyBin = findPython();
    if (pyBin) {
      const pyArgs = [
        '-m',
        'server',
        '--no-https',
        '--port',
        String(API_PORT),
        '--no-tts',
      ];
      pyProc = spawn(pyBin, pyArgs, {
        stdio: 'inherit',
        env: {
          ...process.env,
          PYTHONUNBUFFERED: '1',
          WENHE_HTTP_PORT: String(API_PORT),
        },
      });
      pyProc.on('exit', (code) => {
        if (code && code !== 0) {
          console.error(`[dev-with-server] Python backend exited with code ${code}`);
        }
        pyProc = null;
      });
      await waitForPort(API_HOST, API_PORT, 12000);
    } else {
      console.warn(
        '[dev-with-server] Python FastAPI environment not found; starting Vite only.'
      );
    }
  }

  const viteBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const viteArgs = ['vite', '--port=3000', '--host=0.0.0.0', ...process.argv.slice(2)];
  const viteProc = spawn(viteBin, viteArgs, {
    stdio: 'inherit',
    env: process.env,
  });

  const shutdown = (signal) => {
    if (pyProc && !pyProc.killed) {
      try {
        pyProc.kill(signal || 'SIGTERM');
      } catch {
        // ignore
      }
    }
    if (viteProc && !viteProc.killed) {
      try {
        viteProc.kill(signal || 'SIGTERM');
      } catch {
        // ignore
      }
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('exit', () => {
    if (pyProc && !pyProc.killed) {
      try {
        pyProc.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
  });

  viteProc.on('exit', (code) => {
    if (pyProc && !pyProc.killed) {
      try {
        pyProc.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error('[dev-with-server] Fatal error:', err);
  process.exit(1);
});
