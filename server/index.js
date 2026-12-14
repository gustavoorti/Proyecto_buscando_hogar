import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { getDbInfo, initDatabase, query, withTransaction } from './db.js';
import {
  MAX_OTP_ATTEMPTS,
  OTP_TTL_MS,
  SESSION_TTL_MS,
  buildOtpAuthUri,
  clearSessionCookie,
  createTotpSetupToken,
  extractSessionToken,
  generateOpaqueToken,
  generateOtpCode,
  generateTotpSecret,
  hashOtpCode,
  hashPassword,
  maskEmail,
  setSessionCookie,
  sha256,
  validatePasswordStrength,
  verifyPassword,
  verifyTotpCode,
  verifyTotpSetupToken,
} from './auth.js';

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const UNIHABITAT_CLABE = '646180110400000018';

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

// Garantiza inicialización de BD (PostgreSQL o PGlite) en entornos serverless como Vercel
app.use('/api', async (_req, res, next) => {
  try {
    await initDatabase();
    next();
  } catch (err) {
    res.status(500).json({ error: `Error inicializando base de datos: ${err.message}` });
  }
});

function detectCardBrand(digits) {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Tarjeta';
}

function mapPaymentMethod(row) {
  return {
    id: Number(row.id),
    methodType: row.method_type,
    label: row.label,
    brand: row.brand,
    last4: row.last4,
    holderName: row.holder_name,
    expMonth: row.exp_month ? Number(row.exp_month) : null,
    expYear: row.exp_year ? Number(row.exp_year) : null,
    bankName: row.bank_name,
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
  };
}

