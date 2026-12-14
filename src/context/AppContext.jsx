import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { PROPERTIES as SEED_PROPERTIES } from '../data/properties.js';
import { CAMPUSES as SEED_CAMPUSES } from '../data/campuses.js';
import { CATEGORIES as SEED_CATEGORIES } from '../data/categories.js';
import { TIPS as SEED_TIPS } from '../data/tips.js';
import { api } from '../lib/api.js';
import { loadJson, saveJson } from '../lib/storage.js';

const AppContext = createContext(null);

function filterProperties(list, { category, query, maxBudget, preference }) {
  return list.filter((p) => {
    const amenities = Array.isArray(p.amenities) ? p.amenities : [];
    const matchCategory =
      category === 'all' ||
      p.type === category ||
      (category === 'cerca' && String(p.distance || '').toLowerCase().includes('mins')) ||
      (category === 'verified' && p.tag === 'Verificado') ||
      amenities.includes(category);

    const q = query.toLowerCase().trim();
    const matchSearch =
      !q ||
      String(p.title || '').toLowerCase().includes(q) ||
      String(p.campus || '').toLowerCase().includes(q) ||
      String(p.campusName || '').toLowerCase().includes(q) ||
      String(p.distance || '').toLowerCase().includes(q);

    const matchBudget = p.price <= maxBudget;
    const matchPref = preference === 'all' || amenities.includes(preference);

    return matchCategory && matchSearch && matchBudget && matchPref;
  });
}

