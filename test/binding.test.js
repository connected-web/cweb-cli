import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { fixture, jwt, session } from './helpers.js'

// A profile bound to one person's email refuses any other account (TASK-440).
async function server (t, handler) {
  const s = http.createServer(handler)
  await new Promise(resolve => s.listen(0, '127.0.0.1', resolve))
  t.after(() => s.close())
  return `http://127.0.0.1:${s.address().port}`
}
const live = () => Math.floor(Date.now() / 1000) + 3600
function account (f, name, extra = {}) {
  fs.writeFileSync(path.join(f.accounts, `${name}.json`), JSON.stringify({ environment: 'global', identity: { oauthUrl: 'http://127.0.0.1:9', clientId: 'client' }, ...extra }))
}

test('bind, list and unbind a profile', async t => {
  const f = fixture(t)
  account(f, 'agent')
  const bound = await f.exec(['-p', 'agent', 'profiles', 'bind', 'Claude.User@Example.test'])
  assert.equal(bound.code, 0, bound.stderr)
  assert.match(bound.stdout, /bound to claude\.user@example\.test/)
  assert.match((await f.exec(['profiles'])).stdout, /agent \(bound to claude\.user@example\.test\)/)
  assert.equal((await f.exec(['-p', 'agent', 'profiles', 'bind', 'not-an-email'])).code, 1)
  assert.equal((await f.exec(['-p', 'missing', 'profiles', 'bind', 'a@b.test'])).code, 1)
  const unbound = await f.exec(['profiles', 'unbind', '-p', 'agent'])
  assert.match(unbound.stdout, /no longer bound/)
  assert.doesNotMatch((await f.exec(['profiles'])).stdout, /bound to/)
})

test('a saved session for someone else is refused, and never sent', async t => {
  const f = fixture(t)
  let calls = 0
  const base = await server(t, (req, res) => { calls++; res.end('{}') })
  account(f, 'agent', { boundEmail: 'claude.user@example.test' })
  session(f.home, 'agent', { token: { access: jwt({ sub: 'john' }), expiresAt: live() }, user: { sub: 'john', email: 'john@example.test' } })
  const curl = await f.exec(['-p', 'agent', 'curl', '-s', base])
  assert.equal(curl.code, 1)
  assert.match(curl.stderr, /is for claude\.user@example\.test, but this session is john@example\.test/)
  assert.match(curl.stderr, /--switch-account/)
  assert.equal(calls, 0)
  assert.equal((await f.exec(['-p', 'agent', 'whoami'])).code, 1)
})

test('the bound person\'s own session works as before', async t => {
  const f = fixture(t)
  const base = await server(t, (req, res) => res.end('{"ok":true}'))
  account(f, 'agent', { boundEmail: 'claude.user@example.test' })
  session(f.home, 'agent', { token: { access: jwt({ sub: 'claude' }), expiresAt: live() }, user: { sub: 'claude', email: 'Claude.User@example.test' } })
  const curl = await f.exec(['-p', 'agent', 'curl', '-s', base])
  assert.equal(curl.code, 0, curl.stderr)
  assert.equal(curl.stdout, '{"ok":true}')
})

test('signing a bound profile in as someone else is refused before anything is saved', async t => {
  const f = fixture(t)
  const tokens = await server(t, (req, res) => {
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ access_token: jwt({ sub: 'john' }), refresh_token: 'john-refresh', id_token: jwt({ sub: 'john', email: 'john@example.test' }) }))
  })
  fs.writeFileSync(path.join(f.accounts, 'agent.json'), JSON.stringify({ environment: 'global', boundEmail: 'claude.user@example.test', identity: { oauthUrl: tokens, clientId: 'client' } }))
  process.env.HOME = f.home; process.env.USERPROFILE = f.home; process.env.CWEB_ACCOUNTS_DIR = f.accounts
  const { login } = await import('../src/auth.js')
  let switchAccount
  const fakeBrowser = async ({ complete, ...settings }) => { switchAccount = settings.switchAccount; return await complete({ code: 'c', verifier: 'v', redirectUri: 'http://localhost:12025/' }) }
  await assert.rejects(login('agent', { interactive: true }, fakeBrowser), /is for claude\.user@example\.test, but this session is john@example\.test/)
  assert.equal(switchAccount, true, 'a bound profile always asks the browser to switch account')
  const saved = path.join(f.home, '.cweb', 'profiles', 'agent', 'info.json')
  assert.ok(!fs.existsSync(saved) || !fs.readFileSync(saved, 'utf8').includes('token'), 'no tokens saved')
})
