import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { emitKeypressEvents } from 'node:readline';
import { stdin, stdout } from 'node:process';

let password = '';
if (stdin.isTTY) {
  stdout.write('New admin password (input hidden): ');
  emitKeypressEvents(stdin); stdin.setRawMode(true); stdin.resume();
  try {
    password = await new Promise((resolve, reject) => {
      let value = '';
      const listener = (text, key) => {
        if (key?.ctrl && key.name === 'c') { stdin.off('keypress', listener); reject(new Error('Cancelled')); }
        else if (key?.name === 'return') { stdin.off('keypress', listener); resolve(value); }
        else if (key?.name === 'backspace') value = value.slice(0, -1);
        else if (text && !key?.ctrl && !key?.meta) value += text;
      };
      stdin.on('keypress', listener);
    });
  } finally { stdin.setRawMode(false); stdin.pause(); stdout.write('\n'); }
} else password = readFileSync(0, 'utf8').split(/\r?\n/)[0];
if (password.length < 12 || password.length > 1024) {
  console.error('Password must contain 12 to 1024 characters'); process.exitCode = 1;
} else {
  const salt = randomBytes(16).toString('hex');
  console.log(`scrypt$${salt}$${scryptSync(password, salt, 64).toString('hex')}`);
}
