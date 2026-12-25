// Create a consistent local MySQL backup before applying schema migrations.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { randomUUID } = require('crypto');

const url = new URL(process.env.DATABASE_URL || '');
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    !/^[a-zA-Z0-9_]+$/.test(url.pathname.slice(1))) {
  throw new Error('Only a local MySQL database with a simple name may be backed up.');
}
const executable = process.env.MYSQLDUMP_PATH ||
  (process.platform === 'win32' ? 'C:/xampp/mysql/bin/mysqldump.exe' : 'mysqldump');
const directory = path.join(process.cwd(), '.local-backups');
fs.mkdirSync(directory, { recursive: true });
const output = path.join(directory, `before_rich_text_${randomUUID()}.sql`);
const fd = fs.openSync(output, 'wx');
let result;
try {
  result = spawnSync(executable, [
    '--single-transaction', '--quick', '--skip-lock-tables', '--no-tablespaces',
    '--default-character-set=utf8mb4', '--host', url.hostname.replace(/^\[|\]$/g, ''),
    '--port', url.port || '3306', '--user', decodeURIComponent(url.username),
    url.pathname.slice(1),
  ], {
    env: { ...process.env, MYSQL_PWD: decodeURIComponent(url.password) },
    stdio: ['ignore', fd, 'pipe'], windowsHide: true,
  });
} finally { fs.closeSync(fd); }
if (result.error || result.status !== 0 || fs.statSync(output).size === 0) {
  fs.unlinkSync(output);
  throw new Error('Local database backup failed. Check mysqldump availability and database access.');
}
console.log('Local database backup saved:', output);
