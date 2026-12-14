import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { hashPassword } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(ROOT_DIR, 'supabase', 'migrations', '001_schema.sql');
const SEED_PATH = path.join(ROOT_DIR, 'supabase', 'seed.sql');
async function resolvePgDataDir() {
  if (process.env.PGLITE_DATA_DIR?.trim()) {
    const custom = process.env.PGLITE_DATA_DIR.trim();
    await fs.mkdir(custom, { recursive: true });
    return custom;
  }
  const preferred = path.join(os.homedir(), '.buscandohogar', 'pgdata');
  try {
    await fs.mkdir(preferred, { recursive: true });
    return preferred;
  } catch {
    const fallback = path.join(ROOT_DIR, 'database', 'pgdata');
    await fs.mkdir(fallback, { recursive: true });
    return fallback;
  }
}

let adapter = null;
let initPromise = null;

async function ensureSeeded(execFn, queryFn) {
  const schemaSql = await fs.readFile(SCHEMA_PATH, 'utf8');
  await execFn(schemaSql);

  // Migración idempotente para bases PGlite ya inicializadas
  await execFn(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_method TEXT NOT NULL DEFAULT 'email_otp';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
    ALTER TABLE property_inquiries ADD COLUMN IF NOT EXISTS reply_message TEXT;
    ALTER TABLE property_inquiries ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ;
  `);

  const { rows } = await queryFn('SELECT COUNT(*)::int AS total FROM campuses');
  if (rows[0]?.total === 0) {
    const seedSql = await fs.readFile(SEED_PATH, 'utf8');
    await execFn(seedSql);
  } else {
    const pmCount = await queryFn('SELECT COUNT(*)::int AS total FROM payment_methods');
    if (pmCount.rows[0]?.total === 0) {
      await queryFn(`
        INSERT INTO payment_methods (user_id, method_type, label, brand, last4, holder_name, exp_month, exp_year, bank_name, is_default)
        SELECT id, 'card', 'Visa Estudiante', 'Visa', '4242', full_name, 11, 2028, 'BBVA', TRUE
        FROM users WHERE email = 'ga.ortizt233@prueba.com'
      `);
      await queryFn(`
        INSERT INTO payment_methods (user_id, method_type, label, brand, last4, holder_name, exp_month, exp_year, bank_name, is_default)
        SELECT id, 'SPEI', 'Cuenta BBVA Débito', 'BBVA', '8910', full_name, NULL, NULL, 'BBVA', FALSE
        FROM users WHERE email = 'ga.ortizt233@prueba.com'
      `);
    }
  }

  // Asegurar credenciales demo en usuarios semilla sin contraseña configurada
  const demoUsersRes = await queryFn(
    `SELECT id, email FROM users
     WHERE password_hash IS NULL
       AND email IN ('ga.ortizt233@prueba.com', 'mariana.vega@unihabitat.mx', 'ricardo.salinas@unihabitat.mx')`
  );
  for (const row of demoUsersRes.rows) {
    const demoHash = hashPassword('Password123!');
    const enable2fa = row.email !== 'ricardo.salinas@unihabitat.mx';
    await queryFn(
      `UPDATE users
       SET password_hash = $1,
           two_factor_enabled = $2,
           two_factor_method = 'email_otp'
       WHERE id = $3`,
      [demoHash, enable2fa, row.id]
    );
  }

  // Asegurar perfiles específicos por modelo (seeker_profiles / landlord_profiles)
  await execFn(`
    INSERT INTO seeker_profiles (user_id, campus_id, faculty, preferred_type, max_budget, bio)
    SELECT u.id, u.campus_id, u.faculty, 'habitacion', 7500,
           'Estudiante buscando espacio tranquilo, seguro y con internet incluido.'
    FROM users u
    WHERE u.role = 'student'
      AND NOT EXISTS (SELECT 1 FROM seeker_profiles sp WHERE sp.user_id = u.id);

    INSERT INTO landlord_profiles (
      user_id, display_name, landlord_type, zone, bio, ine_verified,
      curp, rfc, id_doc_type, id_doc_number, ownership_proof_type, ownership_doc_ref,
      address_reference, years_hosting, legal_terms_accepted, legal_terms_accepted_at, verification_status
    )
    SELECT u.id, u.full_name, 'particular', COALESCE(c.code, 'CDMX'),
           'Anfitrión verificado con espacios acondicionados para estudiantes.', u.is_verified_landlord,
           'VEGM850412MDFRRL09', 'VEGM850412AB1', 'INE', 'ID-4892', 'escrituras', 'ESC-2021-4410',
           'Alcaldía Coyoacán, cerca de Ciudad Universitaria', 4, TRUE, NOW(), 'verified'
    FROM users u
    LEFT JOIN campuses c ON c.id = u.campus_id
    WHERE u.role = 'landlord'
      AND NOT EXISTS (SELECT 1 FROM landlord_profiles lp WHERE lp.user_id = u.id);

    UPDATE landlord_profiles
    SET curp = COALESCE(curp, 'VEGM850412MDFRRL09'),
        rfc = COALESCE(rfc, 'VEGM850412AB1'),
        id_doc_type = COALESCE(id_doc_type, 'INE'),
        id_doc_number = COALESCE(id_doc_number, 'ID-4892'),
        ownership_proof_type = COALESCE(ownership_proof_type, 'escrituras'),
        ownership_doc_ref = COALESCE(ownership_doc_ref, 'ESC-2021-4410'),
        address_reference = COALESCE(address_reference, 'Zona universitaria verificada'),
        years_hosting = COALESCE(years_hosting, 3),
        legal_terms_accepted = TRUE,
        legal_terms_accepted_at = COALESCE(legal_terms_accepted_at, NOW()),
        verification_status = 'verified'
    WHERE user_id IN (
      SELECT id FROM users WHERE email IN ('mariana.vega@unihabitat.mx', 'ricardo.salinas@unihabitat.mx')
    );
  `);
}

async function createAdapter() {
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl) {
    const pool = new pg.Pool({
      connectionString: databaseUrl,
      ssl: databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
    });

    await ensureSeeded(
      (sql) => pool.query(sql),
      (sql, params) => pool.query(sql, params)
    );

    return {
      engine: 'postgres',
      target: databaseUrl.replace(/:[^:@/]+@/, ':***@'),
      query: (sql, params = []) => pool.query(sql, params),
      exec: (sql) => pool.query(sql),
      withTransaction: async (fn) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await fn((sql, params = []) => client.query(sql, params));
          await client.query('COMMIT');
          return result;
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }
      },
    };
  }

  const dataDir = await resolvePgDataDir();
  const pglite = new PGlite(dataDir);
  await pglite.waitReady;

  const closeGracefully = async () => {
    try {
      await pglite.close();
    } catch {
      // ignore close errors on exit
    }
    process.exit(0);
  };
  process.once('SIGINT', closeGracefully);
  process.once('SIGTERM', closeGracefully);

  await ensureSeeded(
    (sql) => pglite.exec(sql),
    (sql, params) => pglite.query(sql, params)
  );

  return {
    engine: 'pglite',
    target: dataDir,
    query: (sql, params = []) => pglite.query(sql, params),
    exec: (sql) => pglite.exec(sql),
    withTransaction: (fn) =>
      pglite.transaction((tx) => fn((sql, params = []) => tx.query(sql, params))),
  };
}

export async function initDatabase() {
  if (adapter) return adapter;
  if (!initPromise) {
    initPromise = createAdapter().then((created) => {
      adapter = created;
      return adapter;
    });
  }
  return initPromise;
}

export async function query(sql, params = []) {
  const db = await initDatabase();
  return db.query(sql, params);
}

export async function withTransaction(fn) {
  const db = await initDatabase();
  return db.withTransaction(fn);
}

export async function getDbInfo() {
  const db = await initDatabase();
  return { engine: db.engine, target: db.target };
}
