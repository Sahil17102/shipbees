import {
  Alert,
  Box,
  Button,
  Grid,
  Paper,
  Stack,
  TextField,
  Typography,
  alpha,
} from '@mui/material'
import { useEffect, useState } from 'react'
import { Controller, FormProvider, useFieldArray, useForm } from 'react-hook-form'
import { BiRupee } from 'react-icons/bi'
import { FaBox, FaTruck, FaUser } from 'react-icons/fa'
import { useLocation, useNavigate } from 'react-router-dom'
import { fetchAvailableCouriers } from '../../../api/courier'
import { fetchLocations } from '../../../api/locations'
import type { CreateShipmentParams } from '../../../api/order.service'
import { useCreateShipment, useSaveB2COrderDraft } from '../../../hooks/Orders/useOrders'
import { usePaymentOptions } from '../../../hooks/usePaymentOptions'
import { getDefaultPickupSlot } from '../../../utils/pickupSchedule'
import { toast } from '../../UI/Toast'
import FormSectionAccordion from '../../UI/accordion/FormSectionAccordion'
import DeliveryDetailsForm from '../DeliveryDetailsForm'
import OrderDetailsForm from '../OrderDetailsForm'
import PickupLocationForm from '../PickupLocationForm'
import { SelectCourierForm } from '../SelectCourierForm'
import PackageDetailsForm from './PackageDetailsForm'
import PackageDimensionsForm from './PackageDimensionsForm'
import InternationalOrderLayout from './InternationalOrderLayout'
import { buildB2CDraftFormValues } from '../orderCloneUtils'
import { serializeInternationalFormDetails, validateInternationalBookingForm } from '../../../utils/internationalBookingForm'

type ShipmentScope = 'domestic' | 'international'

const ACCENT = '#6B50F6'
const TEXT_PRIMARY = '#17171A'
const TEXT_MUTED = '#496189'

