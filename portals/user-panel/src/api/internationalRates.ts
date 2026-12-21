import api from './axiosInstance'

export type InternationalQuoteInput = {
  countryCode: string
  destinationPostalCode?: string
  actualWeightKg: number
  lengthCm: number
  widthCm: number
  heightCm: number
  pieces: number
  shipmentValue: number
}

export type InternationalQuote = {
  id: number
  courierName: string
  serviceType: string
  countryCode: string
  countryName: string
  zoneCode?: string | null
  zoneName?: string | null
  currency: string
  dutiesMode: 'DDU' | 'DDP'
  estimatedDelivery: string
  destinationPostalCode?: string | null
  rateScope?: 'postal-code' | 'country'
  actualWeightKg: number
  volumetricWeightKg: number
  chargeableWeightKg: number
  baseFreight: number
  additionalFreight: number
  fuelSurcharge: number
  handlingFee: number
  customsClearanceFee: number
  insurance: number
  tax: number
  total: number
}

export const quoteInternationalRates = async (payload: InternationalQuoteInput) => {
  const { data } = await api.post('/international/quote', payload)
  return data as { data: InternationalQuote[]; meta: Record<string, number | string> }
}

export type InternationalCourierCatalogItem = {
  courierName: string
  displayName?: string
  serviceType: string
  destinations: number
}

export const getInternationalCourierCatalog = async () => {
  const { data } = await api.get('/international/couriers')
  return (data?.data || []) as InternationalCourierCatalogItem[]
}
