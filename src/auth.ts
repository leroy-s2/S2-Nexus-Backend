import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);
const lifetime = 8 * 60 * 60 * 1000;
interface Session { csrfToken: string; expires: number }
export class AdminAuth {
  private sessions = new Map<string, Session>();
  constructor(private username: string, private passwordHash: string) {}
  async verify(username: string, password: string) {
    const [, salt, hex] = this.passwordHash.split('$');
    const expected = Buffer.from(hex, 'hex');
    const actual = await derive(password, salt, 64) as Buffer;
    return timingSafeEqual(actual, expected) && username === this.username;
  }
  create() {
    const now = Date.now();
    for (const [id, session] of this.sessions) if (session.expires <= now) this.sessions.delete(id);
    if (this.sessions.size >= 100) this.sessions.delete(this.sessions.keys().next().value!);
    const id = randomBytes(32).toString('hex');
    const session = { csrfToken: randomBytes(32).toString('hex'), expires: now + lifetime };
    this.sessions.set(id, session);
    return { id, ...session };
  }
  get(id: string | undefined) {
    if (!id) return null;
    const session = this.sessions.get(id);
    if (session && session.expires > Date.now()) return session;
    this.sessions.delete(id); return null;
  }
  delete(id: string | undefined) { if (id) this.sessions.delete(id); }
}
