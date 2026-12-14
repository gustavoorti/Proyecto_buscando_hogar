import { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';

export default function AuthModal() {
  const {
    activeModal,
    authMode,
    setAuthMode,
    authDefaultRole,
    authReason,
    closeModal,
    campuses,
    loginWithPassword,
    verifyTwoFactorLogin,
    resendTwoFactorCode,
    registerAccount,
    showToast,
  } = useApp();

  // Paso 1: Login / Registro
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('student');
  const [campusCode, setCampusCode] = useState('UNAM CU');
  const [faculty, setFaculty] = useState('');
  const [preferredType, setPreferredType] = useState('all');
  const [maxBudget, setMaxBudget] = useState('');

  // Campos legales y de confianza para Arrendador
  const [displayName, setDisplayName] = useState('');
  const [landlordType, setLandlordType] = useState('particular');
  const [zone, setZone] = useState('');
  const [phone, setPhone] = useState('');
  const [curp, setCurp] = useState('');
  const [rfc, setRfc] = useState('');
  const [idDocType, setIdDocType] = useState('INE');
  const [idDocNumber, setIdDocNumber] = useState('');
  const [ownershipProofType, setOwnershipProofType] = useState('escrituras');
  const [ownershipDocRef, setOwnershipDocRef] = useState('');
  const [addressReference, setAddressReference] = useState('');
  const [yearsHosting, setYearsHosting] = useState('2');
  const [bio, setBio] = useState('');
  const [legalTermsAccepted, setLegalTermsAccepted] = useState(false);

  const [enableTwoFactor, setEnableTwoFactor] = useState(true);

  // Paso 2: Verificación en dos pasos (2FA)
  const [challenge, setChallenge] = useState(null);
  const [otpCode, setOtpCode] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (activeModal === 'auth') {
      setRole(authDefaultRole || 'student');
    } else {
      setChallenge(null);
      setOtpCode('');
      setError('');
      setSecondsLeft(0);
    }
  }, [activeModal, authDefaultRole]);

  useEffect(() => {
    if (!challenge || secondsLeft <= 0) return undefined;
    const timer = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [challenge, secondsLeft]);

  if (activeModal !== 'auth') return null;

  const fillDemo = (demoEmail) => {
    setAuthMode('login');
    setChallenge(null);
    setError('');
    setEmail(demoEmail);
    setPassword('Password123!');
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await loginWithPassword(email, password);
      if (res?.requiresTwoFactor) {
        setChallenge(res);
        setOtpCode('');
        setSecondsLeft(res.expiresInSeconds || 300);
      }
    } catch (err) {
      setError(err.message || 'No se pudo iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify2fa = async (e) => {
    e.preventDefault();
    if (!challenge) return;
    setError('');
    setLoading(true);
    try {
      await verifyTwoFactorLogin(challenge.challengeToken, otpCode);
    } catch (err) {
      setError(err.message || 'Código inválido.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!challenge) return;
    setError('');
    setResending(true);
    try {
      const res = await resendTwoFactorCode(challenge.challengeToken);
      setChallenge((prev) => ({
        ...prev,
        devOtpPreview: res.devOtpPreview || prev.devOtpPreview,
      }));
      setSecondsLeft(res.expiresInSeconds || 300);
      showToast('Se generó un nuevo código de 6 dígitos.', 'success');
    } catch (err) {
      setError(err.message || 'No se pudo reenviar el código.');
    } finally {
      setResending(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await registerAccount({
        fullName,
        email,
        password,
        role,
        campusCode,
        phone: phone || undefined,
        enableTwoFactor,
        ...(role === 'student'
          ? {
              faculty,
              preferredType,
              maxBudget: maxBudget ? Number(maxBudget) : undefined,
            }
          : {
              displayName: displayName || fullName,
              landlordType,
              zone: zone || addressReference,
              bio,
              curp,
              rfc,
              idDocType,
              idDocNumber,
              ownershipProofType,
              ownershipDocRef,
              addressReference,
              yearsHosting: Number(yearsHosting || 1),
              legalTermsAccepted,
            }),
      });
    } catch (err) {
      setError(err.message || 'No se pudo completar el registro.');
    } finally {
      setLoading(false);
    }
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="modal-wrapper fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="absolute inset-0 bg-slate-900/70 backdrop-blur-sm" onClick={closeModal} />
      <div className="relative bg-white w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl shadow-2xl p-6 space-y-5 custom-scrollbar">
        <button
          type="button"
          onClick={closeModal}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1"
          aria-label="Cerrar"
        >
          ✕
        </button>

        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-brand-700 to-teal-500 text-white flex items-center justify-center shadow-md font-black text-lg">
            {challenge ? '2FA' : '🔒'}
          </div>
          <div>
            <h3 className="font-extrabold text-slate-900 text-lg leading-tight">
              {challenge
                ? 'Verificación en dos pasos'
                : authMode === 'register'
                  ? 'Elige tu modelo de cuenta'
                  : 'Iniciar sesión en BuscandoHogar'}
            </h3>
            <p className="text-[11px] text-slate-500">
              {challenge
                ? challenge.method === 'totp'
                  ? 'Ingresa el código de tu app autenticadora'
                  : `Código temporal enviado a ${challenge.maskedEmail}`
                : 'Dos experiencias: Buscador de alojamiento o Arrendador verificado'}
            </p>
          </div>
        </div>

        {authReason && !challenge && (
          <div className="bg-teal-50 border border-teal-200 text-teal-900 text-xs font-semibold px-3.5 py-2.5 rounded-2xl">
            {authReason}
          </div>
        )}

        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold px-3.5 py-2.5 rounded-2xl">
            {error}
          </div>
        )}

        {challenge ? (
          <form onSubmit={handleVerify2fa} className="space-y-4">
            {challenge.devOtpPreview && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs space-y-1.5">
                <p className="font-extrabold text-amber-900">
                  Vista previa local (sin SMTP configurado)
                </p>
                <p className="text-amber-800">
                  Tu código de verificación de un solo uso es:
                </p>
                <div className="flex items-center justify-between bg-white border border-amber-200 rounded-xl px-3 py-2">
                  <span className="font-mono font-black text-lg tracking-[0.25em] text-slate-900">
                    {challenge.devOtpPreview}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOtpCode(challenge.devOtpPreview)}
                    className="text-[11px] font-bold text-brand-700 bg-brand-50 px-2.5 py-1 rounded-lg hover:bg-brand-100"
                  >
                    Autocompletar
                  </button>
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Código de verificación (6 dígitos)
                </label>
                {secondsLeft > 0 && (
                  <span className="text-[11px] font-mono font-bold text-slate-500">
                    Expira en {mm}:{ss}
                  </span>
                )}
              </div>
              <input
                required
                autoFocus
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full text-center font-mono text-2xl tracking-[0.4em] font-black py-3 px-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
            </div>

            <button
              type="submit"
              disabled={loading || otpCode.length !== 6}
              className="w-full bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 text-white font-extrabold py-3 rounded-2xl text-sm shadow-md transition-colors"
            >
              {loading ? 'Verificando...' : 'Confirmar e iniciar sesión'}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={() => {
                  setChallenge(null);
                  setOtpCode('');
                  setError('');
                }}
                className="font-bold text-slate-500 hover:text-slate-800"
              >
                ← Cambiar cuenta
              </button>
              {challenge.method === 'email_otp' && (
                <button
                  type="button"
                  disabled={resending}
                  onClick={handleResend}
                  className="font-bold text-brand-700 hover:underline disabled:opacity-50"
                >
                  {resending ? 'Reenviando...' : 'Reenviar código'}
                </button>
              )}
            </div>
          </form>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-2xl text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setError('');
                }}
                className={`py-2 rounded-xl transition-all ${
                  authMode === 'login'
                    ? 'bg-white text-brand-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Iniciar Sesión
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setError('');
                }}
                className={`py-2 rounded-xl transition-all ${
                  authMode === 'register'
                    ? 'bg-white text-brand-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Crear Cuenta
              </button>
            </div>

            {authMode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-3.5 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Correo electrónico</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu.correo@universidad.mx"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Contraseña</label>
                  <div className="relative">
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 pr-16 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-brand-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-500 hover:text-slate-800"
                    >
                      {showPassword ? 'Ocultar' : 'Ver'}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 text-white font-extrabold py-3 rounded-2xl text-sm shadow-md"
                >
                  {loading ? 'Validando...' : 'Continuar'}
                </button>

                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2">
                  <p className="text-[11px] font-extrabold text-slate-700">
                    Probar ambos modelos (contraseña: <span className="font-mono">Password123!</span>):
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => fillDemo('ga.ortizt233@prueba.com')}
                      className="bg-white border border-slate-200 hover:border-brand-400 rounded-xl p-2.5 text-left transition-colors"
                    >
                      <span className="inline-block text-[10px] font-black uppercase bg-teal-50 text-teal-700 px-1.5 py-0.5 rounded mb-1">
                        🎓 Busco lugar
                      </span>
                      <span className="block font-bold text-slate-800">Estudiante Demo</span>
                      <span className="block text-[10px] text-slate-500 truncate">
                        ga.ortizt233@prueba.com
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fillDemo('mariana.vega@unihabitat.mx')}
                      className="bg-white border border-slate-200 hover:border-indigo-400 rounded-xl p-2.5 text-left transition-colors"
                    >
                      <span className="inline-block text-[10px] font-black uppercase bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded mb-1">
                        🏠 Ofrezco lugar
                      </span>
                      <span className="block font-bold text-slate-800">Anfitrión Verificado</span>
                      <span className="block text-[10px] text-slate-500 truncate">
                        mariana.vega@unihabitat.mx
                      </span>
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    ¿Qué deseas hacer en BuscandoHogar?
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setRole('student')}
                      className={`p-3 rounded-2xl border-2 text-left transition-all ${
                        role === 'student'
                          ? 'border-brand-600 bg-brand-50/70'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <span className="block text-base mb-0.5">🎓</span>
                      <span className="block font-extrabold text-slate-900">Busco un lugar</span>
                      <span className="block text-[10px] text-slate-500 mt-0.5">
                        Explorar, guardar favoritos, consultar y apartar espacio.
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRole('landlord')}
                      className={`p-3 rounded-2xl border-2 text-left transition-all ${
                        role === 'landlord'
                          ? 'border-indigo-600 bg-indigo-50/70'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <span className="block text-base mb-0.5">🏠</span>
                      <span className="block font-extrabold text-slate-900">Ofrezco un lugar</span>
                      <span className="block text-[10px] text-slate-500 mt-0.5">
                        Registro con validación legal para dar confianza a tus inquilinos.
                      </span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {role === 'landlord'
                      ? 'Nombre legal completo (como aparece en tu INE/Pasaporte)'
                      : 'Nombre completo'}
                  </label>
                  <input
                    required
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={
                      role === 'landlord' ? 'Ej: Mariana Vega González' : 'Ej: Sofía Ramírez'
                    }
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-brand-500"
                  />
                </div>

                {role === 'student' ? (
                  <>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Campus cercano</label>
                        <select
                          value={campusCode}
                          onChange={(e) => setCampusCode(e.target.value)}
                          className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                        >
                          {campuses.map((c) => (
                            <option key={c.value} value={c.value}>
                              {c.value}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Presupuesto máx. ($ MXN)
                        </label>
                        <input
                          type="number"
                          min="1500"
                          value={maxBudget}
                          onChange={(e) => setMaxBudget(e.target.value)}
                          placeholder="Ej: 7000"
                          className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-brand-500"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Facultad / Carrera
                        </label>
                        <input
                          type="text"
                          value={faculty}
                          onChange={(e) => setFaculty(e.target.value)}
                          placeholder="Ej: Ingeniería"
                          className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-brand-500"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Tipo que buscas
                        </label>
                        <select
                          value={preferredType}
                          onChange={(e) => setPreferredType(e.target.value)}
                          className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                        >
                          <option value="all">Cualquiera</option>
                          <option value="habitacion">Habitación Privada</option>
                          <option value="departamento">Departamento Completo</option>
                          <option value="roomie">Compartir (Roomie)</option>
                        </select>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="bg-indigo-50/60 border border-indigo-200 rounded-2xl p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="font-extrabold text-indigo-950 text-xs">
                        🛡️ Acreditación Legal de Arrendador
                      </p>
                      <span className="text-[10px] font-bold text-indigo-700 bg-white px-2 py-0.5 rounded-full border border-indigo-200">
                        Confianza verificada
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Tipo de anfitrión</label>
                        <select
                          value={landlordType}
                          onChange={(e) => setLandlordType(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500"
                        >
                          <option value="particular">Propietario Particular</option>
                          <option value="residencia">Residencia Estudiantil</option>
                          <option value="inmobiliaria">Inmobiliaria</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Años rentando espacios
                        </label>
                        <input
                          required
                          type="number"
                          min="0"
                          max="60"
                          value={yearsHosting}
                          onChange={(e) => setYearsHosting(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          CURP (18 caracteres)
                        </label>
                        <input
                          type="text"
                          maxLength={18}
                          value={curp}
                          onChange={(e) => setCurp(e.target.value.toUpperCase())}
                          placeholder="Ej: VEGM850412MDFRRL09"
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono uppercase outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          RFC (obligatorio si no pones CURP)
                        </label>
                        <input
                          type="text"
                          maxLength={13}
                          value={rfc}
                          onChange={(e) => setRfc(e.target.value.toUpperCase())}
                          placeholder="Ej: VEGM850412AB1"
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono uppercase outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Identificación oficial
                        </label>
                        <select
                          value={idDocType}
                          onChange={(e) => setIdDocType(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500"
                        >
                          <option value="INE">INE / IFE</option>
                          <option value="Pasaporte">Pasaporte Vigente</option>
                          <option value="Cédula Profesional">Cédula Profesional</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Folio / Clave de elector
                        </label>
                        <input
                          required
                          type="text"
                          value={idDocNumber}
                          onChange={(e) => setIdDocNumber(e.target.value.toUpperCase())}
                          placeholder="Ej: ID-489201"
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono uppercase outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Respaldo del inmueble
                        </label>
                        <select
                          value={ownershipProofType}
                          onChange={(e) => setOwnershipProofType(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500"
                        >
                          <option value="escrituras">Escrituras Públicas</option>
                          <option value="predial">Boleta Predial Vigente</option>
                          <option value="autorizacion_subarriendo">
                            Autorización de Subarriendo
                          </option>
                          <option value="acta_constitutiva">Acta Constitutiva</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Folio / Referencia legal
                        </label>
                        <input
                          required
                          type="text"
                          value={ownershipDocRef}
                          onChange={(e) => setOwnershipDocRef(e.target.value)}
                          placeholder="Ej: ESC-2024-9102"
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Nombre comercial (opcional)
                        </label>
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Ej: Residencias Coyoacán"
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Colonia / Alcaldía del inmueble
                        </label>
                        <input
                          required
                          type="text"
                          value={addressReference}
                          onChange={(e) => {
                            setAddressReference(e.target.value);
                            setZone(e.target.value);
                          }}
                          placeholder="Ej: Copilco Universidad, Coyoacán"
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Presentación para tus futuros inquilinos
                      </label>
                      <textarea
                        rows="2"
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Cuéntales sobre tu experiencia rentando a estudiantes, contratos claros y recibos..."
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Correo electrónico</label>
                    <input
                      required
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nombre@correo.mx"
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-brand-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {role === 'landlord' ? 'Teléfono / WhatsApp (10 dígitos)' : 'Teléfono (opcional)'}
                    </label>
                    <input
                      required={role === 'landlord'}
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="55 1234 5678"
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-brand-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Contraseña (mín. 8 caracteres, letras y números)
                  </label>
                  <input
                    required
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Ej: MiClave2026"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-brand-500"
                  />
                </div>

                {role === 'landlord' && (
                  <label className="flex items-start gap-2.5 bg-indigo-50 border border-indigo-200 rounded-2xl p-3 cursor-pointer">
                    <input
                      required
                      type="checkbox"
                      checked={legalTermsAccepted}
                      onChange={(e) => setLegalTermsAccepted(e.target.checked)}
                      className="mt-0.5 accent-indigo-600"
                    />
                    <span className="text-[11px] text-indigo-950 leading-relaxed">
                      <strong>Declaración legal de veracidad:</strong> Declaro bajo protesta de decir
                      verdad que mis datos de identidad (CURP/RFC e identificación oficial) son reales,
                      que cuento con el derecho legal para arrendar el inmueble y acepto el sistema de
                      custodia de depósito UniHabitat.
                    </span>
                  </label>
                )}

                <label className="flex items-start gap-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableTwoFactor}
                    onChange={(e) => setEnableTwoFactor(e.target.checked)}
                    className="mt-0.5 accent-brand-600"
                  />
                  <span>
                    <span className="block font-extrabold text-emerald-900">
                      Activar verificación en dos pasos (2FA)
                    </span>
                    <span className="block text-[11px] text-emerald-700">
                      Protege tu cuenta solicitando un código temporal de 6 dígitos al iniciar sesión.
                    </span>
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className={`w-full text-white font-extrabold py-3 rounded-2xl text-sm shadow-md ${
                    role === 'landlord'
                      ? 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300'
                      : 'bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300'
                  }`}
                >
                  {loading
                    ? 'Validando y creando cuenta...'
                    : role === 'landlord'
                      ? 'Registrarme como Arrendador Verificado'
                      : 'Crear cuenta de Buscador'}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
