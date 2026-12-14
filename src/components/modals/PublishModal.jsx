import { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { PROPERTY_TYPES } from '../../data/categories.js';

export default function PublishModal() {
  const {
    activeModal,
    editingProperty,
    closeModal,
    publishProperty,
    updateProperty,
    campuses,
    showToast,
  } = useApp();
  const [title, setTitle] = useState('');
  const [type, setType] = useState('habitacion');
  const [price, setPrice] = useState('');
  const [campus, setCampus] = useState('');
  const [distance, setDistance] = useState('');
  const [gender, setGender] = useState('Mixto');
  const [status, setStatus] = useState('published');
  const [amenitiesText, setAmenitiesText] = useState('WiFi Alta Velocidad, Servicios Incluidos');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isEditing = Boolean(editingProperty);

  useEffect(() => {
    if (activeModal !== 'publish') return;
    if (editingProperty) {
      setTitle(editingProperty.title || '');
      setType(editingProperty.type || 'habitacion');
      setPrice(String(editingProperty.price || ''));
      setCampus(editingProperty.campus || '');
      setDistance(editingProperty.distance || '');
      setGender(editingProperty.gender || 'Mixto');
      setStatus(editingProperty.status || 'published');
      setAmenitiesText(
        Array.isArray(editingProperty.amenities) && editingProperty.amenities.length
          ? editingProperty.amenities.join(', ')
          : 'WiFi Alta Velocidad, Servicios Incluidos'
      );
      setDescription(editingProperty.description || '');
    } else {
      setTitle('');
      setType('habitacion');
      setPrice('');
      setCampus('');
      setDistance('');
      setGender('Mixto');
      setStatus('published');
      setAmenitiesText('WiFi Alta Velocidad, Servicios Incluidos');
      setDescription('');
    }
  }, [activeModal, editingProperty]);

  if (activeModal !== 'publish') return null;

  const onSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        title,
        type,
        price: Number(price),
        campus,
        distance,
        gender,
        status,
        amenities: amenitiesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        description,
      };
      if (isEditing) {
        await updateProperty(editingProperty.id, payload);
      } else {
        await publishProperty(payload);
      }
      closeModal();
    } catch (err) {
      showToast(err.message || 'No se pudo guardar la propiedad', 'info');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-wrapper fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="absolute inset-0 bg-slate-900/70 backdrop-blur-sm" onClick={closeModal} />
      <div className="relative bg-white w-full max-w-xl max-h-[90vh] rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h3 className="font-extrabold text-slate-800 text-lg">
            {isEditing ? 'Editar Publicación' : 'Publicar un Espacio Universitario'}
          </h3>
          <button type="button" onClick={closeModal} className="p-1.5 text-slate-400 hover:text-slate-600">
            ✕
          </button>
        </div>
        <form onSubmit={onSubmit} className="p-5 overflow-y-auto space-y-4 text-xs sm:text-sm custom-scrollbar">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Título de la publicación</label>
            <input
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej: Habitación amueblada a 5 min de UNAM CU"
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-brand-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Modalidad</label>
              <select
                required
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-brand-500"
              >
                {PROPERTY_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Renta Mensual ($ MXN)</label>
              <input
                required
                type="number"
                min="500"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="6500"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-brand-500"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Universidad / Campus Cercano</label>
              <input
                required
                list="campus-datalist"
                type="text"
                value={campus}
                onChange={(e) => setCampus(e.target.value)}
                placeholder="Ej: UNAM CU"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-brand-500"
              />
              <datalist id="campus-datalist">
                {campuses.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Preferencia</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-brand-500"
              >
                <option value="Mixto">Mixto</option>
                <option value="Solo Chicas">Solo Chicas</option>
                <option value="Solo Chicos">Solo Chicos</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Distancia al campus</label>
              <input
                type="text"
                value={distance}
                onChange={(e) => setDistance(e.target.value)}
                placeholder="Ej: 6 mins caminando"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-brand-500"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Amenidades (separadas por coma)</label>
              <input
                type="text"
                value={amenitiesText}
                onChange={(e) => setAmenitiesText(e.target.value)}
                placeholder="WiFi, Amueblado, Servicios Incluidos"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-brand-500"
              />
            </div>
          </div>
          {isEditing && (
            <div>
              <label className="block font-bold text-slate-700 mb-1">Estado de la publicación</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-brand-500"
              >
                <option value="published">Publicada (visible en catálogo)</option>
                <option value="paused">Pausada (oculta temporalmente)</option>
                <option value="rented">Rentada</option>
              </select>
            </div>
          )}
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Descripción corta y reglas de casa
            </label>
            <textarea
              required
              rows="3"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Indica amenidades, si incluye servicios, ambiente estudiantil..."
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-brand-500"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-brand-600 hover:bg-brand-700 disabled:bg-slate-400 text-white font-extrabold py-3 rounded-xl shadow-md mt-2"
          >
            {submitting
              ? 'Guardando...'
              : isEditing
                ? 'Guardar Cambios'
                : 'Enviar a Verificación y Publicar'}
          </button>
        </form>
      </div>
    </div>
  );
}