async function getPaymentMethodsForUser(userId) {
  const { rows } = await query(
    `SELECT * FROM payment_methods
     WHERE user_id = $1
     ORDER BY is_default DESC, created_at DESC`,
    [userId]
  );
  return rows.map(mapPaymentMethod);
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const CURP_REGEX = /^[A-Z]{4}\d{6}[HM][A-Z]{5}[0-9A-Z]\d$/;
const RFC_REGEX = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
const ALLOWED_ID_DOCS = ['INE', 'Pasaporte', 'Cédula Profesional'];
const ALLOWED_OWNERSHIP_PROOFS = [
  'escrituras',
  'predial',
  'autorizacion_subarriendo',
  'acta_constitutiva',
];

function maskIdentifier(value, visibleEnd = 4) {
  const str = String(value || '').trim();
  if (!str) return '';
  if (str.length <= visibleEnd) return '*'.repeat(str.length);
  return `${str.slice(0, 4)}${'•'.repeat(Math.max(2, str.length - 4 - visibleEnd))}${str.slice(
    -visibleEnd
  )}`;
}

function validateLandlordLegalFields(input = {}, { requireAll = true } = {}) {
  const curp = input.curp !== undefined ? String(input.curp || '').trim().toUpperCase() : undefined;
  const rfc = input.rfc !== undefined ? String(input.rfc || '').trim().toUpperCase() : undefined;
  const phone = input.phone !== undefined ? String(input.phone || '').trim() : undefined;
  const idDocType = input.idDocType
    ? ALLOWED_ID_DOCS.includes(input.idDocType)
      ? input.idDocType
      : 'INE'
    : undefined;
  const idDocNumber =
    input.idDocNumber !== undefined ? String(input.idDocNumber || '').trim().toUpperCase() : undefined;
  const ownershipProofType = input.ownershipProofType
    ? ALLOWED_OWNERSHIP_PROOFS.includes(input.ownershipProofType)
      ? input.ownershipProofType
      : 'escrituras'
    : undefined;
  const ownershipDocRef =
    input.ownershipDocRef !== undefined ? String(input.ownershipDocRef || '').trim() : undefined;
  const addressReference =
    input.addressReference !== undefined ? String(input.addressReference || '').trim() : undefined;
  const yearsHosting =
    input.yearsHosting !== undefined && input.yearsHosting !== ''
      ? Math.max(0, Math.min(60, Math.round(Number(input.yearsHosting) || 0)))
      : undefined;

  if (requireAll) {
    if (!phone || phone.replace(/\D/g, '').length < 10) {
      return { error: 'Ingresa un teléfono de contacto válido (mínimo 10 dígitos).' };
    }
    if (!curp && !rfc) {
      return { error: 'Para publicar espacios debes registrar tu CURP o RFC.' };
    }
    if (!idDocNumber || idDocNumber.length < 5) {
      return { error: 'Ingresa el folio o número de tu identificación oficial (mínimo 5 caracteres).' };
    }
    if (!ownershipDocRef || ownershipDocRef.length < 4) {
      return { error: 'Ingresa la referencia del comprobante de propiedad o autorización.' };
    }
    if (!addressReference || addressReference.length < 6) {
      return { error: 'Ingresa la colonia, alcaldía/municipio o referencia del inmueble.' };
    }
    if (!input.legalTermsAccepted) {
      return {
        error: 'Debes aceptar la declaración legal bajo protesta de decir verdad para ofrecer espacios.',
      };
    }
  }

  if (curp && !CURP_REGEX.test(curp)) {
    return { error: 'El formato de la CURP no es válido (18 caracteres alfanuméricos oficiales).' };
  }
  if (rfc && !RFC_REGEX.test(rfc)) {
    return { error: 'El formato del RFC no es válido (12 o 13 caracteres).' };
  }

  return {
    curp: curp || null,
    rfc: rfc || null,
    phone: phone || null,
    idDocType: idDocType || 'INE',
    idDocNumber: idDocNumber || null,
    ownershipProofType: ownershipProofType || 'escrituras',
    ownershipDocRef: ownershipDocRef || null,
    addressReference: addressReference || null,
    yearsHosting: yearsHosting ?? 1,
  };
}

function mapProperty(row) {
  return {
    id: Number(row.id),
    title: row.title,
    type: row.type,
    category: row.category,
    price: Number(row.price),
    deposit: Number(row.deposit),
    campus: row.campus,
    campusName: row.campus_name,
    campusCity: row.campus_city,
    campusId: Number(row.campus_id),
    distance: row.distance,
    walkingMinutes: row.walking_minutes !== null ? Number(row.walking_minutes) : null,
    gender: row.gender,
    tag: row.tag,
    status: row.status,
    image: row.image,
    imageRemote: row.image_remote,
    amenities: Array.isArray(row.amenities) ? row.amenities : [],
    description: row.description,
    houseRules: row.house_rules,
    isVerified: Boolean(row.is_verified),
    landlordId: Number(row.landlord_id),
    landlordName: row.landlord_name,
    landlordVerified: Boolean(row.landlord_verified),
    landlordDisplayName: row.landlord_display_name || row.landlord_name,
    landlordType: row.landlord_type || 'particular',
    landlordZone: row.landlord_zone || null,
    landlordBio: row.landlord_bio || null,
    landlordResponseTime: row.landlord_response_time || 'Menos de 2 horas',
    landlordIneVerified: Boolean(row.landlord_ine_verified),
    landlordIdDocType: row.landlord_id_doc_type || 'INE',
    landlordOwnershipProofType: row.landlord_ownership_proof_type || 'escrituras',
    landlordYearsHosting: row.landlord_years_hosting !== null && row.landlord_years_hosting !== undefined
      ? Number(row.landlord_years_hosting)
      : 1,
    landlordLegalTermsAccepted: Boolean(row.landlord_legal_terms_accepted),
    landlordVerificationStatus: row.landlord_verification_status || 'pending',
    landlordHasCurp: Boolean(row.landlord_has_curp),
    landlordHasRfc: Boolean(row.landlord_has_rfc),
    createdAt: row.created_at,
  };
}

function mapUser(u) {
  if (!u) return null;
  const role = u.role;
  return {
    id: Number(u.id),
    fullName: u.full_name,
    initials: u.initials,
    email: u.email,
    role,
    accountModel: role === 'landlord' ? 'landlord' : 'seeker',
    faculty: u.faculty,
    campusId: u.campus_id ? Number(u.campus_id) : null,
    campusCode: u.campus_code || null,
    campusName: u.campus_name || null,
    phone: u.phone,
    isVerifiedStudent: Boolean(u.is_verified_student),
    isVerifiedLandlord: Boolean(u.is_verified_landlord),
    depositProtectionActive: Boolean(u.deposit_protection_active),
    twoFactorEnabled: Boolean(u.two_factor_enabled),
    twoFactorMethod: u.two_factor_method || 'email_otp',
    lastLoginAt: u.last_login_at || null,
    seekerProfile:
      role === 'student'
        ? {
            campusId: u.sp_campus_id ? Number(u.sp_campus_id) : u.campus_id ? Number(u.campus_id) : null,
            campusCode: u.sp_campus_code || u.campus_code || null,
            faculty: u.sp_faculty || u.faculty || '',
            preferredType: u.sp_preferred_type || 'all',
            maxBudget: u.sp_max_budget ? Number(u.sp_max_budget) : null,
            moveInDate: u.sp_move_in_date || null,
            bio: u.sp_bio || '',
          }
        : null,
    landlordProfile:
      role === 'landlord'
        ? {
            displayName: u.lp_display_name || u.full_name,
            landlordType: u.lp_landlord_type || 'particular',
            zone: u.lp_zone || u.campus_code || '',
            bio: u.lp_bio || '',
            responseTime: u.lp_response_time || 'Menos de 2 horas',
            ineVerified: Boolean(u.lp_ine_verified ?? u.is_verified_landlord),
            curpMasked: maskIdentifier(u.lp_curp, 4),
            rfcMasked: maskIdentifier(u.lp_rfc, 3),
            hasCurp: Boolean(u.lp_curp),
            hasRfc: Boolean(u.lp_rfc),
            idDocType: u.lp_id_doc_type || 'INE',
            idDocMasked: maskIdentifier(u.lp_id_doc_number, 3),
            ownershipProofType: u.lp_ownership_proof_type || 'escrituras',
            ownershipDocRef: u.lp_ownership_doc_ref || '',
            addressReference: u.lp_address_reference || '',
            yearsHosting: u.lp_years_hosting !== null && u.lp_years_hosting !== undefined
              ? Number(u.lp_years_hosting)
              : 1,
            legalTermsAccepted: Boolean(u.lp_legal_terms_accepted),
            legalTermsAcceptedAt: u.lp_legal_terms_accepted_at || null,
            verificationStatus: u.lp_verification_status || 'pending',
          }
        : null,
  };
}

const USER_SELECT_SQL = `
  SELECT u.id, u.full_name, u.initials, u.email, u.role, u.faculty, u.campus_id, u.phone,
         u.is_verified_student, u.is_verified_landlord, u.deposit_protection_active,
         u.two_factor_enabled, u.two_factor_method, u.last_login_at,
         c.code AS campus_code, c.name AS campus_name,
         sp.campus_id AS sp_campus_id, spc.code AS sp_campus_code, sp.faculty AS sp_faculty,
         sp.preferred_type AS sp_preferred_type, sp.max_budget AS sp_max_budget,
         sp.move_in_date AS sp_move_in_date, sp.bio AS sp_bio,
         lp.display_name AS lp_display_name, lp.landlord_type AS lp_landlord_type,
         lp.zone AS lp_zone, lp.bio AS lp_bio, lp.response_time AS lp_response_time,
         lp.ine_verified AS lp_ine_verified, lp.curp AS lp_curp, lp.rfc AS lp_rfc,
         lp.id_doc_type AS lp_id_doc_type, lp.id_doc_number AS lp_id_doc_number,
         lp.ownership_proof_type AS lp_ownership_proof_type,
         lp.ownership_doc_ref AS lp_ownership_doc_ref,
         lp.address_reference AS lp_address_reference,
         lp.years_hosting AS lp_years_hosting,
         lp.legal_terms_accepted AS lp_legal_terms_accepted,
         lp.legal_terms_accepted_at AS lp_legal_terms_accepted_at,
         lp.verification_status AS lp_verification_status
  FROM users u
  LEFT JOIN campuses c ON c.id = u.campus_id
  LEFT JOIN seeker_profiles sp ON sp.user_id = u.id
  LEFT JOIN campuses spc ON spc.id = sp.campus_id
  LEFT JOIN landlord_profiles lp ON lp.user_id = u.id
`;

async function getUserById(userId) {
  const { rows } = await query(`${USER_SELECT_SQL} WHERE u.id = $1`, [userId]);
  return mapUser(rows[0]);
}

async function createAuthSession(userId, req) {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 250);

  await query(
    `INSERT INTO auth_sessions (user_id, token_hash, user_agent, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [userId, tokenHash, userAgent, expiresAt.toISOString()]
  );

  return rawToken;
}

async function attachAuthUser(req, _res, next) {
  try {
    const token = extractSessionToken(req);
    if (!token) {
      req.authUser = null;
      req.sessionToken = null;
      return next();
    }

    const tokenHash = sha256(token);
    const { rows } = await query(
      `SELECT u.id, u.full_name, u.initials, u.email, u.role, u.faculty, u.campus_id, u.phone,
              u.is_verified_student, u.is_verified_landlord, u.deposit_protection_active,
              u.two_factor_enabled, u.two_factor_method, u.last_login_at,
              c.code AS campus_code, c.name AS campus_name,
              sp.campus_id AS sp_campus_id, spc.code AS sp_campus_code, sp.faculty AS sp_faculty,
              sp.preferred_type AS sp_preferred_type, sp.max_budget AS sp_max_budget,
              sp.move_in_date AS sp_move_in_date, sp.bio AS sp_bio,
              lp.display_name AS lp_display_name, lp.landlord_type AS lp_landlord_type,
              lp.zone AS lp_zone, lp.bio AS lp_bio, lp.response_time AS lp_response_time,
              lp.ine_verified AS lp_ine_verified, lp.curp AS lp_curp, lp.rfc AS lp_rfc,
              lp.id_doc_type AS lp_id_doc_type, lp.id_doc_number AS lp_id_doc_number,
              lp.ownership_proof_type AS lp_ownership_proof_type,
              lp.ownership_doc_ref AS lp_ownership_doc_ref,
              lp.address_reference AS lp_address_reference,
              lp.years_hosting AS lp_years_hosting,
              lp.legal_terms_accepted AS lp_legal_terms_accepted,
              lp.legal_terms_accepted_at AS lp_legal_terms_accepted_at,
              lp.verification_status AS lp_verification_status
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN campuses c ON c.id = u.campus_id
       LEFT JOIN seeker_profiles sp ON sp.user_id = u.id
       LEFT JOIN campuses spc ON spc.id = sp.campus_id
       LEFT JOIN landlord_profiles lp ON lp.user_id = u.id
       WHERE s.token_hash = $1 AND s.expires_at > NOW()
       LIMIT 1`,
      [tokenHash]
    );

    req.authUser = mapUser(rows[0]);
    req.sessionToken = rows[0] ? token : null;
    next();
  } catch (err) {
    next(err);
  }
}

function requireAuth(req, res, next) {
  if (!req.authUser) {
    return res.status(401).json({
      error: 'Debes iniciar sesión para realizar esta acción.',
      code: 'AUTH_REQUIRED',
    });
  }
  return next();
}

function requireLandlord(req, res, next) {
  if (!req.authUser) {
    return res.status(401).json({
      error: 'Debes iniciar sesión para realizar esta acción.',
      code: 'AUTH_REQUIRED',
    });
  }
  if (req.authUser.role !== 'landlord' && req.authUser.role !== 'admin') {
    return res.status(403).json({
      error: 'Esta acción es exclusiva para cuentas de Arrendador / Anfitrión.',
      code: 'LANDLORD_ROLE_REQUIRED',
    });
  }
  return next();
}

app.use(attachAuthUser);

async function getFavoritesForUser(userId) {
  const { rows } = await query(
    `SELECT v.*
     FROM favorites f
     JOIN v_properties_catalog v ON v.id = f.property_id
     WHERE f.user_id = $1
     ORDER BY f.created_at DESC`,
    [userId]
  );
  return rows.map(mapProperty);
}

async function getDraftBookingState(userId) {
  const { rows: draftRows } = await query(
    `SELECT id, status, subtotal_deposit, payment_method, created_at
     FROM bookings
     WHERE user_id = $1 AND status = 'draft'
     ORDER BY id DESC
     LIMIT 1`,
    [userId]
  );

  const draft = draftRows[0] || null;
  let items = [];

  if (draft) {
    const { rows: itemRows } = await query(
      `SELECT bi.id AS booking_item_id, bi.deposit_amount, bi.monthly_rent, bi.move_in_date, bi.notes, v.*
       FROM booking_items bi
       JOIN v_properties_catalog v ON v.id = bi.property_id
       WHERE bi.booking_id = $1
       ORDER BY bi.created_at DESC`,
      [draft.id]
    );
    items = itemRows.map((row) => ({
      ...mapProperty(row),
      bookingItemId: Number(row.booking_item_id),
      moveInDate: row.move_in_date,
      notes: row.notes,
    }));
  }

  const { rows: historyRows } = await query(
    `SELECT b.id, b.status, b.payment_method, b.spei_reference, b.subtotal_deposit, b.created_at, b.paid_at,
            COUNT(bi.id)::int AS items_count,
            COALESCE(ARRAY_AGG(p.title ORDER BY bi.id) FILTER (WHERE p.id IS NOT NULL), ARRAY[]::TEXT[]) AS property_titles,
            pay.provider_brand, pay.last4, pay.bank_name, pay.clabe_destination,
            pay.tracking_key, pay.installments, pay.status AS payment_status
     FROM bookings b
     LEFT JOIN booking_items bi ON bi.booking_id = b.id
     LEFT JOIN properties p ON p.id = bi.property_id
     LEFT JOIN payments pay ON pay.booking_id = b.id
     WHERE b.user_id = $1 AND b.status <> 'draft'
     GROUP BY b.id, pay.id
     ORDER BY b.created_at DESC`,
    [userId]
  );

  return {
    bookingId: draft ? Number(draft.id) : null,
    items,
    subtotal: draft ? Number(draft.subtotal_deposit) : 0,
    history: historyRows.map((h) => ({
      id: Number(h.id),
      status: h.status,
      paymentMethod: h.payment_method,
      speiReference: h.spei_reference,
      subtotalDeposit: Number(h.subtotal_deposit),
      itemsCount: Number(h.items_count),
      propertyTitles: Array.isArray(h.property_titles) ? h.property_titles : [],
      providerBrand: h.provider_brand || null,
      last4: h.last4 || null,
      bankName: h.bank_name || null,
      clabeDestination: h.clabe_destination || null,
      trackingKey: h.tracking_key || null,
      installments: h.installments ? Number(h.installments) : 1,
      paymentStatus: h.payment_status || null,
      createdAt: h.created_at,
      paidAt: h.paid_at,
    })),
  };
}

async function syncBookingSubtotal(txQuery, bookingId) {
  const { rows } = await txQuery(
    `SELECT COALESCE(SUM(deposit_amount), 0)::int AS total
     FROM booking_items
     WHERE booking_id = $1`,
    [bookingId]
  );
  const total = Number(rows[0]?.total || 0);
  await txQuery('UPDATE bookings SET subtotal_deposit = $1 WHERE id = $2', [total, bookingId]);
  return total;
}

// Salud y métricas de la base de datos
app.get('/api/health', async (_req, res) => {
  try {
    const info = await getDbInfo();
    const { rows } = await query(`
      SELECT
        (SELECT COUNT(*)::int FROM campuses) AS campuses,
        (SELECT COUNT(*)::int FROM users) AS users,
        (SELECT COUNT(*)::int FROM properties) AS properties,
        (SELECT COUNT(*)::int FROM favorites) AS favorites,
        (SELECT COUNT(*)::int FROM bookings) AS bookings,
        (SELECT COUNT(*)::int FROM newsletter_subscribers) AS newsletter_subscribers,
        (SELECT COUNT(*)::int FROM verification_requests) AS verification_requests,
        (SELECT COUNT(*)::int FROM property_inquiries) AS property_inquiries,
        (SELECT COUNT(*)::int FROM payment_methods) AS payment_methods,
        (SELECT COUNT(*)::int FROM payments) AS payments
    `);
    res.json({ ok: true, database: info, counts: rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ============================================================================
// Autenticación segura y Verificación en Dos Pasos (2FA: OTP + TOTP)
// ============================================================================

app.get('/api/auth/me', (req, res) => {
  res.json({ authenticated: Boolean(req.authUser), user: req.authUser || null });
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const {
      fullName,
      email,
      password,
      role = 'student',
      faculty,
      campusCode,
      phone,
      preferredType = 'all',
      maxBudget,
      displayName,
      landlordType = 'particular',
      zone,
      bio,
      curp,
      rfc,
      idDocType = 'INE',
      idDocNumber,
      ownershipProofType = 'escrituras',
      ownershipDocRef,
      addressReference,
      yearsHosting = 1,
      legalTermsAccepted = false,
      enableTwoFactor = true,
    } = req.body || {};

    const cleanName = String(fullName || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (cleanName.length < 2) {
      return res.status(400).json({ error: 'Ingresa tu nombre completo (mínimo 2 caracteres).' });
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
    }
    const pwdErr = validatePasswordStrength(password);
    if (pwdErr) {
      return res.status(400).json({ error: pwdErr });
    }

    const normalizedRole = role === 'landlord' ? 'landlord' : 'student';
    let legalData = null;
    if (normalizedRole === 'landlord') {
      legalData = validateLandlordLegalFields(
        {
          curp,
          rfc,
          phone,
          idDocType,
          idDocNumber,
          ownershipProofType,
          ownershipDocRef,
          addressReference,
          yearsHosting,
          legalTermsAccepted,
        },
        { requireAll: true }
      );
      if (legalData.error) {
        return res.status(400).json({ error: legalData.error });
      }
    }

    const existing = await query('SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1', [
      cleanEmail,
    ]);
    if (existing.rows[0]) {
      return res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo.' });
    }

    let campusId = null;
    if (campusCode) {
      const c = await query('SELECT id FROM campuses WHERE code = $1 LIMIT 1', [campusCode]);
      campusId = c.rows[0]?.id || null;
    }

    const initials =
      cleanName
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('') || 'UH';

    const passwordHash = hashPassword(password);

    const userId = await withTransaction(async (tx) => {
      const { rows } = await tx(
        `INSERT INTO users (
           full_name, initials, email, password_hash, two_factor_enabled, two_factor_method,
           role, faculty, campus_id, phone, is_verified_student, is_verified_landlord,
           deposit_protection_active, last_login_at
         )
         VALUES ($1, $2, $3, $4, $5, 'email_otp', $6, $7, $8, $9, $10, $11, TRUE, NOW())
         RETURNING id`,
        [
          cleanName,
          initials,
          cleanEmail,
          passwordHash,
          Boolean(enableTwoFactor),
          normalizedRole,
          normalizedRole === 'student' ? faculty?.trim() || null : null,
          campusId,
          phone?.trim() || null,
          normalizedRole === 'student',
          normalizedRole === 'landlord',
        ]
      );
      const newUserId = Number(rows[0].id);

      if (normalizedRole === 'landlord') {
        const allowedLandlordTypes = ['particular', 'residencia', 'inmobiliaria'];
        const cleanType = allowedLandlordTypes.includes(landlordType) ? landlordType : 'particular';
        await tx(
          `INSERT INTO landlord_profiles (
             user_id, display_name, landlord_type, zone, bio, ine_verified,
             curp, rfc, id_doc_type, id_doc_number, ownership_proof_type, ownership_doc_ref,
             address_reference, years_hosting, legal_terms_accepted, legal_terms_accepted_at, verification_status
           )
           VALUES ($1, $2, $3, $4, $5, TRUE, $6, $7, $8, $9, $10, $11, $12, $13, TRUE, NOW(), 'verified')`,
          [
            newUserId,
            displayName?.trim() || cleanName,
            cleanType,
            zone?.trim() || legalData.addressReference || campusCode || 'CDMX',
            bio?.trim() || 'Anfitrión verificado con respaldo legal en BuscandoHogar.',
            legalData.curp,
            legalData.rfc,
            legalData.idDocType,
            legalData.idDocNumber,
            legalData.ownershipProofType,
            legalData.ownershipDocRef,
            legalData.addressReference,
            legalData.yearsHosting,
          ]
        );
      } else {
        const allowedPref = ['all', 'departamento', 'habitacion', 'roomie'];
        const cleanPref = allowedPref.includes(preferredType) ? preferredType : 'all';
        const budget = maxBudget && Number(maxBudget) > 0 ? Math.round(Number(maxBudget)) : null;
        await tx(
          `INSERT INTO seeker_profiles (user_id, campus_id, faculty, preferred_type, max_budget, bio)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            newUserId,
            campusId,
            faculty?.trim() || null,
            cleanPref,
            budget,
            bio?.trim() || null,
          ]
        );
      }

      return newUserId;
    });

    const token = await createAuthSession(userId, req);
    setSessionCookie(res, token);
    const user = await getUserById(userId);

    res.status(201).json({ user, token });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!cleanEmail || !password) {
      return res.status(400).json({ error: 'Ingresa tu correo y contraseña.' });
    }

    const { rows } = await query(
      `SELECT id, email, password_hash, two_factor_enabled, two_factor_method
       FROM users
       WHERE LOWER(email) = $1
       LIMIT 1`,
      [cleanEmail]
    );

    const account = rows[0];
    if (!account || !verifyPassword(password, account.password_hash)) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }

    if (!account.two_factor_enabled) {
      await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [account.id]);
      const token = await createAuthSession(account.id, req);
      setSessionCookie(res, token);
      const user = await getUserById(account.id);
      return res.json({ requiresTwoFactor: false, user, token });
    }

    const method = account.two_factor_method === 'totp' ? 'totp' : 'email_otp';
    const challengeToken = generateOpaqueToken(24);
    const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

    let codeHash = null;
    let devOtpPreview = null;
    if (method === 'email_otp') {
      const otp = generateOtpCode();
      codeHash = hashOtpCode(otp, challengeToken);
      if (!process.env.SMTP_HOST && process.env.DISABLE_OTP_PREVIEW !== 'true') {
        devOtpPreview = otp;
      }
      console.log(`[2FA OTP] Código de verificación para ${account.email}: ${otp}`);
    }

    await query(
      `INSERT INTO two_factor_challenges (user_id, challenge_token, method, code_hash, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [account.id, challengeToken, method, codeHash, expiresAt]
    );

    res.json({
      requiresTwoFactor: true,
      challengeToken,
      method,
      maskedEmail: maskEmail(account.email),
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      ...(devOtpPreview ? { devOtpPreview } : {}),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login/verify-2fa', async (req, res) => {
  try {
    const challengeToken = String(req.body?.challengeToken || '').trim();
    const code = String(req.body?.code || '').replace(/\s+/g, '');

    if (!challengeToken || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Ingresa el código de 6 dígitos.' });
    }

    const { rows } = await query(
      `SELECT c.id, c.user_id, c.method, c.code_hash, c.attempts, c.expires_at, c.consumed_at,
              u.totp_secret
       FROM two_factor_challenges c
       JOIN users u ON u.id = c.user_id
       WHERE c.challenge_token = $1
       LIMIT 1`,
      [challengeToken]
    );

    const challenge = rows[0];
    if (!challenge || challenge.consumed_at) {
      return res.status(400).json({ error: 'El reto de verificación no es válido o ya fue usado.' });
    }
    if (new Date(challenge.expires_at).getTime() <= Date.now()) {
      return res.status(400).json({ error: 'El código expiró. Inicia sesión de nuevo o solicita otro.' });
    }
    if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
      return res.status(429).json({
        error: 'Superaste el límite de intentos. Inicia sesión nuevamente.',
      });
    }

    let valid = false;
    if (challenge.method === 'totp') {
      valid = verifyTotpCode(challenge.totp_secret, code);
    } else {
      const candidateHash = hashOtpCode(code, challengeToken);
      valid = candidateHash === challenge.code_hash;
    }

    if (!valid) {
      const nextAttempts = challenge.attempts + 1;
      await query('UPDATE two_factor_challenges SET attempts = $1 WHERE id = $2', [
        nextAttempts,
        challenge.id,
      ]);
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
      return res.status(401).json({
        error:
          remaining > 0
            ? `Código incorrecto. Te quedan ${remaining} intento(s).`
            : 'Código incorrecto. Has agotado los intentos permitidos.',
      });
    }

    await query('UPDATE two_factor_challenges SET consumed_at = NOW() WHERE id = $1', [
      challenge.id,
    ]);
    await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [challenge.user_id]);

    const token = await createAuthSession(challenge.user_id, req);
    setSessionCookie(res, token);
    const user = await getUserById(challenge.user_id);

    res.json({ user, token });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login/resend-2fa', async (req, res) => {
  try {
    const challengeToken = String(req.body?.challengeToken || '').trim();
    if (!challengeToken) {
      return res.status(400).json({ error: 'Token de verificación faltante.' });
    }

    const { rows } = await query(
      `SELECT c.id, c.method, c.consumed_at, u.email
       FROM two_factor_challenges c
       JOIN users u ON u.id = c.user_id
       WHERE c.challenge_token = $1
       LIMIT 1`,
      [challengeToken]
    );

    const challenge = rows[0];
    if (!challenge || challenge.consumed_at) {
      return res.status(400).json({ error: 'La solicitud de verificación ya no está activa.' });
    }
    if (challenge.method !== 'email_otp') {
      return res.status(400).json({ error: 'Usa el código dinámico de tu app autenticadora.' });
    }

    const otp = generateOtpCode();
    const codeHash = hashOtpCode(otp, challengeToken);
    const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

    await query(
      `UPDATE two_factor_challenges
       SET code_hash = $1, attempts = 0, expires_at = $2
       WHERE id = $3`,
      [codeHash, expiresAt, challenge.id]
    );

    console.log(`[2FA OTP] Nuevo código para ${challenge.email}: ${otp}`);

    res.json({
      ok: true,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      ...(!process.env.SMTP_HOST && process.env.DISABLE_OTP_PREVIEW !== 'true'
        ? { devOtpPreview: otp }
        : {}),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    if (req.sessionToken) {
      await query('DELETE FROM auth_sessions WHERE token_hash = $1', [sha256(req.sessionToken)]);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/2fa/setup-totp', requireAuth, async (req, res) => {
  try {
    const secret = generateTotpSecret();
    const otpauthUri = buildOtpAuthUri({ secret, email: req.authUser.email });
    const setupToken = createTotpSetupToken(req.authUser.id, secret);
    res.json({ secret, otpauthUri, setupToken });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/2fa/enable', requireAuth, async (req, res) => {
  try {
    const method = req.body?.method === 'totp' ? 'totp' : 'email_otp';

    if (method === 'totp') {
      const setupToken = String(req.body?.setupToken || '');
      const code = String(req.body?.code || '');
      const secret = verifyTotpSetupToken(setupToken, req.authUser.id);
      if (!secret) {
        return res.status(400).json({ error: 'El token de configuración TOTP expiró. Genera otro.' });
      }
      if (!verifyTotpCode(secret, code)) {
        return res.status(400).json({ error: 'El código de 6 dígitos de tu app no coincide.' });
      }
      await query(
        `UPDATE users
         SET two_factor_enabled = TRUE, two_factor_method = 'totp', totp_secret = $1, updated_at = NOW()
         WHERE id = $2`,
        [secret, req.authUser.id]
      );
    } else {
      await query(
        `UPDATE users
         SET two_factor_enabled = TRUE, two_factor_method = 'email_otp', updated_at = NOW()
         WHERE id = $1`,
        [req.authUser.id]
      );
    }

    const user = await getUserById(req.authUser.id);
    res.json({ user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/2fa/disable', requireAuth, async (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.authUser.id]);
    if (!rows[0] || !verifyPassword(currentPassword, rows[0].password_hash)) {
      return res.status(401).json({ error: 'Contraseña actual incorrecta.' });
    }

    await query(
      `UPDATE users
       SET two_factor_enabled = FALSE, totp_secret = NULL, updated_at = NOW()
       WHERE id = $1`,
      [req.authUser.id]
    );
    const user = await getUserById(req.authUser.id);
    res.json({ user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/change-password', requireAuth, async (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.authUser.id]);
    if (!rows[0] || !verifyPassword(currentPassword, rows[0].password_hash)) {
      return res.status(401).json({ error: 'Tu contraseña actual es incorrecta.' });
    }

    const pwdErr = validatePasswordStrength(newPassword);
    if (pwdErr) {
      return res.status(400).json({ error: pwdErr });
    }

    const newHash = hashPassword(newPassword);
    await query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
      newHash,
      req.authUser.id,
    ]);
    if (req.sessionToken) {
      await query('DELETE FROM auth_sessions WHERE user_id = $1 AND token_hash <> $2', [
        req.authUser.id,
        sha256(req.sessionToken),
      ]);
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function getInquiriesForUser(authUser) {
  if (!authUser) return [];
  if (authUser.role === 'landlord') {
    const { rows } = await query(
      `SELECT pi.id, pi.property_id, pi.student_id, pi.message, pi.reply_message,
              pi.status, pi.created_at, pi.replied_at,
              p.title AS property_title, p.price AS property_price,
              u.full_name AS student_name, u.email AS student_email, u.faculty AS student_faculty
       FROM property_inquiries pi
       JOIN properties p ON p.id = pi.property_id
       JOIN users u ON u.id = pi.student_id
       WHERE p.landlord_id = $1
       ORDER BY pi.created_at DESC`,
      [authUser.id]
    );
    return rows.map((r) => ({
      id: Number(r.id),
      propertyId: Number(r.property_id),
      propertyTitle: r.property_title,
      propertyPrice: Number(r.property_price),
      studentId: Number(r.student_id),
      studentName: r.student_name,
      studentEmail: r.student_email,
      studentFaculty: r.student_faculty,
      message: r.message,
      replyMessage: r.reply_message || null,
      status: r.status,
      createdAt: r.created_at,
      repliedAt: r.replied_at || null,
    }));
  }

  const { rows } = await query(
    `SELECT pi.id, pi.property_id, pi.student_id, pi.message, pi.reply_message,
            pi.status, pi.created_at, pi.replied_at,
            p.title AS property_title, p.price AS property_price,
            u.full_name AS landlord_name
     FROM property_inquiries pi
     JOIN properties p ON p.id = pi.property_id
     JOIN users u ON u.id = p.landlord_id
     WHERE pi.student_id = $1
     ORDER BY pi.created_at DESC`,
    [authUser.id]
  );
  return rows.map((r) => ({
    id: Number(r.id),
    propertyId: Number(r.property_id),
    propertyTitle: r.property_title,
    propertyPrice: Number(r.property_price),
    landlordName: r.landlord_name,
    message: r.message,
    replyMessage: r.reply_message || null,
    status: r.status,
    createdAt: r.created_at,
    repliedAt: r.replied_at || null,
  }));
}

async function getLandlordReservations(landlordId) {
  const { rows } = await query(
    `SELECT b.id AS booking_id, b.status, b.payment_method, b.spei_reference, b.paid_at,
            bi.deposit_amount, bi.monthly_rent,
            p.id AS property_id, p.title AS property_title,
            u.full_name AS student_name, u.email AS student_email
     FROM booking_items bi
     JOIN bookings b ON b.id = bi.booking_id
     JOIN properties p ON p.id = bi.property_id
     JOIN users u ON u.id = b.user_id
     WHERE p.landlord_id = $1 AND b.status <> 'draft'
     ORDER BY b.paid_at DESC NULLS LAST, b.created_at DESC`,
    [landlordId]
  );
  return rows.map((r) => ({
    bookingId: Number(r.booking_id),
    propertyId: Number(r.property_id),
    propertyTitle: r.property_title,
    studentName: r.student_name,
    studentEmail: r.student_email,
    depositAmount: Number(r.deposit_amount),
    monthlyRent: Number(r.monthly_rent),
    status: r.status,
    paymentMethod: r.payment_method,
    reference: r.spei_reference,
    paidAt: r.paid_at,
  }));
}

// Carga inicial unificada para el frontend
app.get('/api/bootstrap', async (req, res) => {
  try {
    const userId = req.authUser?.id || null;
    const isLandlord = req.authUser?.role === 'landlord';
    const [campusesRes, categoriesRes, propertiesRes, tipsRes, testimonialsRes] =
      await Promise.all([
        query('SELECT id, code, name, city, state, is_featured FROM campuses ORDER BY is_featured DESC, name ASC'),
        query('SELECT id, slug, title, label, description, tone, sort_order FROM property_categories ORDER BY sort_order ASC'),
        query("SELECT * FROM v_properties_catalog WHERE status = 'published' ORDER BY created_at DESC, id ASC"),
        query('SELECT id, slug, title, teaser, body, sort_order FROM tips ORDER BY sort_order ASC'),
        query(
          `SELECT t.id, t.author_name, t.initials, t.role_label, t.avatar_class, t.quote, t.rating,
                  c.code AS campus_code, p.title AS property_title
           FROM testimonials t
           LEFT JOIN campuses c ON c.id = t.campus_id
           LEFT JOIN properties p ON p.id = t.property_id
           WHERE t.is_featured = TRUE
           ORDER BY t.id ASC`
        ),
      ]);

    const [favorites, bookingState, paymentMethods, myPropertiesRes, inquiries, landlordBookings] =
      userId
        ? await Promise.all([
            getFavoritesForUser(userId),
            getDraftBookingState(userId),
            getPaymentMethodsForUser(userId),
            isLandlord
              ? query(
                  'SELECT * FROM v_properties_catalog WHERE landlord_id = $1 ORDER BY created_at DESC, id DESC',
                  [userId]
                )
              : Promise.resolve({ rows: [] }),
            getInquiriesForUser(req.authUser),
            isLandlord ? getLandlordReservations(userId) : Promise.resolve([]),
          ])
        : [[], { items: [], history: [] }, [], { rows: [] }, [], []];

    res.json({
      campuses: campusesRes.rows.map((c) => ({
        id: Number(c.id),
        value: c.code,
        label: c.name,
        city: c.city,
        state: c.state,
        isFeatured: Boolean(c.is_featured),
      })),
      categories: categoriesRes.rows.map((cat) => ({
        id: cat.slug,
        title: cat.title,
        label: cat.label,
        description: cat.description,
        filter: cat.slug,
        tone: cat.tone,
      })),
      properties: propertiesRes.rows.map(mapProperty),
      myProperties: myPropertiesRes.rows.map(mapProperty),
      inquiries,
      landlordBookings,
      tips: tipsRes.rows,
      testimonials: testimonialsRes.rows.map((t) => ({
        id: Number(t.id),
        initials: t.initials,
        name: t.author_name,
        role: t.role_label,
        quote: t.quote,
        avatar: t.avatar_class,
        rating: Number(t.rating),
        campusCode: t.campus_code,
        propertyTitle: t.property_title,
      })),
      user: req.authUser || null,
      favorites,
      bookings: bookingState.items,
      bookingHistory: bookingState.history,
      paymentMethods,
      speiDestination: {
        bank: 'STP (Sistema de Transferencias y Pagos)',
        beneficiary: 'UniHabitat Custodia Estudiantil S.A. de C.V.',
        clabe: UNIHABITAT_CLABE,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Propiedades: listar y filtrar
app.get('/api/properties', async (req, res) => {
  try {
    const { category, q, maxBudget, preference } = req.query;
    const { rows } = await query(
      "SELECT * FROM v_properties_catalog WHERE status = 'published' ORDER BY created_at DESC, id ASC"
    );
    let list = rows.map(mapProperty);

    if (category && category !== 'all') {
      list = list.filter(
        (p) =>
          p.type === category ||
          (category === 'cerca' && p.distance.toLowerCase().includes('mins')) ||
          (category === 'verified' && p.tag === 'Verificado') ||
          p.amenities.includes(category)
      );
    }
    if (q) {
      const term = String(q).toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(term) ||
          p.campus.toLowerCase().includes(term) ||
          p.distance.toLowerCase().includes(term)
      );
    }
    if (maxBudget && maxBudget !== 'all') {
      const cap = Number(maxBudget);
      if (Number.isFinite(cap)) list = list.filter((p) => p.price <= cap);
    }
    if (preference && preference !== 'all') {
      list = list.filter((p) => p.amenities.includes(preference));
    }

    res.json({ properties: list });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const CATEGORY_LABEL_MAP = {
  departamento: 'Departamentos Completos',
  habitacion: 'Habitación Privada',
  roomie: 'Busco Roomie',
};

async function resolveOrCreateCampus(tx, campusName) {
  let campusRow = (
    await tx(
      'SELECT id, code FROM campuses WHERE LOWER(code) = LOWER($1) OR LOWER(name) LIKE LOWER($2) LIMIT 1',
      [campusName.trim(), `%${campusName.trim()}%`]
    )
  ).rows[0];

  if (!campusRow) {
    const insertedCampus = await tx(
      `INSERT INTO campuses (code, name, city, state, is_featured)
       VALUES ($1, $2, 'México', 'Por definir', FALSE)
       RETURNING id, code`,
      [campusName.trim().slice(0, 40), campusName.trim()]
    );
    campusRow = insertedCampus.rows[0];
  }
  return campusRow;
}

async function syncAmenitiesForProperty(tx, propertyId, amenities, gender) {
  const cleanAmenities = Array.isArray(amenities)
    ? amenities.map((a) => String(a).trim()).filter(Boolean)
    : String(amenities || '')
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean);

  if (gender === 'Solo Chicas' && !cleanAmenities.includes('Solo Chicas')) {
    cleanAmenities.push('Solo Chicas');
  }
  if (cleanAmenities.length === 0) {
    cleanAmenities.push('Servicios Incluidos');
  }

  await tx('DELETE FROM property_amenities WHERE property_id = $1', [propertyId]);

  for (const name of cleanAmenities) {
    const slug = slugify(name);
    if (!slug) continue;
    await tx(
      `INSERT INTO amenities (name, slug, is_filterable)
       VALUES ($1, $2, $3)
       ON CONFLICT (slug) DO NOTHING`,
      [name, slug, name === 'Solo Chicas' || name === 'Servicios Incluidos']
    );
    const amenityRow = (
      await tx('SELECT id FROM amenities WHERE slug = $1 LIMIT 1', [slug])
    ).rows[0];
    if (amenityRow) {
      await tx(
        `INSERT INTO property_amenities (property_id, amenity_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [propertyId, amenityRow.id]
      );
    }
  }
}

