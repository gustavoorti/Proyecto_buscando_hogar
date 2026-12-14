-- ============================================================================
-- BuscandoHogar / UniHabitat — Esquema PostgreSQL / Supabase
-- Tablas relacionales completas con llaves foráneas, restricciones e índices.
-- Compatible con Supabase (PostgreSQL 15+) y PostgreSQL local / PGlite.
-- ============================================================================

-- 1. Universidades / Campus
CREATE TABLE IF NOT EXISTS campuses (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  is_featured BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Categorías de alojamiento
CREATE TABLE IF NOT EXISTS property_categories (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  label TEXT NOT NULL,
  description TEXT NOT NULL,
  tone TEXT NOT NULL DEFAULT 'brand',
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 3. Usuarios (estudiantes, arrendadores y administradores)
CREATE TABLE IF NOT EXISTS users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  auth_user_id UUID UNIQUE,
  full_name TEXT NOT NULL,
  initials TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  two_factor_method TEXT NOT NULL DEFAULT 'email_otp' CHECK (two_factor_method IN ('email_otp', 'totp')),
  totp_secret TEXT,
  last_login_at TIMESTAMPTZ,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'landlord', 'admin')),
  faculty TEXT,
  campus_id BIGINT REFERENCES campuses(id) ON DELETE SET NULL,
  phone TEXT,
  is_verified_student BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified_landlord BOOLEAN NOT NULL DEFAULT FALSE,
  deposit_protection_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Sesiones seguras y retos de verificación en dos pasos (2FA)
