// Long-lived, revocable auto-login tokens embedded in WeCom notification
// links. A token is exchanged for a normal admin session by
// POST /api/chat/quick-login, so clicking a notification opens the admin
// page already logged in.
//
// Revocation: the token carries the current `quick_login_version` from
// live_chat_settings. Bumping that version (admin UI: 客服设置 → 作废旧链接)
// invalidates every link sent so far.
import jwt from 'jsonwebtoken'
import { getOne, run } from '../db.js'
import { getJwtSecrets } from '../config/secrets.js'

const { jwtSecret: JWT_SECRET } = getJwtSecrets()
const PURPOSE = 'wecom-quick-login'
const TTL = '180d'

export function createQuickLoginToken({ secret, version = 1, ttl = TTL } = {}) {
  return jwt.sign({ purpose: PURPOSE, v: Number(version) || 1 }, secret || JWT_SECRET, { expiresIn: ttl })
}

export function verifyQuickLoginToken(token, { secret, version = 1 } = {}) {
  const decoded = jwt.verify(String(token || ''), secret || JWT_SECRET)
  if (decoded.purpose !== PURPOSE) throw new Error('invalid token purpose')
  if ((Number(decoded.v) || 0) !== (Number(version) || 1)) throw new Error('token revoked')
  return decoded
}

function currentVersion() {
  try {
    const row = getOne('SELECT quick_login_version FROM live_chat_settings WHERE id = 1')
    return Number(row?.quick_login_version) || 1
  } catch {
    return 1
  }
}

// Issue a token bound to the current revocation version.
export function issueQuickLoginToken() {
  return createQuickLoginToken({ version: currentVersion() })
}

// Throws when the token is invalid, expired or revoked.
export function checkQuickLoginToken(token) {
  return verifyQuickLoginToken(token, { version: currentVersion() })
}

// Invalidate every previously sent auto-login link. New notifications keep
// working because they embed the new version.
export function rotateQuickLoginVersion() {
  run("UPDATE live_chat_settings SET quick_login_version = COALESCE(quick_login_version, 1) + 1, updated_at = datetime('now') WHERE id = 1")
  return currentVersion()
}
