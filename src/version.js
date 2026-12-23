import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const version = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version

/**
 * Says so once when cweb has changed since it last ran. npm hides whatever a package prints while it
 * installs, so this is the first chance to show which version an install left behind.
 */
export function announceVersion (now = version, folder = path.join(os.homedir(), '.cweb')) {
  if (now === '0.0.0') return // Run from the source, not installed.
  const file = path.join(folder, 'last-version')
  let before = ''
  try { before = fs.readFileSync(file, 'utf8').trim() } catch {}
  if (before === now) return
  try {
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
    fs.writeFileSync(file, now + '\n')
  } catch { return } // Not writable: better silent than saying it every time.
  process.stderr.write(before === '' ? `cweb ${now} is installed.\n` : `cweb is now ${now} (was ${before}).\n`)
}
