import bcryptLib from 'bcryptjs';
const bcrypt = bcryptLib;
import { initDb, getDb } from '../src/db.js';
import { config } from '../src/config.js';
import readline from 'readline';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function ask(question) {
  return new Promise((resolve) => {
    rl.question(question, (answer) => resolve(answer.trim()));
  });
}

async function main() {
  console.log('=== ANRANST Chat Admin Creation ===\n');

  const username = process.env.ADMIN_USERNAME || await ask('Admin username: ');
  let password = process.env.ADMIN_PASSWORD || await ask('Admin password: ');

  if (!password) {
    console.log('Generating random password...');
    password = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  }

  const displayName = await ask('Display name (default: Admin): ') || 'Admin';

  initDb();
  const db = getDb();

  // Check if admin exists
  const existing = db.prepare('SELECT id FROM agents WHERE username = ?').get(username);
  if (existing) {
    // Update password
    const hash = bcrypt.hashSync(password, 10);
    db.prepare('UPDATE agents SET password_hash = ?, display_name = ? WHERE username = ?')
      .run(hash, displayName, username);
    console.log(`\nAdmin "${username}" password updated.`);
  } else {
    const hash = bcrypt.hashSync(password, 10);
    db.prepare(`
      INSERT INTO agents (username, password_hash, display_name, role, status)
      VALUES (?, ?, ?, 'admin', 'offline')
    `).run(username, hash, displayName);
    console.log(`\nAdmin "${username}" created.`);
  }

  console.log(`\nUsername: ${username}`);
  console.log(`Password: ${password}`);
  console.log(`Display Name: ${displayName}`);
  console.log('\nPlease save these credentials securely.');

  rl.close();
  process.exit(0);
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