// Publicar nueva propiedad (solo cuentas Arrendador / Anfitrión)
app.post('/api/properties', requireLandlord, async (req, res) => {
  try {
    const {
      title,
      type = 'habitacion',
      price,
      deposit,
      campus,
      distance,
      walkingMinutes,
      gender = 'Mixto',
      description,
      houseRules,
      amenities = [],
    } = req.body || {};

    if (!title?.trim() || !campus?.trim() || !description?.trim() || !Number(price)) {
      return res.status(400).json({
        error: 'Título, modalidad, renta mensual, campus y descripción son obligatorios.',
      });
    }

    const numericPrice = Math.round(Number(price));
    if (numericPrice <= 0) {
      return res.status(400).json({ error: 'La renta mensual debe ser mayor a 0.' });
    }

    const numericDeposit =
      deposit !== undefined && deposit !== ''
        ? Math.max(0, Math.round(Number(deposit)))
        : Math.round(numericPrice * 0.15);

    const ownerId = req.authUser.id;
    const categoryLabel = CATEGORY_LABEL_MAP[type] || 'Habitación Privada';

    const createdProperty = await withTransaction(async (tx) => {
      const campusRow = await resolveOrCreateCampus(tx, campus);
      const catRow = (
        await tx('SELECT id FROM property_categories WHERE slug = $1 LIMIT 1', [type])
      ).rows[0];

      const walking =
        walkingMinutes !== undefined && walkingMinutes !== ''
          ? Math.max(0, Math.round(Number(walkingMinutes)))
          : 10;
      const distText = distance?.trim() || `${walking} mins a ${campusRow.code}`;

      const propRes = await tx(
        `INSERT INTO properties (
           landlord_id, campus_id, category_id, title, type, category,
           price, deposit, distance, walking_minutes, gender, tag, status,
           image, image_remote, description, house_rules, is_verified
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'Nuevo', 'published',
                 '/images/placeholders/property.jpg',
                 'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=800&q=80',
                 $12, $13, FALSE)
         RETURNING id`,
        [
          ownerId,
          campusRow.id,
          catRow?.id || null,
          title.trim(),
          type,
          categoryLabel,
          numericPrice,
          numericDeposit,
          distText,
          walking,
          gender,
          description.trim(),
          houseRules?.trim() || null,
        ]
      );
      const propertyId = Number(propRes.rows[0].id);

      await syncAmenitiesForProperty(tx, propertyId, amenities, gender);

      await tx(
        `INSERT INTO verification_requests (property_id, submitted_by, status)
         VALUES ($1, $2, 'pending')`,
        [propertyId, ownerId]
      );

      const fullRow = (
        await tx('SELECT * FROM v_properties_catalog WHERE id = $1', [propertyId])
      ).rows[0];
      return mapProperty(fullRow);
    });

    res.status(201).json({ property: createdProperty });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Editar publicación propia (solo Arrendador)
app.put('/api/properties/:id', requireLandlord, async (req, res) => {
  try {
    const propertyId = Number(req.params.id);
    if (!Number.isInteger(propertyId) || propertyId <= 0) {
      return res.status(400).json({ error: 'ID de propiedad inválido.' });
    }

    const existingRes = await query('SELECT id, landlord_id FROM properties WHERE id = $1', [
      propertyId,
    ]);
    const existing = existingRes.rows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Publicación no encontrada.' });
    }
    if (Number(existing.landlord_id) !== req.authUser.id && req.authUser.role !== 'admin') {
      return res.status(403).json({ error: 'Solo el propietario puede editar esta publicación.' });
    }

    const {
      title,
      type = 'habitacion',
      price,
      deposit,
      campus,
      distance,
      walkingMinutes,
      gender = 'Mixto',
      description,
      houseRules,
      status = 'published',
      amenities = [],
    } = req.body || {};

    if (!title?.trim() || !campus?.trim() || !description?.trim() || !Number(price)) {
      return res.status(400).json({
        error: 'Título, modalidad, renta mensual, campus y descripción son obligatorios.',
      });
    }

    const numericPrice = Math.round(Number(price));
    if (numericPrice <= 0) {
      return res.status(400).json({ error: 'La renta mensual debe ser mayor a 0.' });
    }

    const numericDeposit =
      deposit !== undefined && deposit !== ''
        ? Math.max(0, Math.round(Number(deposit)))
        : Math.round(numericPrice * 0.15);

    const allowedStatuses = ['published', 'paused', 'rented'];
    const nextStatus = allowedStatuses.includes(status) ? status : 'published';
    const categoryLabel = CATEGORY_LABEL_MAP[type] || 'Habitación Privada';

    const updatedProperty = await withTransaction(async (tx) => {
      const campusRow = await resolveOrCreateCampus(tx, campus);
      const catRow = (
        await tx('SELECT id FROM property_categories WHERE slug = $1 LIMIT 1', [type])
      ).rows[0];
      const walking =
        walkingMinutes !== undefined && walkingMinutes !== ''
          ? Math.max(0, Math.round(Number(walkingMinutes)))
          : 10;
      const distText = distance?.trim() || `${walking} mins a ${campusRow.code}`;

      await tx(
        `UPDATE properties
         SET campus_id = $1,
             category_id = $2,
             title = $3,
             type = $4,
             category = $5,
             price = $6,
             deposit = $7,
             distance = $8,
             walking_minutes = $9,
             gender = $10,
             status = $11,
             description = $12,
             house_rules = $13,
             updated_at = NOW()
         WHERE id = $14`,
        [
          campusRow.id,
          catRow?.id || null,
          title.trim(),
          type,
          categoryLabel,
          numericPrice,
          numericDeposit,
          distText,
          walking,
          gender,
          nextStatus,
          description.trim(),
          houseRules?.trim() || null,
          propertyId,
        ]
      );

      await syncAmenitiesForProperty(tx, propertyId, amenities, gender);

      const fullRow = (
        await tx('SELECT * FROM v_properties_catalog WHERE id = $1', [propertyId])
      ).rows[0];
      return mapProperty(fullRow);
    });

    res.json({ property: updatedProperty });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Eliminar publicación propia (solo Arrendador)
app.delete('/api/properties/:id', requireLandlord, async (req, res) => {
  try {
    const propertyId = Number(req.params.id);
    if (!Number.isInteger(propertyId) || propertyId <= 0) {
      return res.status(400).json({ error: 'ID de propiedad inválido.' });
    }

    const existingRes = await query('SELECT id, landlord_id FROM properties WHERE id = $1', [
      propertyId,
    ]);
    const existing = existingRes.rows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Publicación no encontrada.' });
    }
    if (Number(existing.landlord_id) !== req.authUser.id && req.authUser.role !== 'admin') {
      return res.status(403).json({ error: 'Solo el propietario puede eliminar esta publicación.' });
    }

    await query('DELETE FROM properties WHERE id = $1', [propertyId]);
    res.json({ ok: true, deletedId: propertyId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Favoritos enlazados al usuario
app.get('/api/favorites', requireAuth, async (req, res) => {
  try {
    const favorites = await getFavoritesForUser(req.authUser.id);
    res.json({ favorites });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/favorites/toggle', requireAuth, async (req, res) => {
  try {
    const userId = req.authUser.id;
    const propertyId = Number(req.body?.propertyId);
    if (!Number.isInteger(propertyId) || propertyId <= 0) {
      return res.status(400).json({ error: 'propertyId inválido' });
    }

    const existsRes = await query(
      'SELECT id FROM favorites WHERE user_id = $1 AND property_id = $2',
      [userId, propertyId]
    );

    let action = 'added';
    if (existsRes.rows[0]) {
      await query('DELETE FROM favorites WHERE id = $1', [existsRes.rows[0].id]);
      action = 'removed';
    } else {
      await query('INSERT INTO favorites (user_id, property_id) VALUES ($1, $2)', [
        userId,
        propertyId,
      ]);
    }

    const favorites = await getFavoritesForUser(userId);
    res.json({ action, favorites });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Apartados (carrito draft + checkout SPEI con historial)
app.get('/api/bookings', requireAuth, async (req, res) => {
  try {
    const state = await getDraftBookingState(req.authUser.id);
    res.json(state);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/bookings/items', requireAuth, async (req, res) => {
  try {
    const userId = req.authUser.id;
    const propertyId = Number(req.body?.propertyId);
    if (!Number.isInteger(propertyId) || propertyId <= 0) {
      return res.status(400).json({ error: 'propertyId inválido' });
    }

    await withTransaction(async (tx) => {
      const propRow = (
        await tx('SELECT id, landlord_id, price, deposit FROM properties WHERE id = $1', [
          propertyId,
        ])
      ).rows[0];
      if (!propRow) throw new Error('Propiedad no encontrada');
      if (Number(propRow.landlord_id) === userId) {
        throw new Error('No puedes apartar tu propia publicación.');
      }

      let draftRow = (
        await tx(
          "SELECT id FROM bookings WHERE user_id = $1 AND status = 'draft' ORDER BY id DESC LIMIT 1",
          [userId]
        )
      ).rows[0];

      if (!draftRow) {
        draftRow = (
          await tx("INSERT INTO bookings (user_id, status) VALUES ($1, 'draft') RETURNING id", [
            userId,
          ])
        ).rows[0];
      }

      await tx(
        `INSERT INTO booking_items (booking_id, property_id, deposit_amount, monthly_rent)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (booking_id, property_id) DO NOTHING`,
        [draftRow.id, propertyId, propRow.deposit, propRow.price]
      );

      await syncBookingSubtotal(tx, draftRow.id);
    });

    const state = await getDraftBookingState(userId);
    res.json(state);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/bookings/items/:propertyId', requireAuth, async (req, res) => {
  try {
    const userId = req.authUser.id;
    const propertyId = Number(req.params.propertyId);

    await withTransaction(async (tx) => {
      const draftRow = (
        await tx(
          "SELECT id FROM bookings WHERE user_id = $1 AND status = 'draft' ORDER BY id DESC LIMIT 1",
          [userId]
        )
      ).rows[0];

      if (!draftRow) return;
      await tx('DELETE FROM booking_items WHERE booking_id = $1 AND property_id = $2', [
        draftRow.id,
        propertyId,
      ]);
      await syncBookingSubtotal(tx, draftRow.id);
    });

    const state = await getDraftBookingState(userId);
    res.json(state);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Métodos de pago guardados (Tarjeta y SPEI)
app.get('/api/payment-methods', requireAuth, async (req, res) => {
  try {
    const paymentMethods = await getPaymentMethodsForUser(req.authUser.id);
    res.json({ paymentMethods });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/payment-methods', requireAuth, async (req, res) => {
  try {
    const userId = req.authUser.id;
    const {
      methodType,
      label,
      holderName,
      cardNumber,
      expMonth,
      expYear,
      bankName,
      clabeOrAccount,
      setDefault = false,
    } = req.body || {};

    if (!holderName?.trim()) {
      return res.status(400).json({ error: 'El nombre del titular es obligatorio.' });
    }

    let brand;
    let last4;
    let parsedMonth = null;
    let parsedYear = null;
    const normalizedType = methodType === 'card' ? 'card' : 'SPEI';

    if (normalizedType === 'card') {
      const digits = String(cardNumber || '').replace(/\D/g, '');
      if (digits.length < 15 || digits.length > 16) {
        return res.status(400).json({ error: 'El número de tarjeta debe tener 15 o 16 dígitos.' });
      }
      parsedMonth = Number(expMonth);
      parsedYear = Number(expYear);
      if (parsedYear < 100) parsedYear += 2000;
      if (!Number.isInteger(parsedMonth) || parsedMonth < 1 || parsedMonth > 12) {
        return res.status(400).json({ error: 'Mes de expiración inválido (01-12).' });
      }
      if (!Number.isInteger(parsedYear) || parsedYear < 2025) {
        return res.status(400).json({ error: 'Año de expiración inválido o tarjeta vencida.' });
      }
      brand = detectCardBrand(digits);
      last4 = digits.slice(-4);
    } else {
      if (!bankName?.trim()) {
        return res.status(400).json({ error: 'Selecciona el banco para transferencia SPEI.' });
      }
      const digits = String(clabeOrAccount || '').replace(/\D/g, '');
      if (digits.length < 4) {
        return res.status(400).json({ error: 'Ingresa al menos los últimos 4 dígitos de tu cuenta/CLABE.' });
      }
      brand = bankName.trim();
      last4 = digits.slice(-4);
    }

    const createdMethod = await withTransaction(async (tx) => {
      if (setDefault) {
        await tx('UPDATE payment_methods SET is_default = FALSE WHERE user_id = $1', [userId]);
      }
      const finalLabel =
        label?.trim() || (normalizedType === 'card' ? `${brand} •••• ${last4}` : `Cuenta ${brand}`);
      const inserted = await tx(
        `INSERT INTO payment_methods (
           user_id, method_type, label, brand, last4, holder_name, exp_month, exp_year, bank_name, is_default
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          userId,
          normalizedType,
          finalLabel,
          brand,
          last4,
          holderName.trim(),
          parsedMonth,
          parsedYear,
          bankName?.trim() || null,
          Boolean(setDefault),
        ]
      );
      return mapPaymentMethod(inserted.rows[0]);
    });

    const paymentMethods = await getPaymentMethodsForUser(userId);
    res.status(201).json({ paymentMethod: createdMethod, paymentMethods });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/payment-methods/:id/default', requireAuth, async (req, res) => {
  try {
    const userId = req.authUser.id;
    const id = Number(req.params.id);

    await withTransaction(async (tx) => {
      await tx('UPDATE payment_methods SET is_default = FALSE WHERE user_id = $1', [userId]);
      await tx('UPDATE payment_methods SET is_default = TRUE WHERE id = $1 AND user_id = $2', [
        id,
        userId,
      ]);
    });
    const paymentMethods = await getPaymentMethodsForUser(userId);
    res.json({ paymentMethods });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/payment-methods/:id', requireAuth, async (req, res) => {
  try {
    const userId = req.authUser.id;
    const id = Number(req.params.id);
    await query('DELETE FROM payment_methods WHERE id = $1 AND user_id = $2', [id, userId]);
    const paymentMethods = await getPaymentMethodsForUser(userId);
    res.json({ paymentMethods });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/bookings/checkout', requireAuth, async (req, res) => {
  try {
    const userId = req.authUser.id;
    const paymentMethod = req.body?.paymentMethod === 'card' ? 'card' : 'SPEI';
    const paymentMethodId = req.body?.paymentMethodId ? Number(req.body.paymentMethodId) : null;
    const savePaymentMethod = Boolean(req.body?.savePaymentMethod);
    const cardDetails = req.body?.cardDetails || {};
    const speiDetails = req.body?.speiDetails || {};

    const receipt = await withTransaction(async (tx) => {
      const draftRow = (
        await tx(
          "SELECT id, subtotal_deposit FROM bookings WHERE user_id = $1 AND status = 'draft' ORDER BY id DESC LIMIT 1",
          [userId]
        )
      ).rows[0];

      if (!draftRow) {
        throw new Error('No hay apartados pendientes por confirmar');
      }

      const itemsCountRes = await tx(
        'SELECT COUNT(*)::int AS total FROM booking_items WHERE booking_id = $1',
        [draftRow.id]
      );
      if (itemsCountRes.rows[0].total === 0) {
        throw new Error('Tu carrito de apartado está vacío');
      }

      const subtotal = await syncBookingSubtotal(tx, draftRow.id);
      let usedPaymentMethodId = paymentMethodId;
      let providerBrand = paymentMethod === 'card' ? 'Tarjeta' : 'SPEI';
      let last4 = null;
      let bankName = null;
      let clabeDestination = paymentMethod === 'SPEI' ? UNIHABITAT_CLABE : null;
      let trackingKey = null;
      let installments = 1;

      if (usedPaymentMethodId) {
        const pmRow = (
          await tx('SELECT * FROM payment_methods WHERE id = $1 AND user_id = $2', [
            usedPaymentMethodId,
            userId,
          ])
        ).rows[0];
        if (!pmRow) throw new Error('El método de pago seleccionado no existe');
        if (pmRow.method_type !== paymentMethod) {
          throw new Error('El método de pago guardado no coincide con la modalidad elegida');
        }
        providerBrand = pmRow.brand;
        last4 = pmRow.last4;
        bankName = pmRow.bank_name || pmRow.brand;
      }

      if (paymentMethod === 'card') {
        installments = [1, 3, 6].includes(Number(cardDetails.installments))
          ? Number(cardDetails.installments)
          : 1;

        if (!usedPaymentMethodId) {
          const digits = String(cardDetails.cardNumber || '').replace(/\D/g, '');
          const holder = String(cardDetails.holderName || '').trim();
          const cvv = String(cardDetails.cvv || '').replace(/\D/g, '');
          let expMonth = Number(cardDetails.expMonth);
          let expYear = Number(cardDetails.expYear);
          if (expYear < 100) expYear += 2000;

          if (!holder) throw new Error('Ingresa el nombre del titular de la tarjeta.');
          if (digits.length < 15 || digits.length > 16) {
            throw new Error('Número de tarjeta inválido (debe tener 15 o 16 dígitos).');
          }
          if (!Number.isInteger(expMonth) || expMonth < 1 || expMonth > 12) {
            throw new Error('Mes de expiración inválido (01-12).');
          }
          if (!Number.isInteger(expYear) || expYear < 2025) {
            throw new Error('Año de expiración inválido.');
          }
          if (cvv.length < 3 || cvv.length > 4) {
            throw new Error('CVV inválido (3 o 4 dígitos).');
          }

          providerBrand = detectCardBrand(digits);
          last4 = digits.slice(-4);

          if (savePaymentMethod) {
            const savedPm = await tx(
              `INSERT INTO payment_methods (
                 user_id, method_type, label, brand, last4, holder_name, exp_month, exp_year, is_default
               )
               VALUES ($1, 'card', $2, $3, $4, $5, $6, $7, FALSE)
               RETURNING id`,
              [userId, `${providerBrand} •••• ${last4}`, providerBrand, last4, holder, expMonth, expYear]
            );
            usedPaymentMethodId = Number(savedPm.rows[0].id);
          }
        } else {
          const cvv = String(cardDetails.cvv || '').replace(/\D/g, '');
          if (cvv.length < 3 || cvv.length > 4) {
            throw new Error('Ingresa el CVV (3 o 4 dígitos) para autorizar tu tarjeta guardada.');
          }
        }
        trackingKey = `AUTH-${Math.floor(100000 + Math.random() * 900000)}`;
      } else {
        bankName = String(speiDetails.bankName || bankName || '').trim();
        if (!bankName) {
          throw new Error('Selecciona el banco desde el cual realizas tu transferencia SPEI.');
        }
        providerBrand = bankName;
        const senderAccount = String(speiDetails.senderLast4 || '').replace(/\D/g, '');
        if (!last4 && senderAccount.length >= 4) {
          last4 = senderAccount.slice(-4);
        }
        trackingKey =
          String(speiDetails.trackingKey || '').trim() ||
          `SPEI-${Date.now().toString().slice(-8)}`;

        if (!usedPaymentMethodId && savePaymentMethod && last4) {
          const savedPm = await tx(
            `INSERT INTO payment_methods (
               user_id, method_type, label, brand, last4, holder_name, bank_name, is_default
             )
             VALUES ($1, 'SPEI', $2, $3, $4, $5, $6, FALSE)
             RETURNING id`,
            [
              userId,
              `Cuenta ${bankName}`,
              bankName,
              last4,
              String(speiDetails.holderName || 'Titular').trim(),
              bankName,
            ]
          );
          usedPaymentMethodId = Number(savedPm.rows[0].id);
        }
      }

      const referenceCode = `UH-${paymentMethod === 'card' ? 'CARD' : 'SPEI'}-${Date.now()
        .toString()
        .slice(-6)}`;

      const updated = await tx(
        `UPDATE bookings
         SET status = 'paid_escrow',
             payment_method = $1,
             spei_reference = $2,
             subtotal_deposit = $3,
             paid_at = NOW()
         WHERE id = $4
         RETURNING id, status, payment_method, spei_reference, subtotal_deposit, paid_at`,
        [paymentMethod, referenceCode, subtotal, draftRow.id]
      );

      const paymentRes = await tx(
        `INSERT INTO payments (
           booking_id, user_id, payment_method_id, method_type, provider_brand,
           last4, bank_name, clabe_destination, tracking_key, reference_code,
           installments, amount, commission_amount, status, confirmed_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, 'authorized_escrow', NOW())
         RETURNING *`,
        [
          draftRow.id,
          userId,
          usedPaymentMethodId,
          paymentMethod,
          providerBrand,
          last4,
          bankName,
          clabeDestination,
          trackingKey,
          referenceCode,
          installments,
          subtotal,
        ]
      );

      return {
        ...updated.rows[0],
        paymentId: Number(paymentRes.rows[0].id),
        providerBrand,
        last4,
        bankName,
        clabeDestination,
        trackingKey,
        installments,
        amount: subtotal,
      };
    });

    const [state, paymentMethods] = await Promise.all([
      getDraftBookingState(userId),
      getPaymentMethodsForUser(userId),
    ]);
    res.json({ receipt, paymentMethods, ...state });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Perfil de usuario (actualiza users + seeker_profiles o landlord_profiles)
app.patch('/api/profile', requireAuth, async (req, res) => {
  try {
    const userId = req.authUser.id;
    const {
      fullName,
      faculty,
      phone,
      campusCode,
      preferredType,
      maxBudget,
      bio,
      displayName,
      landlordType,
      zone,
      responseTime,
    } = req.body || {};

    let campusId = null;
    if (campusCode) {
      const c = await query('SELECT id FROM campuses WHERE code = $1 LIMIT 1', [campusCode]);
      campusId = c.rows[0]?.id || null;
    }

    const cleanName = fullName?.trim();
    const initials = cleanName
      ? cleanName
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join('')
      : null;

    if (req.authUser.role === 'landlord') {
      const legalCheck = validateLandlordLegalFields(req.body || {}, { requireAll: false });
      if (legalCheck.error) {
        return res.status(400).json({ error: legalCheck.error });
      }
    }

    await withTransaction(async (tx) => {
      await tx(
        `UPDATE users
         SET full_name = COALESCE($1, full_name),
             initials = COALESCE($2, initials),
             faculty = COALESCE($3, faculty),
             phone = COALESCE($4, phone),
             campus_id = COALESCE($5, campus_id),
             updated_at = NOW()
         WHERE id = $6`,
        [
          cleanName || null,
          initials,
          faculty?.trim() || null,
          phone?.trim() || null,
          campusId,
          userId,
        ]
      );

      if (req.authUser.role === 'landlord') {
        const allowedTypes = ['particular', 'residencia', 'inmobiliaria'];
        const cleanType = allowedTypes.includes(landlordType) ? landlordType : null;
        const legalCheck = validateLandlordLegalFields(req.body || {}, { requireAll: false });
        if (legalCheck.error) {
          throw new Error(legalCheck.error);
        }
        await tx(
          `INSERT INTO landlord_profiles (
             user_id, display_name, landlord_type, zone, bio, response_time,
             curp, rfc, id_doc_type, id_doc_number, ownership_proof_type,
             ownership_doc_ref, address_reference, years_hosting
           )
           VALUES ($1, $2, COALESCE($3, 'particular'), $4, $5, COALESCE($6, 'Menos de 2 horas'),
                   $7, $8, COALESCE($9, 'INE'), $10, COALESCE($11, 'escrituras'), $12, $13, COALESCE($14, 1))
           ON CONFLICT (user_id) DO UPDATE
             SET display_name = COALESCE(EXCLUDED.display_name, landlord_profiles.display_name),
                 landlord_type = COALESCE($3, landlord_profiles.landlord_type),
                 zone = COALESCE(EXCLUDED.zone, landlord_profiles.zone),
                 bio = COALESCE(EXCLUDED.bio, landlord_profiles.bio),
                 response_time = COALESCE($6, landlord_profiles.response_time),
                 curp = COALESCE(EXCLUDED.curp, landlord_profiles.curp),
                 rfc = COALESCE(EXCLUDED.rfc, landlord_profiles.rfc),
                 id_doc_type = COALESCE($9, landlord_profiles.id_doc_type),
                 id_doc_number = COALESCE(EXCLUDED.id_doc_number, landlord_profiles.id_doc_number),
                 ownership_proof_type = COALESCE($11, landlord_profiles.ownership_proof_type),
                 ownership_doc_ref = COALESCE(EXCLUDED.ownership_doc_ref, landlord_profiles.ownership_doc_ref),
                 address_reference = COALESCE(EXCLUDED.address_reference, landlord_profiles.address_reference),
                 years_hosting = COALESCE($14, landlord_profiles.years_hosting),
                 updated_at = NOW()`,
          [
            userId,
            displayName?.trim() || cleanName || null,
            cleanType,
            zone?.trim() || null,
            bio?.trim() || null,
            responseTime?.trim() || null,
            legalCheck.curp,
            legalCheck.rfc,
            req.body?.idDocType ? legalCheck.idDocType : null,
            legalCheck.idDocNumber,
            req.body?.ownershipProofType ? legalCheck.ownershipProofType : null,
            legalCheck.ownershipDocRef,
            legalCheck.addressReference,
            req.body?.yearsHosting !== undefined && req.body?.yearsHosting !== ''
              ? legalCheck.yearsHosting
              : null,
          ]
        );
      } else {
        const allowedPref = ['all', 'departamento', 'habitacion', 'roomie'];
        const cleanPref = allowedPref.includes(preferredType) ? preferredType : null;
        const parsedBudget =
          maxBudget !== undefined && maxBudget !== '' && Number(maxBudget) > 0
            ? Math.round(Number(maxBudget))
            : null;
        await tx(
          `INSERT INTO seeker_profiles (user_id, campus_id, faculty, preferred_type, max_budget, bio)
           VALUES ($1, $2, $3, COALESCE($4, 'all'), $5, $6)
           ON CONFLICT (user_id) DO UPDATE
             SET campus_id = COALESCE(EXCLUDED.campus_id, seeker_profiles.campus_id),
                 faculty = COALESCE(EXCLUDED.faculty, seeker_profiles.faculty),
                 preferred_type = COALESCE($4, seeker_profiles.preferred_type),
                 max_budget = COALESCE(EXCLUDED.max_budget, seeker_profiles.max_budget),
                 bio = COALESCE(EXCLUDED.bio, seeker_profiles.bio),
                 updated_at = NOW()`,
          [userId, campusId, faculty?.trim() || null, cleanPref, parsedBudget, bio?.trim() || null]
        );
      }
    });

    const user = await getUserById(userId);
    res.json({ user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Newsletter
app.post('/api/newsletter', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const campusCode = req.body?.campusCode?.trim();
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
    }

    let campusId = null;
    if (campusCode) {
      const c = await query('SELECT id FROM campuses WHERE code = $1 LIMIT 1', [campusCode]);
      campusId = c.rows[0]?.id || null;
    }

    const { rows } = await query(
      `INSERT INTO newsletter_subscribers (email, campus_id, is_active)
       VALUES ($1, $2, TRUE)
       ON CONFLICT (email) DO UPDATE
         SET campus_id = COALESCE(EXCLUDED.campus_id, newsletter_subscribers.campus_id),
             is_active = TRUE
       RETURNING id, email, campus_id, subscribed_at`,
      [email, campusId]
    );
    res.status(201).json({ subscriber: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Consultas a propiedades (Buscador envía -> Arrendador responde)
app.get('/api/inquiries', requireAuth, async (req, res) => {
  try {
    const inquiries = await getInquiriesForUser(req.authUser);
    res.json({ inquiries });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/inquiries', requireAuth, async (req, res) => {
  try {
    const studentId = req.authUser.id;
    const propertyId = Number(req.body?.propertyId);
    const message = String(req.body?.message || '').trim();
    if (!Number.isInteger(propertyId) || !message) {
      return res.status(400).json({ error: 'Propiedad y mensaje son obligatorios.' });
    }

    const propRes = await query('SELECT id, landlord_id FROM properties WHERE id = $1', [propertyId]);
    if (!propRes.rows[0]) {
      return res.status(404).json({ error: 'Propiedad no encontrada.' });
    }
    if (Number(propRes.rows[0].landlord_id) === studentId) {
      return res.status(400).json({ error: 'No puedes enviar una consulta a tu propia publicación.' });
    }

    await query(
      `INSERT INTO property_inquiries (property_id, student_id, message)
       VALUES ($1, $2, $3)`,
      [propertyId, studentId, message]
    );
    const inquiries = await getInquiriesForUser(req.authUser);
    res.status(201).json({ inquiries });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/inquiries/:id/reply', requireLandlord, async (req, res) => {
  try {
    const inquiryId = Number(req.params.id);
    const replyMessage = String(req.body?.replyMessage || '').trim();
    if (!Number.isInteger(inquiryId) || !replyMessage) {
      return res.status(400).json({ error: 'Escribe una respuesta válida.' });
    }

    const check = await query(
      `SELECT pi.id, p.landlord_id
       FROM property_inquiries pi
       JOIN properties p ON p.id = pi.property_id
       WHERE pi.id = $1`,
      [inquiryId]
    );
    if (!check.rows[0]) {
      return res.status(404).json({ error: 'Consulta no encontrada.' });
    }
    if (Number(check.rows[0].landlord_id) !== req.authUser.id && req.authUser.role !== 'admin') {
      return res.status(403).json({ error: 'Solo el anfitrión de la propiedad puede responder.' });
    }

    await query(
      `UPDATE property_inquiries
       SET reply_message = $1, status = 'replied', replied_at = NOW()
       WHERE id = $2`,
      [replyMessage, inquiryId]
    );
    const inquiries = await getInquiriesForUser(req.authUser);
    res.json({ inquiries });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

if (!process.env.VERCEL && process.env.DISABLE_LISTEN !== '1') {
  initDatabase()
    .then(async () => {
      const info = await getDbInfo();
      app.listen(PORT, () => {
        console.log(`API BuscandoHogar escuchando en http://localhost:${PORT} (${info.engine})`);
      });
    })
    .catch((err) => {
      console.error('Error al iniciar API:', err);
      process.exit(1);
    });
}

export default app;
