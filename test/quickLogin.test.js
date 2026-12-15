import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createQuickLoginToken, verifyQuickLoginToken } from '../server/services/quickLogin.js'

const SECRET = 'test-quick-login-secret-0123456789abcdef'

test('quick-login token roundtrip carries purpose and version', () => {
  const token = createQuickLoginToken({ secret: SECRET, version: 3 })
  const decoded = verifyQuickLoginToken(token, { secret: SECRET, version: 3 })
  assert.equal(decoded.purpose, 'wecom-quick-login')
  assert.equal(decoded.v, 3)
})

test('quick-login token is rejected after revocation (version bump)', () => {
  const token = createQuickLoginToken({ secret: SECRET, version: 1 })
  // Still valid while the version matches
  assert.doesNotThrow(() => verifyQuickLoginToken(token, { secret: SECRET, version: 1 }))
  // Revoked once the stored version is bumped
  assert.throws(() => verifyQuickLoginToken(token, { secret: SECRET, version: 2 }), /revoked/)
})

test('quick-login token rejects wrong secret, wrong purpose and expiry', async () => {
  const token = createQuickLoginToken({ secret: SECRET, version: 1 })
  assert.throws(() => verifyQuickLoginToken(token, { secret: SECRET + '-other', version: 1 }))
  const expired = createQuickLoginToken({ secret: SECRET, version: 1, ttl: '-1s' })
  assert.throws(() => verifyQuickLoginToken(expired, { secret: SECRET, version: 1 }), /expired/i)
  assert.throws(() => verifyQuickLoginToken('', { secret: SECRET, version: 1 }))
  // A normal session token must not pass the quick-login check
  const jwt = (await import('jsonwebtoken')).default
  const sessionToken = jwt.sign({ id: 1, username: 'admin' }, SECRET, { expiresIn: '1h' })
  assert.throws(() => verifyQuickLoginToken(sessionToken, { secret: SECRET, version: 1 }), /purpose/)
})

test('WeCom notification links embed the auto-login token and the guard exchanges it', () => {
  const chat = fs.readFileSync('server/routes/chat.js', 'utf8')
  assert.match(chat, /issueQuickLoginToken\(\)/)
  assert.match(chat, /\/admin\/mobile-chat\?visitor_id=\$\{encodeURIComponent\(visitor_id\)\}&k=\$\{encodeURIComponent\(quickToken\)\}/)
  assert.match(chat, /router\.post\('\/quick-login'/)
  assert.match(chat, /checkQuickLoginToken/)
  assert.match(chat, /router\.post\('\/admin\/quick-login\/rotate', authMiddleware/)

  const inquiries = fs.readFileSync('server/routes/inquiries.js', 'utf8')
  assert.match(inquiries, /\/admin\/inquiries\?k=\$\{encodeURIComponent\(issueQuickLoginToken\(\)\)\}/)

  const router = fs.readFileSync('src/router/index.js', 'utf8')
  assert.match(router, /to\.query\.k/)
  assert.match(router, /\/api\/chat\/quick-login/)
  assert.match(router, /localStorage\.setItem\('token', data\.token\)/)
  // The credential is stripped from the address bar without a navigation
  assert.match(router, /searchParams\.delete\('k'\)/)
  assert.match(router, /history\.replaceState/)

  const mobileChat = fs.readFileSync('src/views/admin/MobileChat.vue', 'utf8')
  // Opens the conversation on mount AND on later query changes
  assert.match(mobileChat, /watch\(\(\) => route\.query\.visitor_id, openVisitorFromRoute\)/)
  assert.match(mobileChat, /await openVisitorFromRoute\(\)/)
  assert.match(mobileChat, /stripQuickLoginParam/)

  const settings = fs.readFileSync('src/views/admin/ChatSettings.vue', 'utf8')
  assert.match(settings, /rotateQuickLogin/)
  assert.match(settings, /\/api\/chat\/admin\/quick-login\/rotate/)
})

test('admin sessions are long-lived (1 year) so the device stays logged in', () => {
  const auth = fs.readFileSync('server/middleware/auth.js', 'utf8')
  assert.match(auth, /expiresIn: '365d'/)
})