const toMoney = (value: unknown) => {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

export type Product = {
  productName: string
  price: number
  quantity: number
  discount?: number
  taxRate?: number
  hsnCode?: string
  sku?: string
}

export type B2CFormData = {
  shipmentScope?: ShipmentScope
  buyerName: string
  buyerPhone: string
  buyerEmail: string
  address: string
  addressLocality?: string
  pincode: string
  city: string
  state: string
  country: string
  products: Product[]
  weight: number
  length: number
  breadth: number
  height: number
  orderId: string
  orderDate: string
  orderType: 'prepaid' | 'cod'
  courierPartner: string
  shippingCharges?: number
  transactionFee?: number
  isRtoSame?: boolean
  giftWrap?: number
  discount?: number
  prepaidAmount?: number
  courierCod?: number
  otherCharges?: number
  forwardCharges?: number
  courierCost?: number | null // Estimated courier cost from serviceability (what platform pays courier)

  rtoLocationPincode?: string
  rtoLocationName?: string
  pickupCity?: string
  pickupState?: string
  rtoCity?: string
  rtoState?: string
  rtoLocationPOCName?: string
  rtoLocationPOCPhone?: string
  rtoAddress?: string
  pickupLocationPOCPhone?: string
  pickupLocationId?: string
  pickupLocationPincode?: string
  pickupLocationName?: string
  integrationType?:
    | 'delhivery'
    | 'ekart'
    | 'shadowfax'
    | 'xpressbees'
    | 'amazon'
    | 'indiapost'
    | 'velocity'
    | 'icarry'
    | 'icl'
    | 'expressfly'
  pickupAddress?: string
  pickupLocationPOCName?: string
  courierPartnerId: string
  courierOptionKey?: string
  amazonRequestToken?: string | null
  amazonRateId?: string | null
  amazonServiceId?: string | null
  amazonCarrierId?: string | null
  expressflyOrderId?: string | null
  expressflyTempRateId?: string | null
  expressflyLogisticId?: string | null
  expressflyApiName?: string | null
  shadowfaxForwardMode?: 'marketplace' | 'warehouse'
  shadowfaxServiceMode?: 'regular' | 'surface'
  selectedMaxSlabWeight?: number | null
  orderAmount: number
  pickupDate: string
  pickupTime: string
  chargeableWeight?: number | null
  volumetricWeight?: number | null
  slabs?: number | null
  zone?: string
  zoneId?: string
  internationalBusinessType?: string
  internationalOriginName?: string
  internationalCourierName?: string
  internationalServiceType?: string
  internationalCsbType?: string
  internationalInvoiceFormat?: string
  internationalProductCode?: string
  internationalCommercial?: boolean
  internationalSelfInvoice?: boolean
  internationalRequiredPerforma?: boolean
  internationalRequiredLabel?: boolean
  iclIsCommercial?: string
  invoiceTerms?: string
  invoiceNumber?: string
  invoiceDate?: string
  exportReason?: string
  shipmentReference?: string
  shipmentContent?: string
  shipmentInstruction?: string
  consigneeContactName?: string
  consigneeTelephone?: string
  consigneeIecNumber?: string
  consigneeDocumentType?: string
  consigneeDocumentNumber?: string
  senderKycDocumentType?: string
  senderKycDocumentNumber?: string
  internationalKycDocumentType?: string
  internationalKycObjectKey?: string
  internationalKycFileName?: string
  internationalKycContentType?: string
  internationalKycSize?: number
  iclDiscount?: string
  iclFreightCharges?: string
  iclInsurance?: string
  iclOtherCharges?: string
  iclSpecifyCharges?: string
  iclGstInvoice?: string
  iclLutIgst?: string
  iclTotalIgst?: string
  iclBankAdCode?: string
  iclBankAccount?: string
  iclBankIfsc?: string
  iclLutNumber?: string
  iclExchangeRate?: string
  iclFirm?: string
  iclNfei?: string
  iclPayOfIgst?: string
  iclECommerce?: string
  iclMeisScheme?: string
  iclManifestIecNumber?: string
}

export default function B2COrderFormSteps({
  onClose,
  shipmentScope = 'domestic',
}: {
  onClose?: () => void
  shipmentScope?: ShipmentScope
}) {
  const createShipmentMutation = useCreateShipment(onClose)
  const saveDraftMutation = useSaveB2COrderDraft(onClose)
  const isInternationalDraft = shipmentScope === 'international'
  const navigate = useNavigate()
  const location = useLocation()
  const [currentStep, setCurrentStep] = useState(0)
  const [internationalPreflightErrors, setInternationalPreflightErrors] = useState<Array<{ field: string; message: string }>>([])
  const steps = ['Order & Delivery', 'Courier Selection']
  const { data: paymentOptions } = usePaymentOptions()

  const defaultPickupSlot = getDefaultPickupSlot()

  // Determine default order type based on enabled payment options
  const getDefaultOrderType = (): 'prepaid' | 'cod' => {
    if (!paymentOptions) return 'prepaid' // Default fallback
    if (paymentOptions.codEnabled) return 'cod'
    if (paymentOptions.prepaidEnabled) return 'prepaid'
    return 'prepaid' // Final fallback
  }

  const methods = useForm<B2CFormData>({
    defaultValues: {
      products: [{ productName: '', price: 0, quantity: 1, hsnCode: '' }],
      weight: 0,
      length: 0,
      breadth: 0,
      height: 0,
      courierPartnerId: '',
      amazonRequestToken: null,
      amazonRateId: null,
      amazonServiceId: null,
      amazonCarrierId: null,
      expressflyOrderId: null,
      expressflyTempRateId: null,
      expressflyLogisticId: null,
      expressflyApiName: null,
      pickupDate: defaultPickupSlot.pickupDate,
      pickupTime: defaultPickupSlot.pickupTime,
      orderType: shipmentScope === 'international' ? 'prepaid' : getDefaultOrderType(),
      selectedMaxSlabWeight: null,
      country: shipmentScope === 'domestic' ? 'India' : '',
      internationalCourierName: '',
      internationalServiceType: '',
      // Preserve the actual international order category. The backend will
      // validate the selected category; it must not be silently converted to
      // commercial B2B/CSB-V just because FedEx is selected.
      shipmentScope,
      internationalBusinessType: undefined,
      internationalOriginName: '',
      internationalCommercial: false,
      // ICL dashboard labels are not API enums until verified.  Do not hide a
      // provider mapping behind a CSB/PDF default.
      internationalCsbType: '',
      internationalInvoiceFormat: '',
      internationalProductCode: '',
      internationalRequiredPerforma: undefined,
      internationalRequiredLabel: true,
      iclIsCommercial: '',
      invoiceTerms: '',
      exportReason: '',
    },
  })

  const {
    control,
    watch,
    setValue,
    getValues,
    reset,
    handleSubmit,
    trigger,
    register,
    formState: { errors },
  } = methods
  const { fields, append, remove } = useFieldArray({ control, name: 'products' })

  const shippingCharges = Number(watch('shippingCharges') || 0)
  const transactionFee = Number(watch('transactionFee') || 0)
  const giftWrap = Number(watch('giftWrap') || 0)
  const discount = Number(watch('discount') || 0)
  const prepaidAmount = Number(watch('prepaidAmount') || 0)
  const orderType = watch('orderType') || getDefaultOrderType()
  const cloneState = location.state as
    | {
        cloneOrder?: Partial<B2CFormData>
        cloneMode?: 'clone' | 'reship'
        sourceOrderNumber?: string
        editDraftOrderId?: string
        editDraftOrder?: Record<string, any>
      }
    | null
  const editDraftOrderId = cloneState?.editDraftOrderId
  const editDraftOrder = cloneState?.editDraftOrder
  const isEditingDraft = Boolean(editDraftOrderId && editDraftOrder)

  useEffect(() => {
    if (shipmentScope === 'domestic') {
      setValue('country', 'India', { shouldValidate: true })
      return
    }
    if (getValues('country') === 'India') {
      setValue('country', '', { shouldValidate: false })
    }
    setValue('orderType', 'prepaid', { shouldValidate: true })
  }, [getValues, setValue, shipmentScope])

  useEffect(() => {
    if (editDraftOrderId && editDraftOrder) {
      reset({
        ...getValues(),
        ...buildB2CDraftFormValues(editDraftOrder),
        shipmentScope,
      })
      return
    }
    if (!cloneState?.cloneOrder) return
    reset({
      products: [{ productName: '', price: 0, quantity: 1, hsnCode: '' }],
      weight: 0,
      length: 0,
      breadth: 0,
      height: 0,
      courierPartner: '',
      courierPartnerId: '',
      courierOptionKey: '',
      amazonRequestToken: null,
      amazonRateId: null,
      amazonServiceId: null,
      amazonCarrierId: null,
      expressflyOrderId: null,
      expressflyTempRateId: null,
      expressflyLogisticId: null,
      expressflyApiName: null,
      pickupDate: defaultPickupSlot.pickupDate,
      pickupTime: defaultPickupSlot.pickupTime,
      selectedMaxSlabWeight: null,
      ...cloneState.cloneOrder,
        shipmentScope,
      orderType:
        shipmentScope === 'international'
          ? 'prepaid'
          : cloneState.cloneOrder.orderType || getDefaultOrderType(),
      country:
        shipmentScope === 'domestic' ? 'India' : cloneState.cloneOrder.country || '',
      orderId: `ORD-${Date.now()}`,
      orderDate: new Date().toISOString().slice(0, 10),
    })
  }, [cloneState?.cloneOrder, editDraftOrderId, editDraftOrder, defaultPickupSlot.pickupDate, defaultPickupSlot.pickupTime, getValues, reset, shipmentScope])

  // Ensure orderType is valid based on payment options
  useEffect(() => {
    if (paymentOptions && orderType) {
      if (shipmentScope === 'international') {
        if (orderType !== 'prepaid') setValue('orderType', 'prepaid')
        return
      }
      const isCurrentTypeEnabled =
        (orderType === 'cod' && paymentOptions.codEnabled) ||
        (orderType === 'prepaid' && paymentOptions.prepaidEnabled)

      if (!isCurrentTypeEnabled) {
        const newOrderType = paymentOptions.codEnabled
          ? 'cod'
          : paymentOptions.prepaidEnabled
            ? 'prepaid'
            : 'prepaid'
        setValue('orderType', newOrderType)
      }
    }
  }, [paymentOptions, orderType, setValue, shipmentScope])

  const subtotal = fields.reduce(
    (sum, _, idx) =>
      sum +
      Math.max(
        0,
        toMoney(watch(`products.${idx}.price`)) *
          Math.max(1, toMoney(watch(`products.${idx}.quantity`))) -
          toMoney(watch(`products.${idx}.discount`)),
      ),
    0,
  )
  const productTax = fields.reduce((sum, _, idx) => {
    const lineTaxable = Math.max(
      0,
      toMoney(watch(`products.${idx}.price`)) *
        Math.max(1, toMoney(watch(`products.${idx}.quantity`))) -
        toMoney(watch(`products.${idx}.discount`)),
    )
    return sum + lineTaxable * (Math.max(0, toMoney(watch(`products.${idx}.taxRate`))) / 100)
  }, 0)
  const productTotalWithTax = subtotal + productTax

  // Calculate total order value (customer-facing)
  // Includes: subtotal + item tax + shipping + transaction_fee + gift_wrap - discount
  const totalOrderValue = productTotalWithTax + shippingCharges + transactionFee + giftWrap - discount
  const effectivePrepaidAmount =
    orderType === 'prepaid' ? Math.max(totalOrderValue, 0) : prepaidAmount
  const totalCollectable =
    orderType === 'cod' ? Math.max(totalOrderValue - prepaidAmount, 0) : 0
  // Prepaid shipments still need their invoice value for rate lookup and booking.
  const courierOrderAmount =
    orderType === 'cod' ? totalCollectable : Math.max(totalOrderValue, 0)

  useEffect(() => {
    setValue('courierPartner', '')
    setValue('courierPartnerId', '')
    setValue('courierOptionKey', '')
    setValue('amazonRequestToken', null)
    setValue('amazonRateId', null)
    setValue('amazonServiceId', null)
    setValue('amazonCarrierId', null)
    setValue('expressflyOrderId', null)
    setValue('expressflyTempRateId', null)
    setValue('expressflyLogisticId', null)
    setValue('expressflyApiName', null)
    setValue('selectedMaxSlabWeight', null)
    setValue('courierCod', 0)
    setValue('forwardCharges', 0)
    setValue('otherCharges', 0)
    setValue('courierCost', null)
    setValue('integrationType', undefined)
    setValue('shadowfaxForwardMode', undefined)
    setValue('shadowfaxServiceMode', undefined)
    setValue('zone', '')
    setValue('zoneId', '')
    setValue('chargeableWeight', null)
    setValue('volumetricWeight', null)
    setValue('slabs', null)
  }, [setValue])

  const saveDraft = async () => {
    const productFields = fields.flatMap((_, idx) =>
      ['productName', 'price', 'quantity', 'hsnCode'].map(
        (key) => `products.${idx}.${key}` as keyof B2CFormData,
      ),
    )
    const draftFields: (keyof B2CFormData)[] = [
      'orderId',
      'orderDate',
      'buyerName',
      'buyerPhone',
      'address',
      'pincode',
      'city',
      'state',
      'country',
      'orderType',
      ...productFields,
      'weight',
      'length',
      'breadth',
      'height',
    ]

    if (!(await trigger(draftFields))) return

    const data = getValues()
    const currentScope = data.shipmentScope || shipmentScope
    if (currentScope === 'international' && !['C2C', 'B2C', 'B2B'].includes(String(data.internationalBusinessType || '').trim().toUpperCase())) {
      toast.open({ message: 'Select the international business type before saving the draft.', severity: 'error' })
      return
    }
    const normalizedOrderId = String(data.orderId || '').trim()
    if (!normalizedOrderId) {
      methods.setError('orderId', { type: 'manual', message: 'Order ID is required' })
      return
    }

    const payload: CreateShipmentParams = {
      order_number: normalizedOrderId,
      shipment_scope: currentScope,
      payment_type: data.orderType,
      order_amount: productTotalWithTax,
      order_date: data.orderDate,
      package_weight: Number(data.weight),
      package_length: Number(data.length),
      package_breadth: Number(data.breadth),
      package_height: Number(data.height),
      shipping_charges: Number(data.shippingCharges ?? 0),
      freight_charges: 0,
      courier_cost: undefined,
      prepaid_amount:
        data.orderType === 'prepaid' ? Math.max(totalOrderValue, 0) : data.prepaidAmount,
      cod_charges: 0,
      other_charges: 0,
      transaction_fee: Number(data.transactionFee ?? 0),
      gift_wrap: Number(data.giftWrap ?? 0),
      discount: Number(data.discount ?? 0),
      is_rto_different: data.isRtoSame ? 'no' : 'yes',
      consignee: {
        name: data.buyerName,
        address: data.address,
        address_line_1: data.address,
        locality: data.addressLocality || undefined,
        city: data.city,
        state: data.state,
        pincode: data.pincode,
        email: data.buyerEmail,
        phone: data.buyerPhone,
        country: data.country,
      },
      pickup_location_id: data.pickupLocationId,
      pickup: {
        warehouse_name: data.pickupLocationName ?? '',
        address: data.pickupAddress ?? '',
        name: data.pickupLocationPOCName ?? '',
        phone: data.pickupLocationPOCPhone ?? '',
        city: data.pickupCity ?? '',
        state: data.pickupState ?? '',
        pincode: data.pickupLocationPincode ?? '',
        kyc_document_type: data.senderKycDocumentType,
        kyc_document_number: data.senderKycDocumentNumber,
        pickup_date: data.pickupDate,
        pickup_time: data.pickupTime,
      },
      ...(!data.isRtoSame && {
        rto: {
          warehouse_name: data.rtoLocationName ?? '',
          address: data.rtoAddress ?? '',
          name: data.rtoLocationPOCName ?? '',
          phone: data.rtoLocationPOCPhone ?? '',
          city: data.rtoCity ?? '',
          state: data.rtoState ?? '',
          pincode: data.rtoLocationPincode ?? '',
        },
      }),
      order_items: data.products.map((product) => ({
        name: product.productName,
        sku: product.sku ?? 'NA',
        qty: product.quantity,
        price: product.price,
        hsn: product.hsnCode ?? '',
        discount: product.discount ?? 0,
        tax_rate: product.taxRate ?? 0,
      })),
      pickup_date: data.pickupDate,
      pickup_time: data.pickupTime,
      international_business_type: currentScope === 'international' ? data.internationalBusinessType as
        | 'C2C'
        | 'B2C'
        | 'B2B' : undefined,
      international_origin_name: data.internationalOriginName,
      international_courier_name: data.internationalCourierName,
      international_commercial: currentScope === 'international' ? data.internationalBusinessType === 'B2B' : undefined,
      international_service_type: data.internationalServiceType,
      international_csb_type: data.internationalCsbType,
      international_invoice_format: data.internationalInvoiceFormat,
      international_product_code: data.internationalProductCode,
      invoice_terms: data.invoiceTerms,
      invoice_number: data.invoiceNumber,
      invoice_date: data.invoiceDate,
      export_reason: data.exportReason,
      international_form_details: serializeInternationalFormDetails(data),
    }

    saveDraftMutation.mutate({ data: payload, orderId: editDraftOrderId }, {
      onSuccess: () => {
        if (location.pathname === '/orders/create') {
          navigate('/orders/list?status=draft')
        }
      },
    })
  }

  const onSubmit = async (data: B2CFormData) => {
    try {
      if ((data.shipmentScope || shipmentScope) === 'international') {
        const internationalErrors = validateInternationalBookingForm(data as unknown as Record<string, unknown>)
        if (internationalErrors.length) {
          setInternationalPreflightErrors(internationalErrors)
          internationalErrors.forEach(({ field, message }) => {
            methods.setError(field as keyof B2CFormData, { type: 'manual', message })
          })
          // Booking errors refer to controls on the first step. Return there
          // so the seller can correct the actual field instead of being left
          // on the courier step with only a toast.
          setCurrentStep(0)
          window.setTimeout(() => {
            const field = document.getElementsByName(internationalErrors[0].field)[0] as HTMLElement | undefined
            field?.scrollIntoView({ behavior: 'smooth', block: 'center' })
            field?.focus({ preventScroll: true })
          }, 0)
          toast.open({ message: internationalErrors[0].message, severity: 'error' })
          return
        }
        setInternationalPreflightErrors([])
      }
      const normalizedOrderId = data.orderId.trim()

      if (!normalizedOrderId) {
        methods.setError('orderId', {
          type: 'manual',
          message: 'Order ID is required',
        })
        return
      }

      if (!data.courierPartnerId) {
        methods.setError('courierPartnerId', {
          type: 'manual',
          message: 'Please select a courier partner',
        })
        return
      }

      let amazonRequestToken = data.amazonRequestToken ?? undefined
      let amazonRateId = data.amazonRateId ?? undefined
      let amazonServiceId = data.amazonServiceId ?? undefined
      let amazonCarrierId = data.amazonCarrierId ?? undefined
      const shipmentPaymentType = data.orderType
      const packageWeightForBooking = data.weight

      if (data.integrationType === 'amazon' && (!amazonRequestToken || !amazonRateId)) {
        try {
          const refreshedCouriers = await fetchAvailableCouriers({
            origin: data.pickupLocationPincode,
            destination: data.pincode,
            pickupId: data.pickupLocationId,
            pickupName: data.pickupLocationName,
            pickupPhone: data.pickupLocationPOCPhone,
            pickupAddress: data.pickupAddress,
            pickupCity: data.pickupCity,
            pickupState: data.pickupState,
            deliveryName: data.buyerName,
            deliveryPhone: data.buyerPhone,
            deliveryAddress: data.address,
            deliveryCity: data.city,
            deliveryState: data.state,
            payment_type: shipmentPaymentType,
            order_amount: courierOrderAmount,
            cod: shipmentPaymentType === 'cod' ? 1 : 0,
            weight: data.weight,
            length: data.length,
            breadth: data.breadth,
            height: data.height,
            shipment_type: 'b2c',
            context: 'shipment_courier_selection',
          })

          const selectedCourierOptionKey = String(data.courierOptionKey ?? '')
          const selectedCourierId = String(data.courierPartnerId ?? '')
          const refreshedAmazonCourier = refreshedCouriers.find((courier) => {
            const isAmazon = String(courier?.integration_type || '')
              .trim()
              .toLowerCase() === 'amazon'
            if (!isAmazon || !courier?.amazon_request_token || !courier?.amazon_rate_id) {
              return false
            }

            const courierOptionKey = String(
              courier?.courier_option_key ?? courier?.id ?? courier?.courier_id ?? '',
            )
            return selectedCourierOptionKey
              ? courierOptionKey === selectedCourierOptionKey
              : String(courier?.id ?? courier?.courier_id ?? '') === selectedCourierId
          })

          if (refreshedAmazonCourier) {
            amazonRequestToken = refreshedAmazonCourier.amazon_request_token
            amazonRateId = refreshedAmazonCourier.amazon_rate_id
            amazonServiceId = refreshedAmazonCourier.amazon_service_id ?? amazonServiceId
            amazonCarrierId = refreshedAmazonCourier.amazon_carrier_id ?? amazonCarrierId

            setValue('amazonRequestToken', amazonRequestToken)
            setValue('amazonRateId', amazonRateId)
            setValue('amazonServiceId', amazonServiceId ?? null)
            setValue('amazonCarrierId', amazonCarrierId ?? null)
          }
        } catch (error) {
          console.error('Failed to refresh Amazon rate token before booking:', error)
        }

        if (!amazonRequestToken || !amazonRateId) {
          console.warn(
            'Amazon booking is continuing without a freshly refreshed live token pair; backend recovery will be used if available.',
          )
          toast.open({
            message:
              'Amazon live rate could not be refreshed right now. Continuing with the selected courier.',
            severity: 'warning',
          })
        }
      }

      const payload: CreateShipmentParams = {
        order_number: normalizedOrderId,
        shipment_scope: data.shipmentScope || shipmentScope,
        payment_type: shipmentPaymentType,
        order_amount: productTotalWithTax,
        order_date: data?.orderDate,
        package_weight: packageWeightForBooking,
        package_length: data.length,
        cod_charges: shipmentPaymentType === 'cod' ? data?.courierCod : 0,
        package_breadth: data.breadth,
        package_height: data.height,
        shipping_charges: Number(data?.shippingCharges ?? 0), // What seller charges customer
        freight_charges: Number(data?.forwardCharges ?? 0), // What platform charges seller (based on rate card)
        courier_cost: data?.courierCost ? Number(data.courierCost) : undefined, // Estimated courier cost from serviceability (what platform pays courier)
        prepaid_amount:
          shipmentPaymentType === 'prepaid'
            ? Math.max(totalOrderValue, 0)
            : data?.prepaidAmount,
        is_rto_different: data?.isRtoSame ? 'no' : 'yes',
        discount: data.discount ?? 0,
        integration_type: data?.integrationType,
        transaction_fee: data?.transactionFee,
        gift_wrap: data?.giftWrap,
        consignee: {
          name: data.buyerName,
          address: data.address,
          address_line_1: data.address,
          locality: data.addressLocality || undefined,
          city: data.city,
          state: data.state,
          pincode: data.pincode,
          email: data?.buyerEmail,
          phone: data.buyerPhone,
          country: data.country,
        },
        pickup_location_id: data.pickupLocationId,
        pickup: {
          warehouse_name: data?.pickupLocationName ?? '',
          address: data?.pickupAddress ?? '',
          name: data?.pickupLocationPOCName ?? '',
          phone: data?.pickupLocationPOCPhone ?? '',
          city: data?.pickupCity ?? '',
          state: data?.pickupState ?? '',
          pincode: data.pickupLocationPincode ?? data.pincode,
          kyc_document_type: data.senderKycDocumentType,
          kyc_document_number: data.senderKycDocumentNumber,
          pickup_date: data.pickupDate,
          pickup_time: data.pickupTime,
        },
        ...(!data?.isRtoSame && {
          rto: {
            warehouse_name: data?.rtoLocationName ?? '',
            address: data?.rtoAddress ?? '',
            name: data?.rtoLocationPOCName ?? '',
            phone: data?.rtoLocationPOCPhone ?? '',
            city: data?.rtoCity ?? '',
            state: data?.rtoState ?? '',
            pincode: data?.rtoLocationPincode ?? '',
          },
        }),
        order_items: data.products.map((p) => ({
          name: p.productName,
          sku: p.sku ?? 'NA',
          qty: p.quantity,
          price: p.price,
          hsn: p.hsnCode ?? '',
          discount: p.discount ?? 0,
          tax_rate: p.taxRate ?? 0,
        })),
        courier_id: Number(data.courierPartnerId),
        courier_partner: (data.shipmentScope || shipmentScope) === 'international'
          ? (data.internationalCourierName || data.courierPartner)
          : data.courierPartner,
        courier_option_key: data.courierOptionKey,
        international_business_type: (data.shipmentScope || shipmentScope) === 'international' ? data.internationalBusinessType as
          | 'C2C'
          | 'B2C'
          | 'B2B' : undefined,
        international_origin_name: data.internationalOriginName,
        international_courier_name: data.internationalCourierName,
        international_commercial: (data.shipmentScope || shipmentScope) === 'international' ? data.internationalBusinessType === 'B2B' : undefined,
        international_service_type: data.internationalServiceType,
        international_csb_type: data.internationalCsbType,
        international_invoice_format: data.internationalInvoiceFormat,
        international_product_code: data.internationalProductCode,
        invoice_terms: data.invoiceTerms,
        invoice_number: data.invoiceNumber,
        invoice_date: data.invoiceDate,
        export_reason: data.exportReason,
        international_form_details: serializeInternationalFormDetails(data),
        amazon_request_token: amazonRequestToken,
        amazon_rate_id: amazonRateId,
        amazon_service_id: amazonServiceId,
        amazon_carrier_id: amazonCarrierId,
        expressfly_order_id: data.expressflyOrderId ?? undefined,
        expressfly_temp_rate_id: data.expressflyTempRateId ?? undefined,
        expressfly_logistic_id: data.expressflyLogisticId ?? undefined,
        expressfly_api_name: data.expressflyApiName ?? undefined,
        shadowfax_forward_mode: data.shadowfaxForwardMode,
        shadowfax_service_mode: data.shadowfaxServiceMode,
        selected_max_slab_weight:
          data.selectedMaxSlabWeight !== undefined && data.selectedMaxSlabWeight !== null
            ? Number(data.selectedMaxSlabWeight)
            : undefined,
        pickup_date: data.pickupDate,
        pickup_time: data.pickupTime,
        delivery_location: data.zone,
        zone_id: data.zoneId,
        chargedWeight: data.chargeableWeight ?? undefined,
        volumetricWeight: data.volumetricWeight ?? undefined,
      }
      createShipmentMutation.mutate(payload, {
        onSuccess: () => {
          if (location.pathname === '/orders/create') {
            navigate('/orders/list')
          }
        },
      })
    } catch (error) {
      console.error('Error submitting B2C order:', error)
    }
  }

  const validateStep = async () => {
    if (currentStep === 0) {
      const productFields = fields.flatMap((_, idx) =>
        ['productName', 'price', 'quantity', 'hsnCode'].map(
          (key) => `products.${idx}.${key}` as keyof B2CFormData,
        ),
      )

      const step1Fields: (keyof B2CFormData)[] = [
        'buyerName',
        'buyerPhone',
        'address',
        'pincode',
        'orderType',
        'city',
        'state',
        'country',
        ...productFields,
        'weight',
        'length',
        'breadth',
        'height',
      ]
      if (shipmentScope === 'international') {
        step1Fields.push('internationalCourierName')
      }

      const baseValid = await trigger(step1Fields)
      if (!baseValid) return false
      if (shipmentScope === 'international' && !['C2C', 'B2C', 'B2B'].includes(String(watch('internationalBusinessType') || '').trim().toUpperCase())) {
        toast.open({ message: 'Select C2C, B2C or B2B before continuing with this international shipment.', severity: 'error' })
        return false
      }

      const pincode = watch('pincode')

      try {
        if (watch('country') !== 'India') return true
        const resp = await fetchLocations({ pincode })
        const serviceable = Array.isArray(resp?.data) ? resp.data.length > 0 : !!resp?.data

        if (!serviceable) {
          methods.setError('pincode', {
            type: 'manual',
            message: 'Destination pincode not serviceable by any courier',
          })
          return false
        }
      } catch (error) {
        console.log('error', error)
      }

      return true
    }

    if (currentStep === 1) {
      return await trigger(['courierPartnerId'])
    }

    return true
  }

  const nextStep = async () => {
    const valid = await validateStep()
    if (valid) setCurrentStep((prev) => Math.min(prev + 1, 1))
  }
  const prevStep = () => setCurrentStep((prev) => Math.max(prev - 1, 0))

  useEffect(() => {
    setValue('orderAmount', courierOrderAmount, { shouldValidate: true })
  }, [courierOrderAmount, setValue])

  useEffect(() => {
    register('courierPartnerId', {
      required: 'Please select a courier partner',
    })
    register('amazonRequestToken')
    register('expressflyOrderId')
    register('expressflyTempRateId')
    register('expressflyLogisticId')
    register('expressflyApiName')
    register('amazonRateId')
    register('amazonServiceId')
    register('amazonCarrierId')
  }, [register])

  const compactChargeFieldSx = {
    '& .MuiInputBase-root': {
      minHeight: 34,
      fontSize: '0.82rem',
    },
    '& .MuiInputBase-input': {
      py: 0.55,
    },
    '& .MuiInputLabel-root': {
      fontSize: '0.78rem',
    },
  }

  return (
    <FormProvider {...methods}>
      <Stack
        gap={0.75}
        sx={{
          height: '100%',
          position: 'relative',
          p: { xs: 0.45, sm: 0.55, md: 0.65 },
          borderRadius: 2,
          border: `1px solid ${alpha(ACCENT, 0.14)}`,
          background: '#ffffff',
          boxShadow: `0 12px 30px ${alpha(ACCENT, 0.08)}`,
        }}
      >
        {isEditingDraft ? (
          <Alert severity="info" sx={{ borderRadius: 2, py: 0.5 }}>
            Editing draft {cloneState?.editDraftOrder?.order_number || ''}. Save changes to update this same order; confirmed or booked shipments cannot be edited here.
          </Alert>
        ) : cloneState?.cloneOrder ? (
          <Alert
            severity={cloneState.cloneMode === 'reship' ? 'warning' : 'info'}
            sx={{ borderRadius: 2, py: 0.5 }}
          >
            {cloneState.cloneMode === 'reship'
              ? `Reshipping ${cloneState.sourceOrderNumber || 'the selected order'}. Select a courier and book a fresh shipment.`
              : `Cloning ${cloneState.sourceOrderNumber || 'the selected order'}. Review the copied details before booking.`}
          </Alert>
        ) : null}
        {internationalPreflightErrors.length > 0 && (
          <Alert severity="error" sx={{ borderRadius: 2, py: 0.5 }}>
            <Typography component="div" fontWeight={700}>Complete these international booking requirements:</Typography>
            <Box component="ul" sx={{ my: 0.5, pl: 2.5 }}>
              {internationalPreflightErrors.map((item, index) => <li key={`${item.field}-${index}`}>{item.message}</li>)}
            </Box>
          </Alert>
        )}
        <Stack direction="row" sx={{ flex: 1, minHeight: 0, gap: 0 }}>
          {/* Main Form Content */}
          <Box
            component="form"
            onSubmit={(e) => e.preventDefault()}
            sx={{
              flex: 1,
              overflowY: 'auto',
              p: { xs: 0.1, sm: 0.2, md: 0.3 },
              pr: { xs: 0.4, sm: 0.65, md: 0.8 },
              minHeight: 0,
              '&::-webkit-scrollbar': {
                width: '8px',
              },
              '&::-webkit-scrollbar-thumb': {
                backgroundColor: alpha(ACCENT, 0.35),
                borderRadius: '999px',
              },
              '&::-webkit-scrollbar-track': {
                backgroundColor: alpha(ACCENT, 0.08),
                borderRadius: '999px',
              },
            }}
          >
            {/* Step content */}
            {currentStep === 0 && (
              <Stack gap={0.75} mb={0.75}>
                {shipmentScope === 'international' ? (
                  <InternationalOrderLayout
                    control={control}
                    fields={fields}
                    append={append}
                    remove={remove}
                    subtotal={subtotal}
                    productTax={productTax}
                    totalOrderValue={totalOrderValue}
                  />
                ) : (
                  <>
                {/* Order Information */}
                <Box>
                  <Stack direction="row" alignItems="center" gap={0.6} sx={{ mb: 0.4 }}>
                    <FaBox size={14} color={ACCENT} />
                    <Typography
                      variant="h6"
                      fontWeight={800}
                      sx={{ color: TEXT_PRIMARY, fontSize: '0.86rem' }}
                    >
                      Order Information
                    </Typography>
                  </Stack>
                  <Box
                    sx={{
                      px: { xs: 0.75, md: 0.9 },
                      py: 0.65,
                      borderRadius: 2,
                      border: `1px solid ${alpha(ACCENT, 0.1)}`,
                      background: '#f9f9f9',
                    }}
                  >
                    <OrderDetailsForm />
                  </Box>
                </Box>

                {/* Main Content - 2 Column Grid Layout */}
                <Grid container spacing={0.75}>
                  {/* Left Column (8 cols) - Form Fields */}
                  <Grid size={{ xs: 12, xl: 8 }}>
                    <Stack gap={0.75}>
                      {/* Recipient Details */}
                      <Box>
                        <Stack direction="row" alignItems="center" gap={0.6} sx={{ mb: 0.4 }}>
                          <FaUser size={14} color={ACCENT} />
                          <Typography
                            variant="subtitle1"
                            fontWeight={700}
                            sx={{ color: TEXT_PRIMARY, fontSize: '0.84rem' }}
                          >
                            Recipient Details
                          </Typography>
                        </Stack>
                        <Box
                          sx={{
                            px: { xs: 0.75, md: 0.9 },
                            py: 0.65,
                            borderRadius: 2,
                            border: `1px solid ${alpha(ACCENT, 0.1)}`,
                            background: '#f9f9f9',
                          }}
                        >
                          <DeliveryDetailsForm shipmentScope={shipmentScope} />
                        </Box>
                      </Box>

                      {/* Shipment Details */}
                      <Box>
                        <Stack direction="row" alignItems="center" gap={0.6} sx={{ mb: 0.4 }}>
                          <FaBox size={14} color={ACCENT} />
                          <Typography
                            variant="subtitle1"
                            fontWeight={700}
                            sx={{ color: TEXT_PRIMARY, fontSize: '0.84rem' }}
                          >
                            Shipment Details
                          </Typography>
                        </Stack>
                        <Box
                          sx={{
                            px: { xs: 0.75, md: 0.9 },
                            py: 0.65,
                            borderRadius: 2,
                            border: `1px solid ${alpha(ACCENT, 0.1)}`,
                            background: '#f9f9f9',
                          }}
                        >
                          <Stack spacing={0.7}>
                            <Box>
                              <Typography
                                variant="body2"
                                fontWeight={700}
                                sx={{
                                  color: TEXT_MUTED,
                                  mb: 0.45,
                                  display: 'block',
                                  fontSize: '0.74rem',
                                }}
                              >
                                Products
                              </Typography>
                              <PackageDetailsForm
                                append={append}
                                control={control}
                                fields={fields}
                                remove={remove}
                              />
                            </Box>
                            <Box>
                              <Typography
                                variant="body2"
                                fontWeight={700}
                                sx={{
                                  color: TEXT_MUTED,
                                  mb: 0.45,
                                  display: 'block',
                                  fontSize: '0.74rem',
                                }}
                              >
                                Package Details
                              </Typography>
                              <PackageDimensionsForm />
                            </Box>
                          </Stack>
                        </Box>
                      </Box>
                    </Stack>
                  </Grid>

                  {/* Right Column (4 cols) - Order Summary */}
                  <Grid size={{ xs: 12, xl: 4 }}>
                    <Stack gap={0.75} sx={{ position: { xl: 'sticky' }, top: 4 }}>
                      <Box>
                        <Stack direction="row" alignItems="center" gap={0.6} sx={{ mb: 0.4 }}>
                          <BiRupee size={14} color={ACCENT} />
                          <Typography
                            variant="subtitle1"
                            fontWeight={700}
                            sx={{ color: TEXT_PRIMARY, fontSize: '0.84rem' }}
                          >
                            Order Summary
                          </Typography>
                        </Stack>

                        {/* Charges Section */}
                        <Paper
                          sx={{
                            p: 1,
                            borderRadius: 2,
                            border: `1px solid ${alpha(ACCENT, 0.1)}`,
                            background: '#ffffff',
                            mb: 0.75,
                          }}
                        >
                          <Typography
                            variant="caption"
                            sx={{
                              color: TEXT_MUTED,
                              fontWeight: 700,
                              textTransform: 'uppercase',
                              fontSize: '0.68rem',
                              display: 'block',
                              mb: 0.7,
                            }}
                          >
                            Additional Charges
                          </Typography>
                          <Grid container spacing={0.65}>
                            <Grid size={{ xs: 12, sm: 6 }}>
                              <Controller
                                name="shippingCharges"
                                control={control}
                                render={({ field }) => (
                                  <TextField
                                    {...field}
                                    fullWidth
                                    type="number"
                                    label="Shipping Charge"
                                    size="small"
                                    variant="outlined"
                                    InputProps={{
                                      startAdornment: (
                                        <BiRupee
                                          size={14}
                                          color={ACCENT}
                                          style={{ marginRight: 8 }}
                                        />
                                      ),
                                    }}
                                    sx={compactChargeFieldSx}
                                  />
                                )}
                              />
                            </Grid>

                            <Grid size={{ xs: 12, sm: 6 }}>
                              <Controller
                                name="transactionFee"
                                control={control}
                                render={({ field }) => (
                                  <TextField
                                    {...field}
                                    fullWidth
                                    type="number"
                                    label="Transaction Fee"
                                    size="small"
                                    variant="outlined"
                                    InputProps={{
                                      startAdornment: (
                                        <BiRupee
                                          size={14}
                                          color={ACCENT}
                                          style={{ marginRight: 8 }}
                                        />
                                      ),
                                    }}
                                    sx={compactChargeFieldSx}
                                  />
                                )}
                              />
                            </Grid>

                            <Grid size={{ xs: 12, sm: 6 }}>
                              <Controller
                                name="discount"
                              control={control}
                              render={({ field }) => (
                                <TextField
                                  {...field}
                                  fullWidth
                                  type="number"
                                  label="Discount"
                                  size="small"
                                  variant="outlined"
                                  InputProps={{
                                    startAdornment: (
                                      <Typography sx={{ color: ACCENT, fontSize: '0.9rem', mr: 1 }}>
                                        -₹
                                      </Typography>
                                    ),
                                  }}
                                  sx={compactChargeFieldSx}
                                />
                              )}
                              />
                            </Grid>

                            <Grid size={{ xs: 12, sm: 6 }}>
                              <Controller
                                name="prepaidAmount"
                              control={control}
                              render={({ field }) => (
                                <TextField
                                  {...field}
                                  value={orderType === 'prepaid' ? effectivePrepaidAmount : field.value}
                                  fullWidth
                                  type="number"
                                  label="Prepaid Amount"
                                  size="small"
                                  variant="outlined"
                                  disabled={orderType === 'prepaid'}
                                  helperText={
                                    orderType === 'prepaid'
                                      ? 'Full order value is already paid'
                                      : 'Amount already received from the buyer'
                                  }
                                  InputProps={{
                                    startAdornment: (
                                      <Typography sx={{ color: ACCENT, fontSize: '0.9rem', mr: 1 }}>
                                        -₹
                                      </Typography>
                                    ),
                                  }}
                                  sx={compactChargeFieldSx}
                                />
                              )}
                              />
                            </Grid>
                          </Grid>
                        </Paper>

                        {/* Summary Section */}
                        <Paper
                          sx={{
                            p: 1,
                            borderRadius: 2,
                            border: `2px solid ${ACCENT}`,
                            background: alpha(ACCENT, 0.04),
                            overflow: 'hidden',
                          }}
                        >
                          <Stack gap={0.65}>
                            <Box sx={{ pb: 0.65, borderBottom: `1px solid ${alpha(ACCENT, 0.2)}` }}>
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="center"
                              >
                                <Typography
                                  variant="body2"
                                  sx={{ color: TEXT_MUTED, fontSize: '0.76rem' }}
                                >
                                  Product Subtotal
                                </Typography>
                                <Typography
                                  variant="body2"
                                  sx={{ color: TEXT_PRIMARY, fontWeight: 600, fontSize: '0.8rem' }}
                                >
                                  ₹{' '}
                                  {subtotal.toLocaleString('en-IN', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </Typography>
                              </Stack>
                            </Box>

                            <Box sx={{ pb: 0.65, borderBottom: `1px solid ${alpha(ACCENT, 0.12)}` }}>
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="center"
                              >
                                <Typography
                                  variant="body2"
                                  sx={{ color: TEXT_MUTED, fontSize: '0.76rem' }}
                                >
                                  Product Tax
                                </Typography>
                                <Typography
                                  variant="body2"
                                  sx={{ color: TEXT_PRIMARY, fontWeight: 600, fontSize: '0.8rem' }}
                                >
                                  Rs{' '}
                                  {productTax.toLocaleString('en-IN', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </Typography>
                              </Stack>
                            </Box>

                            <Box sx={{ pb: 0.65, borderBottom: `1px solid ${alpha(ACCENT, 0.12)}` }}>
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="center"
                              >
                                <Typography
                                  variant="body2"
                                  sx={{ color: TEXT_MUTED, fontSize: '0.76rem' }}
                                >
                                  Shipping Charges
                                </Typography>
                                <Typography
                                  variant="body2"
                                  sx={{ color: TEXT_PRIMARY, fontWeight: 600, fontSize: '0.8rem' }}
                                >
                                  Rs{' '}
                                  {shippingCharges.toLocaleString('en-IN', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </Typography>
                              </Stack>
                            </Box>

                            <Box sx={{ pb: 0.65, borderBottom: `1px solid ${alpha(ACCENT, 0.12)}` }}>
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="center"
                              >
                                <Typography
                                  variant="body2"
                                  sx={{ color: TEXT_MUTED, fontSize: '0.76rem' }}
                                >
                                  Transaction Fee
                                </Typography>
                                <Typography
                                  variant="body2"
                                  sx={{ color: TEXT_PRIMARY, fontWeight: 600, fontSize: '0.8rem' }}
                                >
                                  Rs{' '}
                                  {transactionFee.toLocaleString('en-IN', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </Typography>
                              </Stack>
                            </Box>

                            <Box sx={{ pb: 0.65, borderBottom: `1px solid ${alpha(ACCENT, 0.12)}` }}>
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="center"
                              >
                                <Typography
                                  variant="body2"
                                  sx={{ color: TEXT_MUTED, fontSize: '0.76rem' }}
                                >
                                  Gift Wrap
                                </Typography>
                                <Typography
                                  variant="body2"
                                  sx={{ color: TEXT_PRIMARY, fontWeight: 600, fontSize: '0.8rem' }}
                                >
                                  Rs{' '}
                                  {giftWrap.toLocaleString('en-IN', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </Typography>
                              </Stack>
                            </Box>

                            <Box sx={{ pb: 0.65, borderBottom: `1px solid ${alpha(ACCENT, 0.12)}` }}>
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="center"
                              >
                                <Typography
                                  variant="body2"
                                  sx={{ color: '#B42318', fontSize: '0.76rem' }}
                                >
                                  Discount
                                </Typography>
                                <Typography
                                  variant="body2"
                                  sx={{ color: '#B42318', fontWeight: 600, fontSize: '0.8rem' }}
                                >
                                  -Rs{' '}
                                  {discount.toLocaleString('en-IN', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </Typography>
                              </Stack>
                            </Box>

                            <Box sx={{ pb: 0.65, borderBottom: `1px solid ${alpha(ACCENT, 0.12)}` }}>
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="center"
                              >
                                <Typography
                                  variant="body2"
                                  sx={{ color: '#B42318', fontSize: '0.76rem' }}
                                >
                                  Prepaid Amount
                                </Typography>
                                <Typography
                                  variant="body2"
                                  sx={{ color: '#B42318', fontWeight: 600, fontSize: '0.8rem' }}
                                >
                                  -Rs{' '}
                                  {effectivePrepaidAmount.toLocaleString('en-IN', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </Typography>
                              </Stack>
                            </Box>

                            <Box>
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="center"
                              >
                                <Typography
                                  variant="body2"
                                  sx={{ color: TEXT_MUTED, fontSize: '0.76rem' }}
                                >
                                  Total Order Value
                                </Typography>
                                <Typography
                                  variant="body2"
                                  sx={{ color: TEXT_PRIMARY, fontWeight: 600, fontSize: '0.8rem' }}
                                >
                                  ₹{' '}
                                  {totalOrderValue.toLocaleString('en-IN', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </Typography>
                              </Stack>
                            </Box>

                            <Box
                              sx={{
                                pt: 0.75,
                                mt: 0.25,
                                borderTop: `2px solid ${ACCENT}`,
                                background: alpha(ACCENT, 0.08),
                                px: 1.5,
                                py: 0.75,
                                borderRadius: 1.5,
                                my: -0.5,
                                mx: -0.5,
                              }}
                            >
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="center"
                              >
                                <Typography
                                  variant="body2"
                                  sx={{ color: ACCENT, fontWeight: 800, fontSize: '0.8rem' }}
                                >
                                  Amount Collectable
                                </Typography>
                                <Typography
                                  sx={{ color: ACCENT, fontWeight: 800, fontSize: '0.9rem' }}
                                >
                                  ₹{' '}
                                  {totalCollectable.toLocaleString('en-IN', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </Typography>
                              </Stack>
                            </Box>
                          </Stack>
                        </Paper>

                        <Box sx={{ mt: 0.7 }}>
                          <Stack direction="row" alignItems="center" gap={0.6} sx={{ mb: 0.4 }}>
                            <FaTruck size={14} color={ACCENT} />
                            <Typography
                              variant="subtitle1"
                              fontWeight={700}
                              sx={{ color: TEXT_PRIMARY, fontSize: '0.84rem' }}
                            >
                              Pickup Information
                            </Typography>
                          </Stack>
                          <Box
                            sx={{
                              px: { xs: 0.75, md: 0.9 },
                              py: 0.65,
                              borderRadius: 2,
                              border: `1px solid ${alpha(ACCENT, 0.1)}`,
                              background: '#f9f9f9',
                            }}
                          >
                            <PickupLocationForm compact />
                          </Box>
                        </Box>
                      </Box>
                    </Stack>
                  </Grid>
                </Grid>
                  </>
                )}
              </Stack>
            )}

            {currentStep === 1 && (
              <FormSectionAccordion title="Courier Selection" icon={<FaTruck />} defaultExpanded compact>
                {isInternationalDraft && !isEditingDraft && (
                  <Alert severity="info" sx={{ mb: 2 }}>
                    ICL shipments need an order-specific admin approval before booking. Save this as a draft first; after the admin reviews the shipment mapping and charge, book it from the saved order. This screen only shows a ShipBees rate estimate.
                  </Alert>
                )}
                {errors.courierPartnerId && (
                  <Alert severity="error" sx={{ mb: 2 }}>
                    {errors.courierPartnerId.message as string}
                  </Alert>
                )}
                <SelectCourierForm shipment_type="b2c" />

                {/* Error shown as Alert */}
              </FormSectionAccordion>
            )}

            {/* Sticky footer inside scroll */}
            <Box
              sx={{
                py: 0.45,
                px: { xs: 0.75, sm: 1 },
                background: '#ffffff',
                border: `1px solid ${alpha(ACCENT, 0.16)}`,
                borderRadius: '14px',
                position: 'sticky',
                bottom: 0,
                zIndex: 10,
                mt: 0.65,
                boxShadow: `0 10px 20px ${alpha(ACCENT, 0.08)}`,
              }}
            >
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'stretch', sm: 'center' }}
                gap={1}
              >
                <Typography variant="body2" sx={{ color: TEXT_MUTED, fontWeight: 600 }}>
                  {steps[currentStep]}
                </Typography>
                <Button
                  type="button"
                  variant="outlined"
                  onClick={saveDraft}
                  loading={saveDraftMutation.isPending}
                  disabled={createShipmentMutation.isPending}
                  size="small"
                  sx={{
                    minWidth: { xs: '100%', sm: 130 },
                    borderColor: alpha(ACCENT, 0.45),
                    color: ACCENT,
                    fontWeight: 800,
                    '&:hover': { borderColor: ACCENT, backgroundColor: alpha(ACCENT, 0.07) },
                  }}
                >
                  Save Draft
                </Button>
                {currentStep > 0 && (
                  <Button
                    type="button" // ✅ no accidental submit
                    loading={createShipmentMutation?.isPending}
                    disabled={saveDraftMutation.isPending}
                    variant="outlined"
                    onClick={prevStep}
                    fullWidth={false}
                    size="small"
                    sx={{
                      minWidth: { xs: '100%', sm: 120 },
                      borderColor: alpha(ACCENT, 0.35),
                      color: ACCENT,
                      '&:hover': { borderColor: ACCENT, backgroundColor: alpha(ACCENT, 0.07) },
                    }}
                  >
                    Back
                  </Button>
                )}
                {currentStep < 1 ? (
                  <Button
                    type="button" // ✅ no accidental submit
                    variant="contained"
                    onClick={isEditingDraft ? saveDraft : nextStep}
                    disabled={saveDraftMutation.isPending || createShipmentMutation.isPending}
                    size="small"
                    sx={{
                      minWidth: { xs: '100%', sm: 130 },
                      fontWeight: 700,
                      background: ACCENT,
                    }}
                  >
                    {isEditingDraft ? 'Save Changes' : 'Next'}
                  </Button>
                ) : (
                  <Button
                    type="button" // ✅ prevent browser reload
                    variant="contained"
                    color="primary"
                    onClick={isEditingDraft || isInternationalDraft ? saveDraft : handleSubmit(onSubmit)} // ICL booking must start from an approved saved draft.
                    loading={createShipmentMutation?.isPending}
                    disabled={saveDraftMutation.isPending}
                    size="small"
                    sx={{
                      minWidth: { xs: '100%', sm: 210 },
                      fontWeight: 800,
                      background: ACCENT,
                    }}
                  >
                    {isEditingDraft ? 'Save Changes' : isInternationalDraft ? 'Save Draft for Approval' : 'Create & Book Order'}
                  </Button>
                )}
              </Stack>
            </Box>
          </Box>
        </Stack>
      </Stack>
    </FormProvider>
  )
}
