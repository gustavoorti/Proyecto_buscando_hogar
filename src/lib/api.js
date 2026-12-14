const JSON_HEADERS = { 'Content-Type': 'application/json' };

async function request(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: {
      ...JSON_HEADERS,
      ...(options.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || `Error HTTP ${response.status}`);
    err.status = response.status;
    err.code = data.code;
    throw err;
  }
  return data;
}

export const api = {
  health: () => request('/api/health'),
  bootstrap: () => request('/api/bootstrap'),

  // Autenticación y Verificación en Dos Pasos (2FA)
  me: () => request('/api/auth/me'),
  register: (payload) =>
    request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifyTwoFactor: (payload) =>
    request('/api/auth/login/verify-2fa', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resendTwoFactor: (challengeToken) =>
    request('/api/auth/login/resend-2fa', {
      method: 'POST',
      body: JSON.stringify({ challengeToken }),
    }),
  logout: () =>
    request('/api/auth/logout', {
      method: 'POST',
    }),
  setupTotp: () =>
    request('/api/auth/2fa/setup-totp', {
      method: 'POST',
    }),
  enableTwoFactor: (payload) =>
    request('/api/auth/2fa/enable', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  disableTwoFactor: (currentPassword) =>
    request('/api/auth/2fa/disable', {
      method: 'POST',
      body: JSON.stringify({ currentPassword }),
    }),
  changePassword: (payload) =>
    request('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Propiedades (Crear, Editar, Eliminar)
  publishProperty: (payload) =>
    request('/api/properties', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProperty: (id, payload) =>
    request(`/api/properties/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteProperty: (id) =>
    request(`/api/properties/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Favoritos, apartados, pagos, perfil y consultas
  toggleFavorite: (propertyId) =>
    request('/api/favorites/toggle', {
      method: 'POST',
      body: JSON.stringify({ propertyId }),
    }),
  addBookingItem: (propertyId) =>
    request('/api/bookings/items', {
      method: 'POST',
      body: JSON.stringify({ propertyId }),
    }),
  removeBookingItem: (propertyId) =>
    request(`/api/bookings/items/${encodeURIComponent(propertyId)}`, {
      method: 'DELETE',
    }),
  checkoutBookings: (payload) =>
    request('/api/bookings/checkout', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPaymentMethods: () => request('/api/payment-methods'),
  addPaymentMethod: (payload) =>
    request('/api/payment-methods', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  setDefaultPaymentMethod: (id) =>
    request(`/api/payment-methods/${encodeURIComponent(id)}/default`, {
      method: 'PATCH',
    }),
  deletePaymentMethod: (id) =>
    request(`/api/payment-methods/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  updateProfile: (payload) =>
    request('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  subscribeNewsletter: (email, campusCode) =>
    request('/api/newsletter', {
      method: 'POST',
      body: JSON.stringify({ email, campusCode }),
    }),
  getInquiries: () => request('/api/inquiries'),
  sendInquiry: (propertyId, message) =>
    request('/api/inquiries', {
      method: 'POST',
      body: JSON.stringify({ propertyId, message }),
    }),
  replyInquiry: (inquiryId, replyMessage) =>
    request(`/api/inquiries/${encodeURIComponent(inquiryId)}/reply`, {
      method: 'PATCH',
      body: JSON.stringify({ replyMessage }),
    }),
};
