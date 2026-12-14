import { useApp } from '../../context/AppContext.jsx';

export default function LandlordPanel() {
  const {
    user,
    isLandlord,
    myProperties,
    inquiries,
    landlordBookings,
    openModal,
    openProfileTab,
  } = useApp();

  if (!isLandlord || !user) return null;

  const publishedCount = myProperties.filter((p) => p.status === 'published').length;
  const openInquiries = inquiries.filter((i) => i.status === 'open').length;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 w-full">
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-5 sm:p-6 shadow-xl border border-indigo-800/40 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full">
            <span>🏠 Modo Arrendador / Anfitrión</span>
            {user.landlordProfile?.landlordType && (
              <span className="capitalize">· {user.landlordProfile.landlordType}</span>
            )}
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight">
            Panel de {user.landlordProfile?.displayName || user.fullName}
          </h2>
          <p className="text-xs text-slate-300">
            Administra tus alojamientos publicados, responde consultas de estudiantes y revisa apartados en custodia.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 sm:gap-3 text-center shrink-0">
          <button
            type="button"
            onClick={() => openProfileTab('publicaciones')}
            className="bg-white/10 hover:bg-white/15 border border-white/10 rounded-2xl px-3 py-2.5 transition-colors"
          >
            <span className="block text-xl font-black text-white">{publishedCount}</span>
            <span className="block text-[10px] font-bold text-slate-300">Activos</span>
          </button>
          <button
            type="button"
            onClick={() => openProfileTab('interesados')}
            className="bg-white/10 hover:bg-white/15 border border-white/10 rounded-2xl px-3 py-2.5 transition-colors"
          >
            <span className="block text-xl font-black text-amber-300">{openInquiries}</span>
            <span className="block text-[10px] font-bold text-slate-300">Por responder</span>
          </button>
          <button
            type="button"
            onClick={() => openProfileTab('reservas')}
            className="bg-white/10 hover:bg-white/15 border border-white/10 rounded-2xl px-3 py-2.5 transition-colors"
          >
            <span className="block text-xl font-black text-emerald-300">
              {landlordBookings.length}
            </span>
            <span className="block text-[10px] font-bold text-slate-300">Apartados</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openModal('publish')}
            className="bg-teal-500 hover:bg-teal-400 text-slate-950 font-extrabold px-4 py-2.5 rounded-2xl text-xs shadow-md"
          >
            + Publicar espacio
          </button>
          <button
            type="button"
            onClick={() => openProfileTab('publicaciones')}
            className="bg-white/10 hover:bg-white/20 text-white font-bold px-4 py-2.5 rounded-2xl text-xs border border-white/15"
          >
            Mis espacios ({myProperties.length})
          </button>
        </div>
      </div>
    </section>
  );
}
