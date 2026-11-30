import { Pool } from 'pg';

export interface AppRecord { slug: string; name: string; version: string | null; url: string | null }
export interface AppRepository {
  list(): Promise<AppRecord[]>;
  get(slug: string): Promise<AppRecord | null>;
  create(slug: string, name: string): Promise<AppRecord | null>;
  update(slug: string, version: string, url: string): Promise<AppRecord | null>;
}
export class PostgresRepository implements AppRepository {
  constructor(readonly pool: Pool) {}
  async list() { return (await this.pool.query<AppRecord>('SELECT slug, name, version, url FROM apps ORDER BY name, slug')).rows; }
  async get(slug: string) {
    return (await this.pool.query<AppRecord>('SELECT slug, name, version, url FROM apps WHERE slug = $1', [slug])).rows[0] ?? null;
  }
  async create(slug: string, name: string) {
    return (await this.pool.query<AppRecord>(
      'INSERT INTO apps (slug, name) VALUES ($1, $2) ON CONFLICT (slug) DO NOTHING RETURNING slug, name, version, url',
      [slug, name])).rows[0] ?? null;
  }
  async update(slug: string, version: string, url: string) {
    return (await this.pool.query<AppRecord>(
      'UPDATE apps SET version = $2, url = $3 WHERE slug = $1 RETURNING slug, name, version, url',
      [slug, version, url])).rows[0] ?? null;
  }
}
