import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..')

const args = process.argv.slice(2)
const DRY_RUN = args.includes('--dry-run')
const ONCE = args.includes('--once')
const delayArg = args.find((a) => a.startsWith('--debounce='))
const DEBOUNCE_MS = Math.max(3_000, Number(delayArg?.split('=')[1] || 15) * 1000)

const IGNORED_PARTS = new Set([
  '.git',
  'node_modules',
  'dist',
  '.vite',
  '.cache',
  'data',
  'uploads',
  'logs',
])

const BLOCKED_FILE_PATTERNS = [
  /(^|\/)\.env($|\.(?!example$).+)/i,
  /\.(db|db-shm|db-wal|sqlite|sqlite3)$/i,
  /\.(pem|key|p12|pfx)$/i,
  /(^|\/)backend\/(data|uploads)\//i,
]

function isIgnored(relPath) {
  if (!relPath) return true
  const normalized = relPath.replaceAll('\\', '/')
  if (normalized.endsWith('.DS_Store') || normalized.endsWith('.tsbuildinfo') || normalized.endsWith('.log')) {
    return true
  }
  const parts = normalized.split('/')
  if (parts.some((p) => IGNORED_PARTS.has(p))) return true
  if (BLOCKED_FILE_PATTERNS.some((re) => re.test(normalized))) return true
  return false
}

function formatIST() {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date())
}

async function git(...gitArgs) {
  return execFileAsync('git', gitArgs, { cwd: ROOT_DIR })
}

let timer = null
let syncing = false
let pendingAfterSync = false

async function getChangedFiles() {
  const { stdout } = await git('status', '--porcelain', '-uall')
  return stdout
    .split('\n')
    .map((line) => line.trimEnd())
    .filter(Boolean)
    .map((line) => {
      const filePart = line.slice(3).trim()
      const target = filePart.includes(' -> ') ? filePart.split(' -> ').pop() : filePart
      return target.replace(/^"(.*)"$/, '$1')
    })
}

async function syncNow() {
  if (syncing) {
    pendingAfterSync = true
    return
  }
  syncing = true
  try {
    const changed = await getChangedFiles()
    if (changed.length === 0) return

    const blocked = changed.filter((f) => BLOCKED_FILE_PATTERNS.some((re) => re.test(f)))
    if (blocked.length > 0) {
      console.warn(`[Auto-Sync] Refusing to commit sensitive/runtime file(s): ${blocked.join(', ')}`)
      return
    }

    const summaryList = changed.slice(0, 4).join(', ')
    const extra = changed.length > 4 ? ` (+${changed.length - 4} more)` : ''
    const commitMsg = `auto-sync: update ${summaryList}${extra} (${formatIST()} IST)`

    if (DRY_RUN) {
      console.log(`[Auto-Sync DRY RUN] Would commit & push: "${commitMsg}"`)
      return
    }

    await git('add', '-A')
    const { stdout: staged } = await git('diff', '--cached', '--name-only')
    if (!staged.trim()) return

    await git('commit', '-m', commitMsg)
    console.log(`[Auto-Sync] Committed: ${commitMsg}`)

    const { stdout: branchOut } = await git('rev-parse', '--abbrev-ref', 'HEAD')
    const branch = branchOut.trim() || 'main'
    await git('push', 'origin', branch)
    console.log(`[Auto-Sync] Pushed to origin/${branch}`)
  } catch (err) {
    console.error(`[Auto-Sync] Error: ${err?.stderr?.trim() || err?.message || err}`)
    console.error('[Auto-Sync] Will retry on the next file change.')
  } finally {
    syncing = false
    if (pendingAfterSync) {
      pendingAfterSync = false
      scheduleSync('pending changes')
    }
  }
}

function scheduleSync(relPath) {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    void syncNow()
  }, DEBOUNCE_MS)
  console.log(`[Auto-Sync] Change detected (${relPath}). Syncing in ${DEBOUNCE_MS / 1000}s...`)
}

async function main() {
  const { stdout: branchOut } = await git('rev-parse', '--abbrev-ref', 'HEAD')
  const branch = branchOut.trim() || 'main'
  console.log(`[Auto-Sync] Watching ${ROOT_DIR}`)
  console.log(`[Auto-Sync] Target: origin/${branch} | Debounce: ${DEBOUNCE_MS / 1000}s | Dry-run: ${DRY_RUN}`)
  console.log('[Auto-Sync] Press Ctrl+C to stop. (.env, databases, uploads, node_modules, and dist are ignored.)')

  if (ONCE) {
    await syncNow()
    return
  }

  // Catch any changes that were already present when started
  const initialChanges = await getChangedFiles()
  if (initialChanges.length > 0) {
    scheduleSync(`${initialChanges.length} existing change(s)`)
  }

  const watcher = fs.watch(ROOT_DIR, { recursive: true }, (_eventType, filename) => {
    if (!filename) return
    const rel = filename.toString()
    if (isIgnored(rel)) return
    scheduleSync(rel)
  })

  const stop = () => {
    if (timer) clearTimeout(timer)
    watcher.close()
    console.log('\n[Auto-Sync] Stopped.')
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}

main().catch((err) => {
  console.error('[Auto-Sync] Fatal error:', err)
  process.exit(1)
})
