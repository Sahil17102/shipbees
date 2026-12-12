import api from './axios'

export const internationalRatesService = {
  async quote(payload) {
    const { data } = await api.post('/admin/international/quote', payload)
    return data
  },
  async list() {
    const { data } = await api.get('/admin/international/rates')
    return data.data || []
  },

  async create(payload) {
    const { data } = await api.post('/admin/international/rates', payload)
    return data.data
  },

  async update(id, payload) {
    const { data } = await api.put(`/admin/international/rates/${id}`, payload)
    return data.data
  },

  async listZones() {
    const { data } = await api.get('/admin/international/zones')
    return data.data || []
  },

  async createZone(payload) {
    const { data } = await api.post('/admin/international/zones', payload)
    return data.data
  },

  async updateZone(id, payload) {
    const { data } = await api.put(`/admin/international/zones/${id}`, payload)
    return data.data
  },

  async deleteZone(id) {
    const { data } = await api.delete(`/admin/international/zones/${id}`)
    return data
  },

  async updateZoneRates(id, payload) {
    const { data } = await api.put(`/admin/international/zones/${id}/rates`, payload)
    return data
  },
}
