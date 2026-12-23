import api from './axios'

const base = '/admin/manual-international-bookings'
export const listManualInternationalBookings = async (params = {}) => (await api.get(base, { params })).data.data
export const getManualInternationalBooking = async (id) => (await api.get(`${base}/${id}`)).data.data
export const requestManualInternationalCorrection = async (id, reason) => (await api.post(`${base}/${id}/correction`, { reason })).data.data
export const rejectManualInternationalBooking = async (id, reason) => (await api.post(`${base}/${id}/reject`, { reason })).data.data
export const cancelManualInternationalBooking = async (id, reason) => (await api.post(`${base}/${id}/cancel`, { reason })).data.data
export const attachManualInternationalAwb = async (id, values) => {
  const body = new FormData()
  Object.entries(values).forEach(([key, value]) => value != null && body.append(key, value))
  return (await api.post(`${base}/${id}/attach-awb`, body, { headers: { 'Content-Type': 'multipart/form-data' } })).data.data
}
export const approveManualInternationalFinancials = async (id, values) => (await api.post(`${base}/${id}/approve-financials`, values)).data.data
export const confirmManualInternationalBooking = async (id, idempotencyKey) => (await api.post(`${base}/${id}/confirm`, {}, { headers: { 'Idempotency-Key': idempotencyKey } })).data.data