CREATE TABLE IF NOT EXISTS auth_sessions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS two_factor_challenges (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge_token TEXT NOT NULL UNIQUE,
  method TEXT NOT NULL CHECK (method IN ('email_otp', 'totp')),
  code_hash TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3b. Modelo 1: Perfil de Buscador / Estudiante (quien busca un lugar)
CREATE TABLE IF NOT EXISTS seeker_profiles (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  campus_id BIGINT REFERENCES campuses(id) ON DELETE SET NULL,
  faculty TEXT,
  preferred_type TEXT NOT NULL DEFAULT 'all' CHECK (preferred_type IN ('all', 'departamento', 'habitacion', 'roomie')),
  max_budget INTEGER CHECK (max_budget IS NULL OR max_budget > 0),
  move_in_date DATE,
  bio TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3c. Modelo 2: Perfil de Arrendador / Anfitrión (quien ofrece un lugar para rentar)
CREATE TABLE IF NOT EXISTS landlord_profiles (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT,
  landlord_type TEXT NOT NULL DEFAULT 'particular' CHECK (landlord_type IN ('particular', 'residencia', 'inmobiliaria')),
  zone TEXT,
  bio TEXT,
  response_time TEXT NOT NULL DEFAULT 'Menos de 2 horas',
  ine_verified BOOLEAN NOT NULL DEFAULT FALSE,
  curp TEXT,
  rfc TEXT,
  id_doc_type TEXT NOT NULL DEFAULT 'INE' CHECK (id_doc_type IN ('INE', 'Pasaporte', 'Cédula Profesional')),
  id_doc_number TEXT,
  ownership_proof_type TEXT NOT NULL DEFAULT 'escrituras' CHECK (ownership_proof_type IN ('escrituras', 'predial', 'autorizacion_subarriendo', 'acta_constitutiva')),
  ownership_doc_ref TEXT,
  address_reference TEXT,
  years_hosting INTEGER NOT NULL DEFAULT 1 CHECK (years_hosting >= 0),
  legal_terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  legal_terms_accepted_at TIMESTAMPTZ,
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migraciones idempotentes para bases ya existentes antes de crear vistas
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_method TEXT NOT NULL DEFAULT 'email_otp';
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

ALTER TABLE property_inquiries ADD COLUMN IF NOT EXISTS reply_message TEXT;
ALTER TABLE property_inquiries ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ;

ALTER TABLE landlord_profiles ADD COLUMN IF NOT EXISTS curp TEXT;
ALTER TABLE landlord_profiles ADD COLUMN IF NOT EXISTS rfc TEXT;
ALTER TABLE landlord_profiles ADD COLUMN IF NOT EXISTS id_doc_type TEXT NOT NULL DEFAULT 'INE';
ALTER TABLE landlord_profiles ADD COLUMN IF NOT EXISTS id_doc_number TEXT;
ALTER TABLE landlord_profiles ADD COLUMN IF NOT EXISTS ownership_proof_type TEXT NOT NULL DEFAULT 'escrituras';
ALTER TABLE landlord_profiles ADD COLUMN IF NOT EXISTS ownership_doc_ref TEXT;
ALTER TABLE landlord_profiles ADD COLUMN IF NOT EXISTS address_reference TEXT;
ALTER TABLE landlord_profiles ADD COLUMN IF NOT EXISTS years_hosting INTEGER NOT NULL DEFAULT 1;
ALTER TABLE landlord_profiles ADD COLUMN IF NOT EXISTS legal_terms_accepted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE landlord_profiles ADD COLUMN IF NOT EXISTS legal_terms_accepted_at TIMESTAMPTZ;
ALTER TABLE landlord_profiles ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'pending';

-- 4. Propiedades / Alojamientos
CREATE TABLE IF NOT EXISTS properties (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  landlord_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  campus_id BIGINT NOT NULL REFERENCES campuses(id) ON DELETE RESTRICT,
  category_id BIGINT REFERENCES property_categories(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('departamento', 'habitacion', 'roomie')),
  category TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0),
  deposit INTEGER NOT NULL DEFAULT 0 CHECK (deposit >= 0),
  distance TEXT NOT NULL,
  walking_minutes INTEGER CHECK (walking_minutes >= 0),
  gender TEXT NOT NULL DEFAULT 'Mixto' CHECK (gender IN ('Mixto', 'Solo Chicas', 'Solo Chicos')),
  tag TEXT NOT NULL DEFAULT 'Nuevo' CHECK (tag IN ('Verificado', 'Destacado', 'Nuevo')),
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('pending_verification', 'published', 'rented', 'paused')),
  image TEXT,
  image_remote TEXT,
  description TEXT NOT NULL,
  house_rules TEXT,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Catálogo de amenidades y relación N:M con propiedades
CREATE TABLE IF NOT EXISTS amenities (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  is_filterable BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS property_amenities (
  property_id BIGINT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  amenity_id BIGINT NOT NULL REFERENCES amenities(id) ON DELETE CASCADE,
  PRIMARY KEY (property_id, amenity_id)
);

-- 6. Favoritos guardados por usuario
CREATE TABLE IF NOT EXISTS favorites (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_id BIGINT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, property_id)
);

-- 7. Solicitudes de apartado (carrito draft + historial pagado en custodia SPEI)
CREATE TABLE IF NOT EXISTS bookings (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'pending_payment', 'paid_escrow', 'confirmed', 'cancelled', 'completed')
  ),
  payment_method TEXT NOT NULL DEFAULT 'SPEI' CHECK (payment_method IN ('SPEI', 'card')),
  spei_reference TEXT UNIQUE,
  subtotal_deposit INTEGER NOT NULL DEFAULT 0 CHECK (subtotal_deposit >= 0),
  escrow_release_hours INTEGER NOT NULL DEFAULT 24,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS booking_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id BIGINT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  property_id BIGINT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  deposit_amount INTEGER NOT NULL CHECK (deposit_amount >= 0),
  monthly_rent INTEGER NOT NULL CHECK (monthly_rent > 0),
  move_in_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (booking_id, property_id)
);

