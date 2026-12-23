import pg from "pg";

// Adresse fournie par Vercel quand la base Neon est reliée au projet.
const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
let pool;

export function query(text, params) {
  if (!url) throw new Error("DATABASE_URL absente : reliez la base Neon au projet Vercel.");
  if (!pool) {
    pool = new pg.Pool({ connectionString: url, max: 3, idleTimeoutMillis: 10_000 });
    pool.on("error", e => console.error("pg pool", e.message));
  }
  return pool.query(text, params).then(r => r.rows);
}
