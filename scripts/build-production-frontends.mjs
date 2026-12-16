import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

function build(dir, output, args = []) {
  const cwd = join(root, dir)
  const options = { cwd, stdio: 'inherit', shell: process.platform === 'win32' }
  if (!existsSync(join(cwd, 'node_modules'))) {
    const hasLockfile = existsSync(join(cwd, 'package-lock.json')) || existsSync(join(cwd, 'npm-shrinkwrap.json'))
    execFileSync(npm, [hasLockfile ? 'ci' : 'install', ...args], options)
  }
  execFileSync(npm, ['run', 'build'], options)
  if (!existsSync(join(cwd, output, 'index.html'))) throw new Error(`Missing ${dir}/${output}/index.html`)
}

if (!existsSync(join(root, 'dist', 'index.html'))) throw new Error('Missing root dist/index.html')
build('portals/user-panel', 'dist')
build('portals/admin-panel', 'build', ['--legacy-peer-deps'])
build('portals/franchise-panel', 'dist')

for (const [target, source] of [['landing', 'dist'], ['seller', 'portals/user-panel/dist'], ['admin', 'portals/admin-panel/build'], ['franchise', 'portals/franchise-panel/dist']]) {
  const destination = join(root, target)
  rmSync(destination, { recursive: true, force: true })
  mkdirSync(destination, { recursive: true })
  cpSync(join(root, source), destination, { recursive: true })
  if (!existsSync(join(destination, 'index.html'))) throw new Error(`Incomplete release: ${target}/index.html`)
}

// A release copied through a Windows archive must still be POSIX-safe on the
// Linux VPS.  A literal backslash in an asset filename makes Nginx return 404
// for lazy-loaded chunks even though index.html is present.  Validate the
// complete static layout before it can be packaged or deployed.
function validateStaticTree(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.includes('\\')) {
      throw new Error(`Invalid static filename contains a backslash: ${join(directory, entry.name)}`)
    }
    const path = join(directory, entry.name)
    if (entry.isDirectory()) validateStaticTree(path)
  }
}

for (const panel of ['landing', 'seller', 'admin', 'franchise']) {
  const directory = join(root, panel)
  validateStaticTree(directory)
  const html = readFileSync(join(directory, 'index.html'), 'utf8')
  const references = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
    .map((match) => match[1])
    .filter((reference) => reference.includes('/assets/'))
  for (const reference of references) {
    const marker = reference.indexOf('/assets/')
    const relative = reference.slice(marker + 1).split(/[?#]/)[0]
    if (!existsSync(join(directory, relative))) {
      throw new Error(`Missing static asset for ${panel}/index.html: ${reference}`)
    }
  }
}
console.log(`ShipBees frontend artifacts ready: ${root}`)
