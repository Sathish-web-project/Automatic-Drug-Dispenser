import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..')
const BACKEND_DIR = path.join(ROOT_DIR, 'backend')
const BACKEND_PORT = Number(process.env.BACKEND_PORT || 4000)
const BACKEND_HEALTH_URL = process.env.VITE_BACKEND_URL
  ? new URL('/api/health', process.env.VITE_BACKEND_URL).toString()
  : `http://localhost:${BACKEND_PORT}/api/health`
const VITE_BIN = path.join(ROOT_DIR, 'node_modules', 'vite', 'bin', 'vite.js')

let backendProc = null
let frontendProc = null
let shuttingDown = false

async function isBackendReady() {
  try {
    const res = await fetch(BACKEND_HEALTH_URL, { signal: AbortSignal.timeout(1000) })
    return res.ok
  } catch {
    return false
  }
}

async function waitForBackend(timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline && !shuttingDown) {
    if (await isBackendReady()) return true
    await new Promise((r) => setTimeout(r, 250))
  }
  return false
}

function stopProcess(proc, signal = 'SIGTERM') {
  if (!proc || proc.killed || proc.exitCode !== null) return
  try {
    if (process.platform !== 'win32' && proc.pid) {
      // Negative PID signals the entire process group (tsx watch / npm / child node)
      process.kill(-proc.pid, signal)
    } else {
      proc.kill(signal)
    }
  } catch {
    try {
      proc.kill(signal)
    } catch {
      // already exited
    }
  }
}

function shutdown(code = 0) {
  if (shuttingDown) return
  shuttingDown = true
  stopProcess(frontendProc, 'SIGTERM')
  stopProcess(backendProc, 'SIGTERM')
  setTimeout(() => {
    stopProcess(frontendProc, 'SIGKILL')
    stopProcess(backendProc, 'SIGKILL')
    process.exit(code)
  }, 800).unref()
  if (!frontendProc && !backendProc) process.exit(code)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

async function main() {
  const hasBackend = fs.existsSync(path.join(BACKEND_DIR, 'package.json')) && fs.existsSync(path.join(BACKEND_DIR, 'node_modules'))

  if (hasBackend && !process.env.VITE_BACKEND_URL) {
    if (await isBackendReady()) {
      console.log(`[MediMate] Backend API already running on port ${BACKEND_PORT} — reusing it.`)
    } else {
      console.log(`[MediMate] Starting backend API on port ${BACKEND_PORT}...`)
      const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'
      backendProc = spawn(npmCmd, ['--prefix', 'backend', 'run', 'dev'], {
        cwd: ROOT_DIR,
        stdio: 'inherit',
        detached: process.platform !== 'win32',
      })
      backendProc.on('exit', (code) => {
        if (!shuttingDown && code && code !== 0) {
          console.error(`[MediMate] Backend API exited with code ${code}.`)
          shutdown(code)
        }
      })
      const ready = await waitForBackend(15_000)
      if (ready) {
        console.log(`[MediMate] Backend API ready on http://localhost:${BACKEND_PORT}`)
      } else if (!shuttingDown) {
        console.warn(`[MediMate] Backend API did not respond yet on ${BACKEND_HEALTH_URL}; starting frontend anyway.`)
      }
    }
  } else if (!hasBackend && !process.env.VITE_BACKEND_URL) {
    console.warn('[MediMate] backend/node_modules not found. Run "npm run install:all" so the API server can start.')
  }

  if (shuttingDown) return

  const viteArgs = process.argv.slice(2)
  frontendProc = spawn(process.execPath, [VITE_BIN, ...viteArgs], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    detached: process.platform !== 'win32',
  })
  frontendProc.on('exit', (code) => {
    shutdown(code ?? 0)
  })
}

main().catch((err) => {
  console.error('[MediMate] Failed to start dev environment:', err)
  shutdown(1)
})