-- 8. Cola de verificación de propiedades publicadas
CREATE TABLE IF NOT EXISTS verification_requests (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  property_id BIGINT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  submitted_by BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_review', 'approved', 'rejected')),
  reviewer_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

-- 9. Guías UniTips
CREATE TABLE IF NOT EXISTS tips (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  teaser TEXT NOT NULL,
  body TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Testimonios de estudiantes (enlazados a usuario, propiedad y campus)
CREATE TABLE IF NOT EXISTS testimonials (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  property_id BIGINT REFERENCES properties(id) ON DELETE SET NULL,
  campus_id BIGINT REFERENCES campuses(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  initials TEXT NOT NULL,
  role_label TEXT NOT NULL,
  avatar_class TEXT NOT NULL DEFAULT 'bg-slate-300 text-slate-700',
  quote TEXT NOT NULL,
  rating SMALLINT NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
  is_featured BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Suscriptores de alertas / newsletter por campus
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  campus_id BIGINT REFERENCES campuses(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  subscribed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Consultas / contacto directo con arrendadores
CREATE TABLE IF NOT EXISTS property_inquiries (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  property_id BIGINT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  student_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  reply_message TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'replied', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  replied_at TIMESTAMPTZ
);

-- 13. Métodos de pago guardados por usuario (tarjeta tokenizada/enmascarada o cuenta SPEI)
CREATE TABLE IF NOT EXISTS payment_methods (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  method_type TEXT NOT NULL CHECK (method_type IN ('card', 'SPEI')),
  label TEXT NOT NULL,
  brand TEXT NOT NULL,
  last4 TEXT NOT NULL,
  holder_name TEXT NOT NULL,
  exp_month SMALLINT CHECK (exp_month BETWEEN 1 AND 12),
  exp_year SMALLINT CHECK (exp_year >= 2024),
  bank_name TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Transacciones y comprobantes de pago (SPEI o Tarjeta) enlazados a bookings y users
CREATE TABLE IF NOT EXISTS payments (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id BIGINT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  payment_method_id BIGINT REFERENCES payment_methods(id) ON DELETE SET NULL,
  method_type TEXT NOT NULL CHECK (method_type IN ('SPEI', 'card')),
  provider_brand TEXT NOT NULL,
  last4 TEXT,
  bank_name TEXT,
  clabe_destination TEXT,
  tracking_key TEXT,
  reference_code TEXT NOT NULL UNIQUE,
  installments SMALLINT NOT NULL DEFAULT 1 CHECK (installments IN (1, 3, 6)),
  amount INTEGER NOT NULL CHECK (amount > 0),
  commission_amount INTEGER NOT NULL DEFAULT 0 CHECK (commission_amount >= 0),
  status TEXT NOT NULL DEFAULT 'authorized_escrow' CHECK (
    status IN ('pending_transfer', 'authorized_escrow', 'released', 'refunded', 'failed')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ
);

-- Índices para búsquedas y joins frecuentes
CREATE INDEX IF NOT EXISTS idx_properties_campus_id ON properties(campus_id);
CREATE INDEX IF NOT EXISTS idx_properties_type_status ON properties(type, status);
CREATE INDEX IF NOT EXISTS idx_properties_price ON properties(price);
CREATE INDEX IF NOT EXISTS idx_favorites_user_id ON favorites(user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_user_status ON bookings(user_id, status);
CREATE INDEX IF NOT EXISTS idx_booking_items_booking_id ON booking_items(booking_id);
CREATE INDEX IF NOT EXISTS idx_verification_status ON verification_requests(status);
CREATE INDEX IF NOT EXISTS idx_payment_methods_user_id ON payment_methods(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_booking_id ON payments(booking_id);
CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments(user_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_token_hash ON auth_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_two_factor_token ON two_factor_challenges(challenge_token);

-- Vista unificada del catálogo de propiedades con campus, arrendador y amenidades
CREATE OR REPLACE VIEW v_properties_catalog AS
SELECT
  p.id,
  p.title,
  p.type,
  p.category,
  p.price,
  p.deposit,
  c.code AS campus,
  c.name AS campus_name,
  c.city AS campus_city,
  p.distance,
  p.walking_minutes,
  p.gender,
  p.tag,
  p.status,
  p.image,
  p.image_remote,
  p.description,
  p.house_rules,
  p.is_verified,
  p.landlord_id,
  u.full_name AS landlord_name,
  u.is_verified_landlord AS landlord_verified,
  p.campus_id,
  p.created_at,
  COALESCE(
    ARRAY_AGG(a.name ORDER BY a.name) FILTER (WHERE a.id IS NOT NULL),
    ARRAY[]::TEXT[]
  ) AS amenities,
  lp.display_name AS landlord_display_name,
  lp.landlord_type,
  lp.zone AS landlord_zone,
  lp.bio AS landlord_bio,
  lp.response_time AS landlord_response_time,
  lp.ine_verified AS landlord_ine_verified,
  lp.id_doc_type AS landlord_id_doc_type,
  lp.ownership_proof_type AS landlord_ownership_proof_type,
  lp.years_hosting AS landlord_years_hosting,
  lp.legal_terms_accepted AS landlord_legal_terms_accepted,
  lp.verification_status AS landlord_verification_status,
  (lp.curp IS NOT NULL AND lp.curp <> '') AS landlord_has_curp,
  (lp.rfc IS NOT NULL AND lp.rfc <> '') AS landlord_has_rfc
FROM properties p
JOIN campuses c ON c.id = p.campus_id
JOIN users u ON u.id = p.landlord_id
LEFT JOIN landlord_profiles lp ON lp.user_id = u.id
LEFT JOIN property_amenities pa ON pa.property_id = p.id
LEFT JOIN amenities a ON a.id = pa.amenity_id
GROUP BY p.id, c.id, u.id, lp.user_id;
