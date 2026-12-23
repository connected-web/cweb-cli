import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { announceVersion } from '../src/version.js'
import { executable, fixture } from './helpers.js'

test('says which version is installed, once after each change', t => {
  const { home } = fixture(t); const folder = path.join(home, '.cweb')
  let said = ''
  t.mock.method(process.stderr, 'write', text => { said += text; return true })
  const run = version => { said = ''; announceVersion(version, folder); return said }
  assert.equal(run('2.0.2'), 'cweb 2.0.2 is installed.\n')
  assert.equal(run('2.0.2'), '')
  assert.equal(run('2.0.3'), 'cweb is now 2.0.3 (was 2.0.2).\n')
  assert.equal(run('0.0.0'), '', 'run from the source')
  fs.writeFileSync(path.join(home, 'blocked'), '')
  said = ''; announceVersion('2.0.3', path.join(home, 'blocked')); assert.equal(said, '', 'nowhere to remember it')
})

test('installing an app says the version, and what it was', async t => {
  const f = fixture(t); const bin = path.join(f.home, 'bin'); const state = JSON.stringify(path.join(f.home, 'npm-version'))
  executable(bin, 'npm', 'npm', `const fs=require('fs');const has=fs.existsSync(${state});if(process.argv[2]==='ls')console.log(JSON.stringify({dependencies:has?{'@connected-web/cweb-tasks':{version:fs.readFileSync(${state},'utf8')}}:{}}));else fs.writeFileSync(${state},process.env.NEXT)`)
  f.env.PATH = bin + path.delimiter + f.env.PATH
  const install = async next => (await f.exec(['install', 'tasks'], { env: { ...f.env, NEXT: next } })).stdout
  assert.match(await install('0.13.74'), /^Installed cweb-tasks 0\.13\.74\.$/m)
  assert.match(await install('0.13.101'), /^Installed cweb-tasks 0\.13\.101 \(was 0\.13\.74\)\.$/m)
  assert.match(await install('0.13.101'), /^cweb-tasks 0\.13\.101 is already the latest version\.$/m)
})
