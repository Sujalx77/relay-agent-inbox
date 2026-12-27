// Prints a passcode hash for the RELAY_PASSCODE_HASH environment variable.
// Usage: node scripts/passcode-hash.js "your passcode"
import crypto from 'node:crypto';

const passcode = process.argv[2];

if (!passcode || passcode.length < 6 || passcode.length > 128) {
  console.error('Usage: node scripts/passcode-hash.js "your passcode"');
  console.error('The passcode must have 6 to 128 characters.');
  process.exit(1);
}

const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
console.log(`${salt}:${hash}`);
