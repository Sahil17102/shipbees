import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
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
console.log(`ShipBees frontend artifacts ready: ${root}`)
