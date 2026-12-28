import assert from 'node:assert/strict'
import { buildB2CDraftFormValues } from '../src/components/orders/orderCloneUtils'
import {
  internationalKgInputToStoredGrams,
  internationalStoredGramsToKgInput,
  serializeInternationalFormDetails,
  validateInternationalBookingForm,
} from '../src/utils/internationalBookingForm'

const sellerForm = {
  buyerName: 'Test Consignee', buyerPhone: '9999999999', address: '1 Test Road', country: 'United States',
  pincode: '10001', city: 'New York', state: 'New York', pickupLocationName: 'Test Shipper',
  pickupLocationPOCPhone: '8888888888', pickupAddress: '2 Test Street', pickupCity: 'Jaipur',
  pickupState: 'Rajasthan', pickupLocationPincode: '302001', weight: 500, length: 10, breadth: 10, height: 10,
  products: [{ productName: 'Test item', quantity: 1, price: 100, hsnCode: '123456' }],
  internationalBusinessType: 'C2C',
  internationalCsbType: 'CSB4',
  exportReason: 'SALE',
  internationalInvoiceFormat: 'C2C.rpt',
  internationalProductCode: 'SPX',
  invoiceTerms: 'CFR',
  invoiceNumber: 'TEST-INV-1',
  invoiceDate: '2026-12-25',
  senderKycDocumentType: 'PAN Number',
  senderKycDocumentNumber: 'TEST-PAN',
  internationalKycDocumentType: 'P',
  internationalKycObjectKey: 'shipbees/kyc/TEST-SELLER/test.pdf',
  internationalKycContentType: 'application/pdf',
  internationalKycSize: 123,
  internationalOriginName: 'TEST-ORIGIN',
  internationalCourierName: 'FedEx',
  internationalServiceType: 'TEST-SERVICE',
  shipmentContent: 'Test shipment item',
  iclIsCommercial: '0',
  internationalSelfInvoice: false,
  internationalRequiredPerforma: false,
  internationalRequiredLabel: true,
  consigneeContactName: 'Test Contact',
  consigneeDocumentType: 'Passport Number',
  consigneeDocumentNumber: 'TEST-DOC',
  iclDiscount: '0',
  iclFreightCharges: '0',
  iclGstInvoice: 'TEST-GST-INV',
  iclManifestIecNumber: 'TEST-IEC',
}

assert.deepEqual(validateInternationalBookingForm(sellerForm), [])
assert.equal(validateInternationalBookingForm({ ...sellerForm, invoiceDate: 'not-a-date' })
  .some((error) => error.field === 'invoiceDate'), true)
assert.equal(validateInternationalBookingForm({ ...sellerForm, internationalBusinessType: 'CSB4' })
  .some((error) => error.field === 'internationalBusinessType'), true)
assert.equal(validateInternationalBookingForm({ ...sellerForm, internationalKycObjectKey: '' })
  .some((error) => error.field === 'internationalKycObjectKey'), true)

const formDetails = serializeInternationalFormDetails(sellerForm)
const draft = {
  shipment_scope: 'international',
  order_number: 'TEST-DRAFT-1',
  order_date: '2026-12-25',
  international_details: {
    businessType: sellerForm.internationalBusinessType,
    originName: sellerForm.internationalOriginName,
    courierName: sellerForm.internationalCourierName,
    serviceType: sellerForm.internationalServiceType,
    productCode: sellerForm.internationalProductCode,
    csbType: sellerForm.internationalCsbType,
    invoiceFormat: sellerForm.internationalInvoiceFormat,
    invoiceTerms: sellerForm.invoiceTerms,
    invoiceNumber: sellerForm.invoiceNumber,
    invoiceDate: sellerForm.invoiceDate,
    exportReason: sellerForm.exportReason,
    formDetails,
  },
}
const restored = buildB2CDraftFormValues(draft)
assert.equal(restored.internationalBusinessType, sellerForm.internationalBusinessType)
assert.equal(restored.internationalProductCode, sellerForm.internationalProductCode)
assert.equal(restored.invoiceNumber, sellerForm.invoiceNumber)
assert.equal(restored.iclManifestIecNumber, sellerForm.iclManifestIecNumber)
assert.equal(internationalKgInputToStoredGrams(0.5), 500)
assert.equal(internationalStoredGramsToKgInput(500), 0.5)

assert.equal(formDetails.isCommercial, '0')
assert.equal(formDetails.selfInvoice, false)
assert.equal(formDetails.requiredPerforma, false)
assert.equal(formDetails.manifestGstDetails.GST_Invoice, 'TEST-GST-INV')
assert.equal(formDetails.manifestGstDetails.IECNo, 'TEST-IEC')
assert.equal(formDetails.additionalInfo.Freight_Charges, '0')

console.log('International seller form -> serialized backend request -> draft restore flow passed (mock-only; no provider or R2 calls).')
