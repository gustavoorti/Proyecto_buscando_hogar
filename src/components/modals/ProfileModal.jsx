import { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { formatMoney } from '../../lib/format.js';

const BANKS = ['BBVA', 'Santander', 'Citibanamex', 'Banorte', 'HSBC', 'Nu México', 'Mercado Pago'];

function detectBrand(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Tarjeta';
}

function formatCardInput(value) {
  return String(value || '')
    .replace(/\D/g, '')
    .slice(0, 16)
    .replace(/(.{4})/g, '$1 ')
    .trim();
}

export default function ProfileModal() {
  const {
    activeModal,
    profileTab,
    setProfileTab,
    closeModal,
    showToast,
    bookings,
    bookingHistory,
    favorites,
    myProperties,
    inquiries,
    landlordBookings,
    paymentMethods,
    addPaymentMethod,
    setDefaultPaymentMethod,
    deletePaymentMethod,
    user,
    isLandlord,
    campuses,
    updateProfile,
    openEditPropertyModal,
    deleteProperty,
    replyInquiry,
    setupTotp,
    enableTwoFactor,
    disableTwoFactor,
    changePassword,
    logout,
    dbConnected,
  } = useApp();

  const tab = profileTab || 'resumen';
  const setTab = setProfileTab;
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [faculty, setFaculty] = useState('');
  const [campusCode, setCampusCode] = useState('');
  const [preferredType, setPreferredType] = useState('all');
  const [maxBudget, setMaxBudget] = useState('');
  const [bio, setBio] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [landlordType, setLandlordType] = useState('particular');
  const [zone, setZone] = useState('');
  const [saving, setSaving] = useState(false);

  const [deletingPropId, setDeletingPropId] = useState(null);
  const [replyDrafts, setReplyDrafts] = useState({});
  const [replyingId, setReplyingId] = useState(null);

  // Seguridad 2FA & Contraseña
  const [totpSetup, setTotpSetup] = useState(null);
  const [totpCode, setTotpCode] = useState('');
  const [disablePwd, setDisablePwd] = useState('');
  const [showDisableConfirm, setShowDisableConfirm] = useState(false);
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '' });
  const [secError, setSecError] = useState('');
  const [secBusy, setSecBusy] = useState(false);

  const [addingType, setAddingType] = useState(null); // 'card' | 'SPEI' | null
  const [formError, setFormError] = useState('');
  const [newMethod, setNewMethod] = useState({
    holderName: '',
    cardNumber: '',
    expMonth: '',
    expYear: '',
    bankName: 'BBVA',
    clabeOrAccount: '',
    setDefault: true,
  });

  useEffect(() => {
    if (user) {
      setFullName(user.fullName || '');
      setPhone(user.phone || '');
      setFaculty(user.seekerProfile?.faculty || user.faculty || '');
      setCampusCode(user.seekerProfile?.campusCode || user.campusCode || '');
      setPreferredType(user.seekerProfile?.preferredType || 'all');
      setMaxBudget(user.seekerProfile?.maxBudget ? String(user.seekerProfile.maxBudget) : '');
      setBio(
        user.role === 'landlord'
          ? user.landlordProfile?.bio || ''
          : user.seekerProfile?.bio || ''
      );
      setDisplayName(user.landlordProfile?.displayName || user.fullName || '');
      setLandlordType(user.landlordProfile?.landlordType || 'particular');
      setZone(user.landlordProfile?.zone || '');
      setNewMethod((prev) => ({ ...prev, holderName: prev.holderName || user.fullName || '' }));
    }
  }, [user]);

  if (activeModal !== 'profile' || !user) return null;

  const handleStartTotpSetup = async () => {
    setSecError('');
    setSecBusy(true);
    try {
      const res = await setupTotp();
      setTotpSetup(res);
      setTotpCode('');
    } catch (err) {
      setSecError(err.message || 'No se pudo iniciar la configuración TOTP.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleConfirmTotp = async (e) => {
    e.preventDefault();
    if (!totpSetup) return;
    setSecError('');
    setSecBusy(true);
    try {
      await enableTwoFactor({
        method: 'totp',
        setupToken: totpSetup.setupToken,
        code: totpCode,
      });
      setTotpSetup(null);
      setTotpCode('');
    } catch (err) {
      setSecError(err.message || 'Código inválido.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleEnableEmailOtp = async () => {
    setSecError('');
    setSecBusy(true);
    try {
      await enableTwoFactor({ method: 'email_otp' });
      setTotpSetup(null);
    } catch (err) {
      setSecError(err.message || 'No se pudo activar 2FA.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleDisable2fa = async (e) => {
    e.preventDefault();
    setSecError('');
    setSecBusy(true);
    try {
      await disableTwoFactor(disablePwd);
      setDisablePwd('');
      setShowDisableConfirm(false);
    } catch (err) {
      setSecError(err.message || 'No se pudo desactivar 2FA.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSecError('');
    setSecBusy(true);
    try {
      await changePassword(pwdForm);
      setPwdForm({ currentPassword: '', newPassword: '' });
    } catch (err) {
      setSecError(err.message || 'No se pudo actualizar la contraseña.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({
        fullName,
        phone,
        bio,
        ...(isLandlord
          ? { displayName, landlordType, zone }
          : { faculty, campusCode, preferredType, maxBudget: maxBudget ? Number(maxBudget) : null }),
      });
      setEditing(false);
    } catch (err) {
      showToast(err.message || 'No se pudo actualizar el perfil', 'info');
    } finally {
      setSaving(false);
    }
  };

  const handleReplyInquiry = async (inquiryId) => {
    const text = String(replyDrafts[inquiryId] || '').trim();
    if (!text) return;
    setReplyingId(inquiryId);
    try {
      await replyInquiry(inquiryId, text);
      setReplyDrafts((prev) => ({ ...prev, [inquiryId]: '' }));
    } catch (err) {
      showToast(err.message || 'No se pudo enviar la respuesta', 'info');
    } finally {
      setReplyingId(null);
    }
  };

  const handleAddPaymentMethod = async (e) => {
    e.preventDefault();
    setFormError('');

    if (addingType === 'card') {
      const digits = newMethod.cardNumber.replace(/\D/g, '');
      const month = Number(newMethod.expMonth);
      let year = Number(newMethod.expYear);
      if (year > 0 && year < 100) year += 2000;
      if (digits.length < 15 || digits.length > 16) {
        setFormError('El número de tarjeta debe tener 15 o 16 dígitos.');
        return;
      }
      if (!Number.isInteger(month) || month < 1 || month > 12) {
        setFormError('Mes de expiración inválido (01 a 12).');
        return;
      }
      if (!Number.isInteger(year) || year < 2025) {
        setFormError('Año de expiración inválido o tarjeta vencida.');
        return;
      }
    }

    setSaving(true);
    try {
      await addPaymentMethod({
        methodType: addingType,
        holderName: newMethod.holderName,
        cardNumber: newMethod.cardNumber.replace(/\D/g, ''),
        expMonth: newMethod.expMonth,
        expYear: newMethod.expYear,
        bankName: newMethod.bankName,
        clabeOrAccount: newMethod.clabeOrAccount,
        setDefault: newMethod.setDefault,
      });
      setAddingType(null);
      setFormError('');
      setNewMethod((prev) => ({
        ...prev,
        cardNumber: '',
        expMonth: '',
        expYear: '',
        clabeOrAccount: '',
      }));
    } catch (err) {
      const msg = err.message || 'No se pudo guardar el método de pago';
      setFormError(msg);
      showToast(msg, 'info');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-wrapper fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="absolute inset-0 bg-slate-900/70 backdrop-blur-sm" onClick={closeModal} />
      <div className="relative bg-white w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl shadow-2xl p-6 space-y-5 custom-scrollbar">
        <button
          type="button"
          onClick={closeModal}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"
        >
          ✕
        </button>

        <div className="flex items-center gap-4 border-b border-slate-100 pb-4">
          <div
            className={`w-14 h-14 rounded-2xl text-white font-extrabold text-xl flex items-center justify-center shadow-md ${
              isLandlord ? 'bg-indigo-700' : 'bg-slate-800'
            }`}
          >
            {user?.initials || 'UH'}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-extrabold text-slate-900 text-lg truncate">
                {user?.fullName || 'Usuario'}
              </h3>
              <span
                className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 ${
                  isLandlord
                    ? 'bg-indigo-100 text-indigo-700'
                    : 'bg-teal-100 text-teal-800'
                }`}
              >
                {isLandlord ? '🏠 Arrendador' : '🎓 Buscador'}
              </span>
            </div>
            <p className={`text-xs font-bold ${isLandlord ? 'text-indigo-600' : 'text-emerald-600'}`}>
              {isLandlord
                ? `${user.landlordProfile?.landlordType || 'Particular'} · ${user.landlordProfile?.zone || 'Anfitrión verificado'}`
                : user?.faculty || user?.campusCode || 'Estudiante verificado'}
            </p>
            <p className="text-[11px] text-slate-400 truncate">{user?.email}</p>
          </div>
          {tab === 'resumen' && (
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="text-xs font-bold text-brand-700 bg-brand-50 px-3 py-1.5 rounded-xl border border-teal-200 hover:bg-brand-100"
            >
              {editing ? 'Cancelar' : 'Editar'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 bg-slate-100 p-1 rounded-2xl text-[11px] font-bold">
          {(isLandlord
            ? [
                ['resumen', 'Mi Perfil'],
                ['publicaciones', `Espacios (${myProperties.length})`],
                ['interesados', `Interesados (${inquiries.length})`],
                ['reservas', `Apartados (${landlordBookings.length})`],
                ['seguridad', 'Seguridad 2FA'],
              ]
            : [
                ['resumen', 'Mi Perfil'],
                ['consultas', `Consultas (${inquiries.length})`],
                ['pagos', `Pagos (${paymentMethods.length})`],
                ['historial', `Recibos (${bookingHistory.length})`],
                ['seguridad', 'Seguridad 2FA'],
              ]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSecError('');
                setTab(id);
              }}
              className={`py-2 px-1.5 rounded-xl transition-all truncate ${
                tab === id
                  ? 'bg-white text-brand-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'resumen' && (
          <div className="space-y-4">
            {editing && (
              <form
                onSubmit={handleSaveProfile}
                className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200 text-xs"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Nombre completo</label>
                    <input
                      required
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Teléfono</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                    />
                  </div>
                </div>

                {isLandlord ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Nombre público de anfitrión
                        </label>
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Tipo de anfitrión</label>
                        <select
                          value={landlordType}
                          onChange={(e) => setLandlordType(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                        >
                          <option value="particular">Propietario Particular</option>
                          <option value="residencia">Residencia Estudiantil</option>
                          <option value="inmobiliaria">Inmobiliaria</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Zona principal</label>
                      <input
                        type="text"
                        value={zone}
                        onChange={(e) => setZone(e.target.value)}
                        placeholder="Ej: Coyoacán / UNAM CU"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Facultad / Carrera</label>
                        <input
                          type="text"
                          value={faculty}
                          onChange={(e) => setFaculty(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Universidad / Campus</label>
                        <select
                          value={campusCode}
                          onChange={(e) => setCampusCode(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                        >
                          <option value="">Selecciona campus</option>
                          {campuses.map((c) => (
                            <option key={c.value} value={c.value}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Modalidad que buscas</label>
                        <select
                          value={preferredType}
                          onChange={(e) => setPreferredType(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                        >
                          <option value="all">Cualquiera</option>
                          <option value="habitacion">Habitación Privada</option>
                          <option value="departamento">Departamento Completo</option>
                          <option value="roomie">Busco Roomie</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Presupuesto máximo ($ MXN)
                        </label>
                        <input
                          type="number"
                          min="1500"
                          value={maxBudget}
                          onChange={(e) => setMaxBudget(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isLandlord ? 'Descripción como anfitrión' : 'Sobre ti / preferencias de estancia'}
                  </label>
                  <textarea
                    rows="2"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full bg-brand-600 hover:bg-brand-700 text-white font-bold py-2 rounded-xl"
                >
                  {saving ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </form>
            )}

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl flex items-center justify-between">
                <span className="font-bold text-slate-700">Modelo de cuenta</span>
                <span className={`font-extrabold ${isLandlord ? 'text-indigo-700' : 'text-teal-700'}`}>
                  {isLandlord ? 'Arrendador (Ofrece espacios)' : 'Buscador (Busca alojamiento)'}
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl flex items-center justify-between">
                <span className="font-bold text-slate-700">Estado de base de datos</span>
                <span className={`font-extrabold ${dbConnected ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {dbConnected ? 'PostgreSQL conectada' : 'Modo local'}
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl flex items-center justify-between">
                <span className="font-bold text-slate-700">Verificación en dos pasos</span>
                <button
                  type="button"
                  onClick={() => setTab('seguridad')}
                  className={`font-extrabold ${
                    user.twoFactorEnabled ? 'text-emerald-600' : 'text-amber-600'
                  } hover:underline`}
                >
                  {user.twoFactorEnabled
                    ? `Activa (${user.twoFactorMethod === 'totp' ? 'App TOTP' : 'Código OTP'})`
                    : 'Desactivada · Configurar'}
                </button>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl flex items-center justify-between">
                <span className="font-bold text-slate-700">Actividad</span>
                <span className="text-slate-600 font-semibold">
                  {isLandlord
                    ? `${myProperties.length} espacios · ${inquiries.length} consultas · ${landlordBookings.length} apartados`
                    : `${bookings.length} en carrito · ${favorites.length} favoritos · ${inquiries.length} consultas`}
                </span>
              </div>

              {isLandlord && user.landlordProfile && (
                <div className="p-4 bg-indigo-50/70 border border-indigo-200 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-indigo-950">
                      ⚖️ Expediente Legal de Arrendador
                    </span>
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      {user.landlordProfile.verificationStatus === 'verified'
                        ? 'Verificado'
                        : 'Pendiente'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-700">
                    <div>
                      <span className="text-slate-500 block">Identificación ({user.landlordProfile.idDocType})</span>
                      <span className="font-mono font-bold">
                        {user.landlordProfile.idDocMasked || 'Validada'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">CURP / RFC</span>
                      <span className="font-mono font-bold">
                        {user.landlordProfile.curpMasked || user.landlordProfile.rfcMasked || 'Registrado'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Respaldo de propiedad</span>
                      <span className="font-bold capitalize">
                        {String(user.landlordProfile.ownershipProofType || 'escrituras').replace(
                          '_',
                          ' '
                        )}{' '}
                        ({user.landlordProfile.ownershipDocRef || 'OK'})
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Experiencia y zona</span>
                      <span className="font-bold">
                        {user.landlordProfile.yearsHosting || 1} año(s) ·{' '}
                        {user.landlordProfile.addressReference || user.landlordProfile.zone || 'CDMX'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'consultas' && (
          <div className="space-y-2.5 text-xs">
            {inquiries.length === 0 ? (
              <p className="text-center py-6 text-slate-400 font-semibold">
                Aún no has enviado consultas a ningún arrendador.
              </p>
            ) : (
              inquiries.map((inq) => (
                <div key={inq.id} className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-slate-900 truncate">{inq.propertyTitle}</span>
                    <span
                      className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                        inq.status === 'replied'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {inq.status === 'replied' ? 'Respondida' : 'Pendiente'}
                    </span>
                  </div>
                  <p className="text-slate-700">
                    <strong className="text-slate-900">Tu mensaje:</strong> {inq.message}
                  </p>
                  {inq.replyMessage && (
                    <div className="bg-white border border-emerald-200 rounded-xl p-2.5 text-emerald-900">
                      <span className="font-extrabold block text-[10px] text-emerald-700">
                        Respuesta de {inq.landlordName}:
                      </span>
                      {inq.replyMessage}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'interesados' && (
          <div className="space-y-3 text-xs">
            {inquiries.length === 0 ? (
              <p className="text-center py-6 text-slate-400 font-semibold">
                No tienes consultas de estudiantes todavía.
              </p>
            ) : (
              inquiries.map((inq) => (
                <div key={inq.id} className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-extrabold text-slate-900 block">{inq.studentName}</span>
                      <span className="text-[10px] text-slate-500">
                        {inq.studentEmail} · {inq.propertyTitle}
                      </span>
                    </div>
                    <span
                      className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                        inq.status === 'replied'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {inq.status === 'replied' ? 'Respondida' : 'Nueva'}
                    </span>
                  </div>
                  <p className="bg-white border border-slate-200 rounded-xl p-2.5 text-slate-800">
                    {inq.message}
                  </p>
                  {inq.replyMessage ? (
                    <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-2.5 text-indigo-900">
                      <span className="font-extrabold block text-[10px] text-indigo-700">
                        Tu respuesta:
                      </span>
                      {inq.replyMessage}
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={replyDrafts[inq.id] || ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [inq.id]: e.target.value }))
                        }
                        placeholder="Escribe una respuesta al estudiante..."
                        className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        disabled={replyingId === inq.id || !(replyDrafts[inq.id] || '').trim()}
                        onClick={() => handleReplyInquiry(inq.id)}
                        className="bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-bold px-3.5 py-2 rounded-xl"
                      >
                        {replyingId === inq.id ? '...' : 'Responder'}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'reservas' && (
          <div className="space-y-2.5 text-xs">
            {landlordBookings.length === 0 ? (
              <p className="text-center py-6 text-slate-400 font-semibold">
                Aún no hay apartados pagados sobre tus publicaciones.
              </p>
            ) : (
              landlordBookings.map((rb) => (
                <div
                  key={`${rb.bookingId}-${rb.propertyId}`}
                  className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-extrabold text-slate-900">
                      {rb.reference || `Reserva #${rb.bookingId}`}
                    </span>
                    <span className="font-black text-emerald-700">
                      {formatMoney(rb.depositAmount)} MXN
                    </span>
                  </div>
                  <p className="font-bold text-slate-800">{rb.propertyTitle}</p>
                  <p className="text-[11px] text-slate-500">
                    Estudiante: {rb.studentName} ({rb.studentEmail}) · {rb.paymentMethod}
                  </p>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'publicaciones' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <p className="font-bold text-slate-700">Tus alojamientos publicados</p>
              <button
                type="button"
                onClick={() => {
                  closeModal();
                  openEditPropertyModal(null);
                }}
                className="text-[11px] font-bold bg-brand-50 text-brand-700 border border-teal-200 px-2.5 py-1 rounded-xl hover:bg-brand-100"
              >
                + Nuevo espacio
              </button>
            </div>
            {myProperties.length === 0 ? (
              <p className="text-center py-6 text-slate-400 font-semibold">
                Aún no has publicado ningún alojamiento con esta cuenta.
              </p>
            ) : (
              <div className="space-y-2.5">
                {myProperties.map((prop) => (
                  <div
                    key={prop.id}
                    className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span
                          className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                            prop.status === 'published'
                              ? 'bg-emerald-100 text-emerald-700'
                              : prop.status === 'rented'
                                ? 'bg-indigo-100 text-indigo-700'
                                : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {prop.status === 'published'
                            ? 'Publicada'
                            : prop.status === 'rented'
                              ? 'Rentada'
                              : 'Pausada'}
                        </span>
                        <span className="text-[10px] text-slate-500 truncate">{prop.campus}</span>
                      </div>
                      <p className="font-extrabold text-slate-900 truncate">{prop.title}</p>
                      <p className="text-[11px] text-brand-700 font-bold">
                        {formatMoney(prop.price)} / mes
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditPropertyModal(prop)}
                        className="text-[11px] font-bold bg-white border border-slate-200 hover:border-brand-400 text-slate-700 px-2.5 py-1.5 rounded-xl"
                      >
                        Editar
                      </button>
                      {deletingPropId === prop.id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteProperty(prop.id);
                            setDeletingPropId(null);
                          }}
                          className="text-[11px] font-bold bg-rose-600 text-white px-2.5 py-1.5 rounded-xl"
                        >
                          Confirmar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeletingPropId(prop.id)}
                          className="text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 px-2.5 py-1.5 rounded-xl hover:bg-rose-100"
                        >
                          Eliminar
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'seguridad' && (
          <div className="space-y-4 text-xs">
            {secError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 font-bold px-3.5 py-2.5 rounded-2xl">
                {secError}
              </div>
            )}

            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="font-extrabold text-slate-900">Verificación en dos pasos (2FA)</h4>
                  <p className="text-[11px] text-slate-500">
                    {user.twoFactorEnabled
                      ? `Protección activa mediante ${
                          user.twoFactorMethod === 'totp'
                            ? 'App Autenticadora (TOTP)'
                            : 'Código temporal de 6 dígitos'
                        }.`
                      : 'Añade una segunda capa de seguridad al iniciar sesión.'}
                  </p>
                </div>
                <span
                  className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-full ${
                    user.twoFactorEnabled
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {user.twoFactorEnabled ? 'Activa' : 'Inactiva'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={secBusy}
                  onClick={handleEnableEmailOtp}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    user.twoFactorEnabled && user.twoFactorMethod === 'email_otp'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-white border-slate-200 hover:border-brand-400'
                  }`}
                >
                  <span className="block font-extrabold">Código OTP (6 dígitos)</span>
                  <span className="block text-[10px] text-slate-500 mt-0.5">
                    Recibe un código temporal en cada inicio de sesión.
                  </span>
                </button>
                <button
                  type="button"
                  disabled={secBusy}
                  onClick={handleStartTotpSetup}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    user.twoFactorEnabled && user.twoFactorMethod === 'totp'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-white border-slate-200 hover:border-brand-400'
                  }`}
                >
                  <span className="block font-extrabold">App Autenticadora (TOTP)</span>
                  <span className="block text-[10px] text-slate-500 mt-0.5">
                    Compatible con Google Authenticator y Authy.
                  </span>
                </button>
              </div>

              {totpSetup && (
                <form
                  onSubmit={handleConfirmTotp}
                  className="bg-white border border-teal-200 rounded-2xl p-3.5 space-y-3"
                >
                  <p className="font-extrabold text-slate-900">
                    Configurar App Autenticadora (Google Authenticator / Authy)
                  </p>
                  <p className="text-[11px] text-slate-600">
                    1. Abre tu app autenticadora y elige <strong>Ingresar clave de configuración</strong>.
                  </p>
                  <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                    <code className="font-mono font-bold text-slate-900 break-all text-[11px]">
                      {totpSetup.secret}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(totpSetup.secret);
                        showToast('Clave secreta copiada', 'success');
                      }}
                      className="text-[10px] font-bold text-brand-700 bg-brand-50 px-2 py-1 rounded-lg shrink-0"
                    >
                      Copiar
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    2. Ingresa el código de 6 dígitos que genera tu app para confirmar:
                  </p>
                  <div className="flex gap-2">
                    <input
                      required
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-center font-bold tracking-widest outline-none focus:border-brand-500"
                    />
                    <button
                      type="submit"
                      disabled={secBusy || totpCode.length !== 6}
                      className="bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 text-white font-bold px-4 py-2 rounded-xl"
                    >
                      Verificar
                    </button>
                  </div>
                </form>
              )}

              {user.twoFactorEnabled && (
                <div>
                  {!showDisableConfirm ? (
                    <button
                      type="button"
                      onClick={() => setShowDisableConfirm(true)}
                      className="text-[11px] font-bold text-rose-600 hover:underline"
                    >
                      Desactivar verificación en dos pasos
                    </button>
                  ) : (
                    <form onSubmit={handleDisable2fa} className="flex gap-2 pt-1">
                      <input
                        required
                        type="password"
                        value={disablePwd}
                        onChange={(e) => setDisablePwd(e.target.value)}
                        placeholder="Confirma tu contraseña actual"
                        className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-rose-400"
                      />
                      <button
                        type="submit"
                        disabled={secBusy}
                        className="bg-rose-600 text-white font-bold px-3 py-2 rounded-xl"
                      >
                        Desactivar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowDisableConfirm(false);
                          setDisablePwd('');
                        }}
                        className="bg-slate-200 text-slate-700 font-bold px-3 py-2 rounded-xl"
                      >
                        Cancelar
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>

            <form
              onSubmit={handleChangePassword}
              className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-2.5"
            >
              <h4 className="font-extrabold text-slate-900">Cambiar contraseña</h4>
              <input
                required
                type="password"
                value={pwdForm.currentPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
                placeholder="Contraseña actual"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
              />
              <input
                required
                type="password"
                minLength={8}
                value={pwdForm.newPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                placeholder="Nueva contraseña (mín. 8 caracteres, letras y números)"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
              />
              <button
                type="submit"
                disabled={secBusy}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 rounded-xl"
              >
                Actualizar contraseña
              </button>
            </form>
          </div>
        )}

        {tab === 'pagos' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFormError('');
                  setAddingType(addingType === 'card' ? null : 'card');
                }}
                className="flex-1 bg-brand-50 hover:bg-brand-100 text-brand-700 border border-teal-200 font-bold py-2 rounded-xl"
              >
                + Agregar Tarjeta
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormError('');
                  setAddingType(addingType === 'SPEI' ? null : 'SPEI');
                }}
                className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold py-2 rounded-xl"
              >
                + Agregar Cuenta SPEI
              </button>
            </div>

            {addingType && (
              <form
                onSubmit={handleAddPaymentMethod}
                className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3"
              >
                <p className="font-extrabold text-slate-800">
                  {addingType === 'card' ? 'Nueva Tarjeta Débito / Crédito' : 'Nueva Cuenta Bancaria SPEI'}
                </p>
                {formError && (
                  <div className="bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold px-3 py-2 rounded-xl">
                    {formError}
                  </div>
                )}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nombre del titular</label>
                  <input
                    required
                    type="text"
                    value={newMethod.holderName}
                    onChange={(e) => setNewMethod({ ...newMethod, holderName: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                  />
                </div>
                {addingType === 'card' ? (
                  <>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-slate-700">Número de tarjeta</label>
                        <span className="text-[10px] font-extrabold text-brand-700 bg-brand-50 px-2 py-0.5 rounded">
                          {detectBrand(newMethod.cardNumber)}
                        </span>
                      </div>
                      <input
                        required
                        type="text"
                        inputMode="numeric"
                        maxLength={19}
                        value={newMethod.cardNumber}
                        onChange={(e) =>
                          setNewMethod({
                            ...newMethod,
                            cardNumber: formatCardInput(e.target.value),
                          })
                        }
                        placeholder="4555 1234 5678 9012"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono outline-none focus:border-brand-500"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Mes (MM)</label>
                        <input
                          required
                          type="text"
                          inputMode="numeric"
                          maxLength={2}
                          value={newMethod.expMonth}
                          onChange={(e) =>
                            setNewMethod({
                              ...newMethod,
                              expMonth: e.target.value.replace(/\D/g, '').slice(0, 2),
                            })
                          }
                          placeholder="11"
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Año (AAAA)</label>
                        <input
                          required
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={newMethod.expYear}
                          onChange={(e) =>
                            setNewMethod({
                              ...newMethod,
                              expYear: e.target.value.replace(/\D/g, '').slice(0, 4),
                            })
                          }
                          placeholder="2028"
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Banco</label>
                      <select
                        value={newMethod.bankName}
                        onChange={(e) => setNewMethod({ ...newMethod, bankName: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl"
                      >
                        {BANKS.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        CLABE / Últimos 4 dígitos
                      </label>
                      <input
                        required
                        type="text"
                        inputMode="numeric"
                        maxLength={18}
                        value={newMethod.clabeOrAccount}
                        onChange={(e) =>
                          setNewMethod({
                            ...newMethod,
                            clabeOrAccount: e.target.value.replace(/\D/g, '').slice(0, 18),
                          })
                        }
                        placeholder="012180001234568910"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono"
                      />
                    </div>
                  </div>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAddingType(null)}
                    className="flex-1 bg-slate-200 text-slate-700 font-bold py-2 rounded-xl"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 bg-brand-600 text-white font-extrabold py-2 rounded-xl"
                  >
                    {saving ? 'Guardando...' : 'Guardar'}
                  </button>
                </div>
              </form>
            )}

            {paymentMethods.length === 0 ? (
              <p className="text-center py-6 text-slate-400 font-semibold">
                No tienes métodos de pago guardados aún.
              </p>
            ) : (
              <div className="space-y-2">
                {paymentMethods.map((pm) => (
                  <div
                    key={pm.id}
                    className="p-3 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                          {pm.methodType === 'card' ? 'Tarjeta' : 'SPEI'}
                        </span>
                        <span className="font-extrabold text-slate-800">
                          {pm.brand} •••• {pm.last4}
                        </span>
                        {pm.isDefault && (
                          <span className="text-[9px] font-bold bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full">
                            Principal
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">
                        {pm.holderName}
                        {pm.expMonth ? ` · Exp ${String(pm.expMonth).padStart(2, '0')}/${pm.expYear}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {!pm.isDefault && (
                        <button
                          type="button"
                          onClick={() => setDefaultPaymentMethod(pm.id)}
                          className="text-[10px] font-bold text-brand-700 bg-white border border-teal-200 px-2.5 py-1 rounded-lg hover:bg-brand-50"
                        >
                          Hacer principal
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deletePaymentMethod(pm.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-500"
                        title="Eliminar"
                      >
                        🗑
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'historial' && (
          <div className="space-y-2.5 text-xs">
            {bookingHistory.length === 0 ? (
              <p className="text-center py-6 text-slate-400 font-semibold">
                Aún no tienes apartados pagados. Agrega un espacio y elige Tarjeta o SPEI.
              </p>
            ) : (
              bookingHistory.map((h) => (
                <div
                  key={h.id}
                  className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-extrabold text-slate-900">{h.speiReference}</span>
                    <span className="font-black text-emerald-700">
                      {formatMoney(h.subtotalDeposit)} MXN
                    </span>
                  </div>
                  <p className="text-[11px] font-semibold text-slate-700">
                    {h.propertyTitles?.length ? h.propertyTitles.join(', ') : `${h.itemsCount} espacio(s)`}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                    <span>
                      {h.paymentMethod === 'card'
                        ? `Tarjeta ${h.providerBrand || ''} ${h.last4 ? `•••• ${h.last4}` : ''}`
                        : `SPEI (${h.bankName || h.providerBrand || 'STP'})`}
                      {h.installments > 1 ? ` · ${h.installments} MSI` : ''}
                    </span>
                    <span className="font-mono">{h.trackingKey || 'Custodia activa'}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        <button
          type="button"
          onClick={logout}
          className="w-full bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 font-bold py-2.5 rounded-xl text-xs transition-colors"
        >
          Cerrar Sesión
        </button>
      </div>
    </div>
  );
}
