import { config } from '../src/config'
import { closeDatabase, openDatabase } from '../src/db'
import { revokeAllSessions } from '../src/services/users'

const db = openDatabase(config.dbPath)
try {
  const count = revokeAllSessions(db)
  console.log(`[revoke-sessions] 已删除 ${count} 个会话。所有浏览器需要重新登录。`)
} finally {
  closeDatabase(db)
}
