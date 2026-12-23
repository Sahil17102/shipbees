import api from './axiosInstance'

export const listManualInternationalBookings = async () =>
  (await api.get('/orders/international/manual-bookings')).data.data

export const submitManualInternationalBooking = async (orderId: string, note: string) =>
  (await api.post('/orders/international/manual-bookings', { orderId, note })).data.data

export const getManualInternationalLabel = async (id: string) =>
  (await api.get(`/orders/international/manual-bookings/${id}/label`)).data.data

export const cancelManualInternationalBooking = async (id: string, reason: string) =>
  (await api.post(`/orders/international/manual-bookings/${id}/cancel`, { reason })).data.data
