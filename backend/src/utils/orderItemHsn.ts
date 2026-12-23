import { HttpError } from './classes'

export const HSN_CODE_PATTERN = /^\d{4,8}$/

export const getOrderItemHsnErrors = (items: unknown): string[] => {
  if (!Array.isArray(items) || items.length === 0) {
    return ['At least one product is required']
  }

  const errors: string[] = []
  items.forEach((item: any, index) => {
    const code = String(item?.hsn ?? item?.hsnCode ?? '').trim()
    const productName = String(item?.name ?? item?.productName ?? '').trim()
    const label = productName ? `Product ${index + 1} (${productName})` : `Product ${index + 1}`

    if (!code) {
      errors.push(`${label}: HSN code is required`)
    } else if (!HSN_CODE_PATTERN.test(code)) {
      errors.push(`${label}: HSN code must contain 4 to 8 digits`)
    }
  })

  return errors
}

export const assertOrderItemsHaveValidHsn = (items: unknown): void => {
  const errors = getOrderItemHsnErrors(items)
  if (errors.length) {
    throw new HttpError(400, errors.join('. '))
  }
}
