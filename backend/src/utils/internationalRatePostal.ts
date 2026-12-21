export type InternationalPostalRate = {
  courier_name?: string
  courierName?: string
  service_type?: string
  serviceType?: string
}

export type InternationalPostalRule = {
  courier_name?: string
  courierName?: string
  postal_pattern?: string
  postalPattern?: string
}

const text = (value: unknown) => String(value ?? '').trim()
const courierKey = (value: unknown) => text(value).toLowerCase()

export const normalizeInternationalPostalCode = (value: unknown) =>
  text(value).toUpperCase().replace(/\s+/g, ' ')

const ruleMatchesPostalCode = (rule: InternationalPostalRule, postalCode: string) => {
  const pattern = text(rule.postal_pattern ?? rule.postalPattern)
  if (!pattern) return false
  try {
    return new RegExp(pattern, 'i').test(postalCode)
  } catch {
    return false
  }
}

export const selectInternationalRatesForPostalCode = <T extends InternationalPostalRate>(
  rates: T[],
  rules: InternationalPostalRule[],
  postalCodeInput: unknown,
) => {
  const postalCode = normalizeInternationalPostalCode(postalCodeInput)
  const rulesByCourier = new Map<string, InternationalPostalRule[]>()
  for (const rule of rules) {
    const key = courierKey(rule.courier_name ?? rule.courierName)
    if (!key) continue
    rulesByCourier.set(key, [...(rulesByCourier.get(key) || []), rule])
  }

  const hiddenCourierNames = new Set<string>()
  const postalSensitiveCourierNames = new Set<string>()
  const selectedRates = rates.filter((rate) => {
    const courierName = text(rate.courier_name ?? rate.courierName)
    const serviceType = text(rate.service_type ?? rate.serviceType)
    const courierRules = rulesByCourier.get(courierKey(courierName)) || []
    const postalSensitive = /^self(?:\s|$)/i.test(serviceType) || courierRules.length > 0
    if (!postalSensitive) return true
    if (courierName) postalSensitiveCourierNames.add(courierName)

    if (!postalCode || !courierRules.some((rule) => ruleMatchesPostalCode(rule, postalCode))) {
      if (courierName) hiddenCourierNames.add(courierName)
      return false
    }
    return true
  })

  return {
    rates: selectedRates,
    postalCode,
    hiddenCourierNames: Array.from(hiddenCourierNames).sort(),
    postalSensitiveCourierNames: Array.from(postalSensitiveCourierNames).sort(),
  }
}
