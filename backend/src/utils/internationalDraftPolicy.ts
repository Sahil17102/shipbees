export type InternationalDraftBusinessType = 'C2C' | 'B2C' | 'B2B'

export const resolveInternationalDraftClassification = (
  scope: unknown,
  businessTypeInput: unknown,
  commercialInput: unknown,
): { businessType: InternationalDraftBusinessType | null; commercial: boolean } => {
  if (String(scope || '').trim().toLowerCase() !== 'international') {
    return { businessType: null, commercial: false }
  }

  const businessType = String(businessTypeInput || '').trim().toUpperCase()
  if (!['C2C', 'B2C', 'B2B'].includes(businessType)) {
    throw new Error('Select C2C, B2C or B2B for the international shipment.')
  }
  const commercial = businessType === 'B2B'
  const requestedCommercial = commercialInput === true || String(commercialInput).trim().toLowerCase() === 'true'
  if (commercialInput !== undefined && commercialInput !== null && requestedCommercial !== commercial) {
    throw new Error('Commercial status must match the selected international business type.')
  }
  return { businessType: businessType as InternationalDraftBusinessType, commercial }
}

export const assertEditableInternationalDraft = (statusInput: unknown, awbInput: unknown): void => {
  if (String(statusInput || '').trim().toLowerCase() !== 'draft' || String(awbInput || '').trim()) {
    throw new Error('Only unbooked draft orders can be edited. Confirmed or booked shipments cannot be changed here.')
  }
}
