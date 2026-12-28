/** Convert the international seller courier-selection weight to kilograms. */
export const internationalWeightKg = (value: unknown, unit?: unknown) => {
  const weight = Number(value ?? 0)
  if (!Number.isFinite(weight) || weight <= 0) return 0
  const normalizedUnit = String(unit ?? '').trim().toLowerCase()
  if (normalizedUnit === 'g' || normalizedUnit === 'gram' || normalizedUnit === 'grams') return weight / 1000
  if (normalizedUnit === 'kg' || normalizedUnit === 'kilogram' || normalizedUnit === 'kilograms') return weight
  // Preserve compatibility for older callers that did not declare a unit.
  return weight > 50 ? weight / 1000 : weight
}
