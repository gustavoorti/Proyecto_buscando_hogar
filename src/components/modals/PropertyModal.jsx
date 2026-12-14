import { useState } from 'react';
import { formatMoney, propertyImage, tagClass } from '../../lib/format.js';
import { useApp } from '../../context/AppContext.jsx';

export default function PropertyModal() {
  const {
    activeModal,
    selectedPropertyId,
    properties,
    user,
    closeModal,
    toggleFavorite,
    addToBookings,
    openEditPropertyModal,
    deleteProperty,
    sendInquiry,
    showToast,
  } = useApp();
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (activeModal !== 'property') return null;
  const p = properties.find((item) => item.id === selectedPropertyId);
  if (!p) return null;
  const isOwner = Boolean(user && Number(p.landlordId) === Number(user.id));

  const handleDelete = async () => {
    try {
      await deleteProperty(p.id);
      setConfirmDelete(false);
      closeModal();
    } catch (err) {
      showToast(err.message || 'No se pudo eliminar la publicación', 'info');
    }
  };

  const handleInquiry = async (e) => {
    e.preventDefault();
    if (!message.trim()) return;
    setSending(true);
    try {
      await sendInquiry(p.id, message.trim());
      setMessage('');
    } catch (err) {
      showToast(err.message || 'No se pudo enviar el mensaje', 'info');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="modal-wrapper fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="absolute inset-0 bg-slate-900/70 backdrop-blur-sm" onClick={closeModal} />
      <div className="relative bg-white w-full max-w-3xl max-h-[90vh] rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-100">
        <button
          type="button"
          onClick={closeModal}
          className="absolute top-3 right-3 z-20 bg-slate-900/60 hover:bg-slate-900 text-white p-2 rounded-full"
        >
          ✕
        </button>

        <div className="overflow-y-auto custom-scrollbar">
          <div className="relative h-64 sm:h-80 bg-slate-100">
            <img src={propertyImage(p)} alt={p.title} className="w-full h-full object-cover" />
            <span
              className={`absolute top-4 left-4 ${tagClass(
                p.tag
              )} text-white text-[10px] font-black uppercase px-2.5 py-1 rounded-full`}
            >
              {p.tag}
            </span>
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-bold text-brand-600 uppercase tracking-wider">
                    {p.category}
                  </span>
                  <span className="text-[10px] font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md">
                    {p.gender}
                  </span>
                </div>
                <h2 className="text-2xl font-black text-slate-900 leading-tight">{p.title}</h2>
                <p className="text-xs font-medium text-slate-500 mt-1">
                  {p.distance} ({p.campus})
                </p>
              </div>
              <div className="text-left sm:text-right bg-slate-50 p-3 rounded-2xl border border-slate-200/80">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">
                  Renta Mensual
                </span>
                <span className="text-2xl font-black text-brand-700">
                  {formatMoney(p.price)} / mes
                </span>
                <span className="text-[11px] text-slate-500 block">
                  Cuota de apartado seguro hoy: {formatMoney(p.deposit)} MXN
                </span>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-3">
                Amenidades e Inclusiones
              </h4>
              <div className="flex flex-wrap gap-2">
                {p.amenities.map((a) => (
                  <span
                    key={a}
                    className="bg-brand-50 text-brand-800 text-xs font-semibold px-3 py-1 rounded-lg border border-teal-200"
                  >
                    {a}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                Descripción del Espacio
              </h4>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{p.description}</p>
            </div>

            <div className="bg-teal-50/90 border border-teal-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center font-bold text-lg shrink-0">
                    ✓
                  </div>
                  <div className="text-xs">
                    <h5 className="font-extrabold text-teal-950 text-sm">
                      {p.landlordDisplayName || p.landlordName || 'Arrendador Verificado'}
                    </h5>
                    <p className="text-teal-800 font-semibold">
                      {p.landlordType === 'residencia'
                        ? 'Residencia Estudiantil'
                        : p.landlordType === 'inmobiliaria'
                          ? 'Inmobiliaria Verificada'
                          : 'Propietario Particular'}
                      {p.landlordYearsHosting ? ` · ${p.landlordYearsHosting} año(s) rentando` : ''}
                      {p.landlordZone ? ` · ${p.landlordZone}` : ''}
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-black uppercase bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-full shrink-0">
                  {p.landlordVerificationStatus === 'verified' || p.landlordVerified
                    ? 'Identidad Validada'
                    : 'En Revisión'}
                </span>
              </div>

              {p.landlordBio && (
                <p className="text-xs text-teal-900/90 bg-white/70 rounded-xl px-3 py-2 border border-teal-100">
                  {p.landlordBio}
                </p>
              )}

              <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                {(p.landlordIneVerified || p.landlordVerified) && (
                  <span className="bg-white text-teal-800 border border-teal-200 px-2.5 py-1 rounded-lg">
                    🪪 {p.landlordIdDocType || 'INE'} Verificada
                  </span>
                )}
                {(p.landlordHasCurp || p.landlordHasRfc) && (
                  <span className="bg-white text-teal-800 border border-teal-200 px-2.5 py-1 rounded-lg">
                    📄 {p.landlordHasCurp && p.landlordHasRfc ? 'CURP y RFC' : p.landlordHasCurp ? 'CURP' : 'RFC'} Registrado
                  </span>
                )}
                <span className="bg-white text-teal-800 border border-teal-200 px-2.5 py-1 rounded-lg">
                  🏠 Respaldo:{' '}
                  {p.landlordOwnershipProofType === 'predial'
                    ? 'Predial vigente'
                    : p.landlordOwnershipProofType === 'autorizacion_subarriendo'
                      ? 'Subarriendo autorizado'
                      : p.landlordOwnershipProofType === 'acta_constitutiva'
                        ? 'Acta constitutiva'
                        : 'Escrituras revisadas'}
                </span>
                {p.landlordLegalTermsAccepted && (
                  <span className="bg-white text-teal-800 border border-teal-200 px-2.5 py-1 rounded-lg">
                    ⚖️ Declaración legal firmada
                  </span>
                )}
              </div>
            </div>

            {!isOwner && (
              <form onSubmit={handleInquiry} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                <label className="block text-xs font-extrabold text-slate-700">
                  ¿Tienes dudas antes de apartar? Escríbele al arrendador
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Ej: ¿Aceptan contrato semestral o visitas este fin de semana?"
                    className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl outline-none focus:border-brand-500"
                  />
                  <button
                    type="submit"
                    disabled={sending || !message.trim()}
                    className="bg-slate-800 hover:bg-slate-900 disabled:bg-slate-300 text-white font-bold px-4 py-2 rounded-xl text-xs"
                  >
                    {sending ? 'Enviando...' : 'Enviar consulta'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          {isOwner ? (
            <>
              <button
                type="button"
                onClick={() => {
                  closeModal();
                  openEditPropertyModal(p);
                }}
                className="flex-1 bg-slate-900 hover:bg-slate-800 text-white font-extrabold py-3 px-4 rounded-2xl text-xs sm:text-sm"
              >
                ✎ Editar publicación
              </button>
              {confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="bg-rose-600 hover:bg-rose-700 text-white font-extrabold py-3 px-4 rounded-2xl text-xs"
                  >
                    Confirmar eliminación
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="bg-slate-200 text-slate-700 font-bold py-3 px-3 rounded-2xl text-xs"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-extrabold py-3 px-4 rounded-2xl text-xs sm:text-sm"
                >
                  🗑 Eliminar
                </button>
              )}
            </>
          ) : user?.role === 'landlord' ? (
            <div className="w-full text-center text-xs font-semibold text-slate-500 py-1">
              Estás navegando en modo <strong className="text-indigo-700">Arrendador</strong>. Esta publicación pertenece a otro anfitrión.
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => toggleFavorite(p.id)}
                className="p-3 border border-slate-300 rounded-2xl hover:bg-slate-100"
              >
                ♥
              </button>
              <button
                type="button"
                onClick={() => {
                  closeModal();
                  addToBookings(p.id);
                }}
                className="flex-1 bg-brand-600 hover:bg-brand-700 text-white font-extrabold py-3.5 px-6 rounded-2xl text-sm shadow-md"
              >
                Apartar Espacio Ahora
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