export function AppProvider({ children }) {
  const [properties, setProperties] = useState(SEED_PROPERTIES);
  const [myProperties, setMyProperties] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  const [landlordBookings, setLandlordBookings] = useState([]);
  const [campuses, setCampuses] = useState(SEED_CAMPUSES);
  const [categories, setCategories] = useState(SEED_CATEGORIES);
  const [tips, setTips] = useState(() => Object.values(SEED_TIPS));
  const [testimonials, setTestimonials] = useState([]);
  const [user, setUser] = useState(null);
  const [favorites, setFavorites] = useState(() => loadJson('bh_favorites', []));
  const [bookings, setBookings] = useState(() => loadJson('bh_bookings', []));
  const [bookingHistory, setBookingHistory] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [speiDestination, setSpeiDestination] = useState({
    bank: 'STP (Sistema de Transferencias y Pagos)',
    beneficiary: 'UniHabitat Custodia Estudiantil S.A. de C.V.',
    clabe: '646180110400000018',
  });
  const [lastReceipt, setLastReceipt] = useState(null);
  const [dbConnected, setDbConnected] = useState(false);

  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [maxBudget, setMaxBudget] = useState(Infinity);
  const [preference, setPreference] = useState('all');
  const [announcementVisible, setAnnouncementVisible] = useState(true);
  const [activeModal, setActiveModal] = useState(null);
  const [authMode, setAuthMode] = useState('login');
  const [authDefaultRole, setAuthDefaultRole] = useState('student');
  const [authReason, setAuthReason] = useState('');
  const [profileTab, setProfileTab] = useState('resumen');
  const [activeDrawer, setActiveDrawer] = useState(null);
  const [selectedPropertyId, setSelectedPropertyId] = useState(null);
  const [editingProperty, setEditingProperty] = useState(null);
  const [selectedTipKey, setSelectedTipKey] = useState(null);
  const [toasts, setToasts] = useState([]);

  useEffect(() => saveJson('bh_favorites', favorites), [favorites]);
  useEffect(() => saveJson('bh_bookings', bookings), [bookings]);

  const applyBootstrapData = useCallback((data) => {
    if (Array.isArray(data.properties) && data.properties.length) setProperties(data.properties);
    if (Array.isArray(data.myProperties)) setMyProperties(data.myProperties);
    if (Array.isArray(data.inquiries)) setInquiries(data.inquiries);
    if (Array.isArray(data.landlordBookings)) setLandlordBookings(data.landlordBookings);
    if (Array.isArray(data.campuses) && data.campuses.length) setCampuses(data.campuses);
    if (Array.isArray(data.categories) && data.categories.length) setCategories(data.categories);
    if (Array.isArray(data.tips) && data.tips.length) setTips(data.tips);
    if (Array.isArray(data.testimonials)) setTestimonials(data.testimonials);
    setUser(data.user || null);
    if (data.user) {
      if (Array.isArray(data.favorites)) setFavorites(data.favorites);
      if (Array.isArray(data.bookings)) setBookings(data.bookings);
      if (Array.isArray(data.bookingHistory)) setBookingHistory(data.bookingHistory);
      if (Array.isArray(data.paymentMethods)) setPaymentMethods(data.paymentMethods);
    } else {
      setInquiries([]);
      setLandlordBookings([]);
      setBookingHistory([]);
      setPaymentMethods([]);
    }
    if (data.speiDestination) setSpeiDestination(data.speiDestination);
    setDbConnected(true);
  }, []);

  const refreshBootstrap = useCallback(async () => {
    const data = await api.bootstrap();
    applyBootstrapData(data);
    return data;
  }, [applyBootstrapData]);

  useEffect(() => {
    let active = true;
    api
      .bootstrap()
      .then((data) => {
        if (!active) return;
        applyBootstrapData(data);
      })
      .catch(() => {
        if (active) setDbConnected(false);
      });
    return () => {
      active = false;
    };
  }, [applyBootstrapData]);

  useEffect(() => {
    const open = Boolean(activeModal || activeDrawer);
    document.body.classList.toggle('overflow-hidden', open);
  }, [activeModal, activeDrawer]);

  const showToast = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const openAuthModal = useCallback((mode = 'login', reason = '', defaultRole = 'student') => {
    setAuthMode(mode);
    setAuthDefaultRole(defaultRole === 'landlord' ? 'landlord' : 'student');
    setAuthReason(reason);
    setActiveModal('auth');
  }, []);

  const openModal = useCallback(
    (id) => {
      if (id === 'profile') {
        if (dbConnected && !user) {
          openAuthModal('login', 'Inicia sesión para ver tu perfil y seguridad.');
          return;
        }
        setProfileTab('resumen');
      }
      if (id === 'publish') {
        if (dbConnected && !user) {
          openAuthModal(
            'register',
            'Crea o inicia sesión con una cuenta de Arrendador para publicar espacios.',
            'landlord'
          );
          return;
        }
        if (dbConnected && user && user.role !== 'landlord' && user.role !== 'admin') {
          showToast(
            'Tu cuenta es de Buscador. Usa una cuenta de Arrendador para publicar espacios.',
            'info'
          );
          return;
        }
        setEditingProperty(null);
      }
      setActiveModal(id);
    },
    [dbConnected, openAuthModal, showToast, user]
  );

  const openEditPropertyModal = useCallback(
    (property) => {
      if (dbConnected && !user) {
        openAuthModal('login', 'Inicia sesión para editar tu publicación.', 'landlord');
        return;
      }
      if (dbConnected && user && user.role !== 'landlord' && user.role !== 'admin') {
        showToast('Solo las cuentas de Arrendador pueden gestionar espacios.', 'info');
        return;
      }
      setEditingProperty(property);
      setActiveModal('publish');
    },
    [dbConnected, openAuthModal, showToast, user]
  );

  const openProfileTab = useCallback(
    (tab = 'pagos') => {
      if (dbConnected && !user) {
        openAuthModal('login', 'Inicia sesión para administrar tu cuenta.');
        return;
      }
      setProfileTab(tab);
      setActiveModal('profile');
    },
    [dbConnected, openAuthModal, user]
  );

  const closeModal = useCallback(() => {
    setActiveModal(null);
    setSelectedPropertyId(null);
    setSelectedTipKey(null);
    setEditingProperty(null);
    setAuthReason('');
  }, []);

  const openDrawer = useCallback((id) => setActiveDrawer(id), []);
  const closeDrawer = useCallback(() => setActiveDrawer(null), []);

  // --- Autenticación y 2FA ---

  const loginWithPassword = useCallback(
    async (email, password) => {
      const res = await api.login({ email, password });
      if (res.requiresTwoFactor) {
        return res;
      }
      await refreshBootstrap();
      closeModal();
      showToast(`¡Bienvenido de nuevo, ${res.user.fullName}!`, 'success');
      return res;
    },
    [closeModal, refreshBootstrap, showToast]
  );

  const verifyTwoFactorLogin = useCallback(
    async (challengeToken, code) => {
      const res = await api.verifyTwoFactor({ challengeToken, code });
      await refreshBootstrap();
      closeModal();
      showToast(`Verificación 2FA completada. Hola, ${res.user.fullName}.`, 'success');
      return res;
    },
    [closeModal, refreshBootstrap, showToast]
  );

  const resendTwoFactorCode = useCallback(async (challengeToken) => {
    return api.resendTwoFactor(challengeToken);
  }, []);

  const registerAccount = useCallback(
    async (payload) => {
      const res = await api.register(payload);
      await refreshBootstrap();
      closeModal();
      showToast(`Cuenta creada con éxito. ¡Bienvenido, ${res.user.fullName}!`, 'success');
      return res;
    },
    [closeModal, refreshBootstrap, showToast]
  );

  const logout = useCallback(async () => {
    if (dbConnected) {
      try {
        await api.logout();
      } catch {
        // ignore network errors on logout
      }
    }
    setUser(null);
    setMyProperties([]);
    setInquiries([]);
    setLandlordBookings([]);
    setBookingHistory([]);
    setPaymentMethods([]);
    setBookings([]);
    setFavorites([]);
    closeModal();
    closeDrawer();
    showToast('Sesión cerrada de forma segura.', 'info');
  }, [closeDrawer, closeModal, dbConnected, showToast]);

  const setupTotp = useCallback(() => api.setupTotp(), []);

  const enableTwoFactor = useCallback(
    async (payload) => {
      const res = await api.enableTwoFactor(payload);
      setUser(res.user);
      showToast(
        payload.method === 'totp'
          ? 'App autenticadora (2FA) activada en tu cuenta.'
          : 'Verificación en dos pasos por código activada.',
        'success'
      );
      return res.user;
    },
    [showToast]
  );

  const disableTwoFactor = useCallback(
    async (currentPassword) => {
      const res = await api.disableTwoFactor(currentPassword);
      setUser(res.user);
      showToast('Verificación en dos pasos desactivada.', 'info');
      return res.user;
    },
    [showToast]
  );

  const changePassword = useCallback(
    async (payload) => {
      await api.changePassword(payload);
      showToast('Contraseña actualizada de forma segura.', 'success');
    },
    [showToast]
  );

  const filteredProperties = useMemo(
    () => filterProperties(properties, { category, query, maxBudget, preference }),
    [properties, category, query, maxBudget, preference]
  );

  const isFavorite = useCallback(
    (id) => favorites.some((item) => item.id === id),
    [favorites]
  );

  const toggleFavorite = useCallback(
    async (id) => {
      const prop = properties.find((p) => p.id === id);
      if (!prop) return;

      if (dbConnected && user) {
        try {
          const res = await api.toggleFavorite(id);
          setFavorites(res.favorites);
          showToast(
            res.action === 'removed'
              ? `Removido de favoritos: ${prop.title}`
              : `Añadido a favoritos: ${prop.title}`,
            res.action === 'removed' ? 'info' : 'success'
          );
          return;
        } catch (err) {
          showToast(err.message, 'info');
          return;
        }
      }

      setFavorites((prev) => {
        const exists = prev.some((item) => item.id === id);
        if (exists) {
          showToast(`Removido de favoritos: ${prop.title}`, 'info');
          return prev.filter((item) => item.id !== id);
        }
        showToast(`Añadido a favoritos: ${prop.title}`, 'success');
        return [...prev, prop];
      });
    },
    [dbConnected, properties, showToast, user]
  );

  const addToBookings = useCallback(
    async (id) => {
      const prop = properties.find((p) => p.id === id);
      if (!prop) return;

      if (dbConnected) {
        if (!user) {
          openAuthModal('login', `Inicia sesión para apartar "${prop.title}".`);
          return;
        }
        try {
          const res = await api.addBookingItem(id);
          setBookings(res.items);
          setBookingHistory(res.history);
          showToast(`Añadido a tu solicitud de apartado: ${prop.title}`, 'success');
          setActiveDrawer('booking');
          return;
        } catch (err) {
          showToast(err.message, 'info');
          return;
        }
      }

      setBookings((prev) => {
        if (prev.some((b) => b.id === id)) return prev;
        showToast(`Añadido a tu solicitud de apartado: ${prop.title}`, 'success');
        return [...prev, prop];
      });
      setActiveDrawer('booking');
    },
    [dbConnected, openAuthModal, properties, showToast, user]
  );

  const removeFromBookings = useCallback(
    async (id) => {
      if (dbConnected && user) {
        try {
          const res = await api.removeBookingItem(id);
          setBookings(res.items);
          setBookingHistory(res.history);
          showToast('Alojamiento eliminado de tu apartado', 'info');
          return;
        } catch (err) {
          showToast(err.message, 'info');
          return;
        }
      }
      setBookings((prev) => prev.filter((b) => b.id !== id));
      showToast('Alojamiento eliminado de tu apartado', 'info');
    },
    [dbConnected, showToast, user]
  );

  const confirmCheckout = useCallback(
    async (checkoutPayload = { paymentMethod: 'SPEI' }) => {
      const payload =
        typeof checkoutPayload === 'string'
          ? { paymentMethod: checkoutPayload }
          : checkoutPayload;

      if (dbConnected) {
        if (!user) {
          openAuthModal('login', 'Inicia sesión para confirmar tu apartado.');
          return null;
        }
        const res = await api.checkoutBookings(payload);
        setBookings(res.items);
        setBookingHistory(res.history);
        if (Array.isArray(res.paymentMethods)) setPaymentMethods(res.paymentMethods);
        setLastReceipt(res.receipt);
        showToast(
          `¡Pago autorizado! Comprobante ${res.receipt.spei_reference} en custodia segura.`,
          'success'
        );
        return res.receipt;
      }

      const fallbackReceipt = {
        spei_reference: `UH-${payload.paymentMethod === 'card' ? 'CARD' : 'SPEI'}-${Date.now()
          .toString()
          .slice(-6)}`,
        payment_method: payload.paymentMethod,
        amount: bookings.reduce((s, b) => s + b.deposit, 0),
        trackingKey: 'LOCAL-DEMO',
      };
      setBookings([]);
      setLastReceipt(fallbackReceipt);
      showToast('¡Solicitud enviada! Comprobante generado.', 'success');
      return fallbackReceipt;
    },
    [bookings, dbConnected, openAuthModal, showToast, user]
  );

  const clearLastReceipt = useCallback(() => setLastReceipt(null), []);

  const addPaymentMethod = useCallback(
    async (payload) => {
      if (dbConnected) {
        const res = await api.addPaymentMethod(payload);
        setPaymentMethods(res.paymentMethods);
        showToast('Método de pago guardado en tu cuenta', 'success');
        return res.paymentMethod;
      }

      const isCard = payload.methodType === 'card';
      const digits = String(isCard ? payload.cardNumber || '' : payload.clabeOrAccount || '').replace(
        /\D/g,
        ''
      );
      let brand = payload.bankName || 'SPEI';
      if (isCard) {
        if (/^4/.test(digits)) brand = 'Visa';
        else if (/^(5[1-5]|2[2-7])/.test(digits)) brand = 'Mastercard';
        else if (/^3[47]/.test(digits)) brand = 'Amex';
        else brand = 'Tarjeta';
      }
      const last4 = digits.slice(-4);
      let expYear = payload.expYear ? Number(payload.expYear) : null;
      if (expYear && expYear < 100) expYear += 2000;

      const local = {
        id: Date.now(),
        methodType: isCard ? 'card' : 'SPEI',
        label: isCard ? `${brand} •••• ${last4}` : `Cuenta ${brand}`,
        brand,
        last4,
        holderName: payload.holderName,
        expMonth: payload.expMonth ? Number(payload.expMonth) : null,
        expYear,
        bankName: payload.bankName || null,
        isDefault: Boolean(payload.setDefault),
      };
      setPaymentMethods((prev) => {
        const next = payload.setDefault ? prev.map((m) => ({ ...m, isDefault: false })) : prev;
        const updated = [local, ...next];
        saveJson('bh_payment_methods', updated);
        return updated;
      });
      showToast('Método de pago guardado', 'success');
      return local;
    },
    [dbConnected, showToast]
  );

  const setDefaultPaymentMethod = useCallback(
    async (id) => {
      if (dbConnected) {
        const res = await api.setDefaultPaymentMethod(id);
        setPaymentMethods(res.paymentMethods);
        showToast('Método predeterminado actualizado', 'success');
        return;
      }
      setPaymentMethods((prev) => {
        const updated = prev.map((m) => ({ ...m, isDefault: m.id === id }));
        saveJson('bh_payment_methods', updated);
        return updated;
      });
      showToast('Método predeterminado actualizado', 'success');
    },
    [dbConnected, showToast]
  );

  const deletePaymentMethod = useCallback(
    async (id) => {
      if (dbConnected) {
        const res = await api.deletePaymentMethod(id);
        setPaymentMethods(res.paymentMethods);
        showToast('Método de pago eliminado', 'info');
        return;
      }
      setPaymentMethods((prev) => {
        const updated = prev.filter((m) => m.id !== id);
        saveJson('bh_payment_methods', updated);
        return updated;
      });
      showToast('Método de pago eliminado', 'info');
    },
    [dbConnected, showToast]
  );

  const publishProperty = useCallback(
    async (payload) => {
      if (dbConnected) {
        if (!user) {
          openAuthModal('login', 'Inicia sesión para publicar un alojamiento.');
          throw new Error('Debes iniciar sesión primero.');
        }
        const res = await api.publishProperty(payload);
        setProperties((prev) => [res.property, ...prev]);
        setMyProperties((prev) => [res.property, ...prev]);
        showToast(
          '¡Tu publicación ha sido guardada en la base de datos y enviada a verificación!',
          'success'
        );
        return res.property;
      }

      const fallbackProp = {
        id: Date.now(),
        title: payload.title,
        type: payload.type,
        category:
          payload.type === 'departamento'
            ? 'Departamentos Completos'
            : payload.type === 'roomie'
              ? 'Busco Roomie'
              : 'Habitación Privada',
        price: Number(payload.price),
        deposit: Number(payload.deposit || Math.round(Number(payload.price) * 0.15)),
        campus: payload.campus,
        distance: payload.distance || `10 mins a ${payload.campus}`,
        gender: payload.gender || 'Mixto',
        tag: 'Nuevo',
        status: 'published',
        landlordId: user?.id || 1,
        imageRemote:
          'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=800&q=80',
        amenities: payload.amenities?.length ? payload.amenities : ['Servicios Incluidos'],
        description: payload.description,
      };
      setProperties((prev) => [fallbackProp, ...prev]);
      setMyProperties((prev) => [fallbackProp, ...prev]);
      showToast(
        '¡Tu publicación ha sido enviada! Un asesor validará la propiedad en menos de 2 horas.',
        'success'
      );
      return fallbackProp;
    },
    [dbConnected, openAuthModal, showToast, user]
  );

  const updateProperty = useCallback(
    async (id, payload) => {
      if (dbConnected) {
        const res = await api.updateProperty(id, payload);
        const updated = res.property;
        setMyProperties((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        setProperties((prev) => {
          const exists = prev.some((p) => p.id === updated.id);
          if (updated.status !== 'published') {
            return prev.filter((p) => p.id !== updated.id);
          }
          return exists
            ? prev.map((p) => (p.id === updated.id ? updated : p))
            : [updated, ...prev];
        });
        showToast('Publicación actualizada correctamente.', 'success');
        return updated;
      }
      setProperties((prev) => prev.map((p) => (p.id === id ? { ...p, ...payload } : p)));
      setMyProperties((prev) => prev.map((p) => (p.id === id ? { ...p, ...payload } : p)));
      showToast('Publicación actualizada.', 'success');
      return { id, ...payload };
    },
    [dbConnected, showToast]
  );

  const deleteProperty = useCallback(
    async (id) => {
      if (dbConnected) {
        await api.deleteProperty(id);
      }
      setProperties((prev) => prev.filter((p) => p.id !== id));
      setMyProperties((prev) => prev.filter((p) => p.id !== id));
      setFavorites((prev) => prev.filter((p) => p.id !== id));
      setBookings((prev) => prev.filter((p) => p.id !== id));
      showToast('Publicación eliminada permanentemente.', 'info');
    },
    [dbConnected, showToast]
  );

  const updateProfile = useCallback(
    async (payload) => {
      if (dbConnected) {
        const res = await api.updateProfile(payload);
        setUser((prev) => ({ ...prev, ...res.user }));
        showToast('Perfil actualizado en la base de datos', 'success');
        return res.user;
      }
      setUser((prev) => ({ ...prev, ...payload }));
      showToast('Perfil actualizado', 'success');
      return payload;
    },
    [dbConnected, showToast]
  );

  const subscribeNewsletter = useCallback(
    async (email, campusCode) => {
      if (dbConnected) {
        await api.subscribeNewsletter(email, campusCode);
      }
      showToast('¡Suscripción exitosa! Te enviaremos alertas de disponibilidad.', 'success');
    },
    [dbConnected, showToast]
  );

  const sendInquiry = useCallback(
    async (propertyId, message) => {
      if (dbConnected) {
        if (!user) {
          openAuthModal('login', 'Inicia sesión como Buscador para enviar consultas.');
          throw new Error('Debes iniciar sesión para enviar consultas.');
        }
        const res = await api.sendInquiry(propertyId, message);
        if (Array.isArray(res.inquiries)) setInquiries(res.inquiries);
      }
      showToast('Mensaje enviado al arrendador verificado', 'success');
    },
    [dbConnected, openAuthModal, showToast, user]
  );

  const replyInquiry = useCallback(
    async (inquiryId, replyMessage) => {
      const res = await api.replyInquiry(inquiryId, replyMessage);
      if (Array.isArray(res.inquiries)) setInquiries(res.inquiries);
      showToast('Respuesta enviada al estudiante', 'success');
    },
    [showToast]
  );

  const openPropertyModal = useCallback((id) => {
    setSelectedPropertyId(id);
    setActiveModal('property');
  }, []);

  const openTipModal = useCallback((key) => {
    setSelectedTipKey(key);
    setActiveModal('tip');
  }, []);

  const resetFilters = useCallback(() => {
    setCategory('all');
    setQuery('');
    setMaxBudget(Infinity);
    setPreference('all');
  }, []);

  const scrollToListings = useCallback(() => {
    document.getElementById('listingsSection')?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const applyHeroSearch = useCallback(
    ({ campus, budget, preference: pref, type }) => {
      setQuery(campus || '');
      setMaxBudget(budget === 'all' || !budget ? Infinity : Number(budget));
      setPreference(pref || 'all');
      if (type && type !== 'all') setCategory(type);
      showToast('Filtros aplicados con éxito', 'success');
      setTimeout(scrollToListings, 50);
    },
    [scrollToListings, showToast]
  );

  const setCategoryFilter = useCallback(
    (value) => {
      setCategory(value);
      setTimeout(scrollToListings, 50);
    },
    [scrollToListings]
  );

  const searchByTerm = useCallback(
    (term) => {
      setQuery(term);
      setTimeout(scrollToListings, 50);
    },
    [scrollToListings]
  );

  const isLandlord = user?.role === 'landlord';
  const isSeeker = user?.role === 'student';

  const value = {
    properties,
    myProperties,
    inquiries,
    landlordBookings,
    campuses,
    categories,
    tips,
    testimonials,
    user,
    isLandlord,
    isSeeker,
    dbConnected,
    favorites,
    bookings,
    bookingHistory,
    paymentMethods,
    speiDestination,
    lastReceipt,
    clearLastReceipt,
    addPaymentMethod,
    setDefaultPaymentMethod,
    deletePaymentMethod,
    category,
    setCategory,
    query,
    setQuery,
    maxBudget,
    preference,
    announcementVisible,
    setAnnouncementVisible,
    activeModal,
    authMode,
    setAuthMode,
    authDefaultRole,
    authReason,
    profileTab,
    setProfileTab,
    openAuthModal,
    openProfileTab,
    openEditPropertyModal,
    editingProperty,
    activeDrawer,
    selectedPropertyId,
    selectedTipKey,
    toasts,
    filteredProperties,
    showToast,
    openModal,
    closeModal,
    openDrawer,
    closeDrawer,
    loginWithPassword,
    verifyTwoFactorLogin,
    resendTwoFactorCode,
    registerAccount,
    logout,
    setupTotp,
    enableTwoFactor,
    disableTwoFactor,
    changePassword,
    isFavorite,
    toggleFavorite,
    addToBookings,
    removeFromBookings,
    confirmCheckout,
    publishProperty,
    updateProperty,
    deleteProperty,
    updateProfile,
    subscribeNewsletter,
    sendInquiry,
    replyInquiry,
    openPropertyModal,
    openTipModal,
    resetFilters,
    scrollToListings,
    applyHeroSearch,
    setCategoryFilter,
    searchByTerm,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
