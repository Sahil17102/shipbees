import {
  Alert,
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Button,
  Chip,
  Grid,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
  alpha,
} from '@mui/material'
import type {
  Control,
  FieldArrayWithId,
  UseFieldArrayAppend,
  UseFieldArrayRemove,
} from 'react-hook-form'
import { Controller, useFormContext } from 'react-hook-form'
import { useEffect, useState, type ChangeEvent } from 'react'
import { FaChevronDown, FaFileInvoice, FaGlobeAsia, FaMapMarkerAlt } from 'react-icons/fa'
import {
  getInternationalCourierCatalog,
  type InternationalCourierCatalogItem,
} from '../../../api/internationalRates'
import { SHIPPING_COUNTRIES } from '../../../constants/internationalCountries'
import { uploadInternationalKycDocument } from '../../../api/upload.api'
import {
  ICL_BUSINESS_TYPES,
  ICL_CONSIGNEE_DOCUMENTS,
  ICL_CSB_TYPES,
  ICL_GIFT_VALUES,
  ICL_KYC_DOCUMENT_TYPES,
  isIclBookingCombinationSupported,
  ICL_REPORT_TEMPLATES,
  ICL_SHIPPER_DOCUMENTS,
} from '../../../utils/internationalBookingForm'
import OrderDetailsForm from '../OrderDetailsForm'
import PickupLocationForm from '../PickupLocationForm'
import PackageDetailsForm from './PackageDetailsForm'
import PackageDimensionsForm from './PackageDimensionsForm'
import type { B2CFormData } from './B2COrderForm'

const NAVY = '#1d3154'
const ACCENT = '#6B50F6'
const BORDER = '#d9deea'

// Dashboard choices remain distinct from shipment classifications; selected
// values are sent exactly and are not treated as proof of account permission.

type Props = {
  control: Control<B2CFormData>
  fields: FieldArrayWithId<B2CFormData, 'products', 'id'>[]
  append: UseFieldArrayAppend<B2CFormData, 'products'>
  remove: UseFieldArrayRemove
  subtotal: number
  productTax: number
  totalOrderValue: number
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Paper
    elevation={0}
    sx={{
      position: 'relative',
      border: `1px solid ${BORDER}`,
      borderRadius: 2,
      p: { xs: 1, md: 1.15 },
      pt: 1.6,
      height: '100%',
      bgcolor: '#fff',
      boxShadow: '0 4px 12px rgba(29,49,84,.07)',
    }}
  >
    <Typography
      component="span"
      sx={{
        position: 'absolute',
        top: -13,
        left: 12,
        px: 1.25,
        py: 0.35,
        borderRadius: 5,
        bgcolor: NAVY,
        color: '#fff',
        fontSize: '0.76rem',
        fontWeight: 800,
      }}
    >
      {title}
    </Typography>
    {children}
  </Paper>
)

const compactFieldSx = {
  '& .MuiInputBase-root': { minHeight: 36, fontSize: '0.78rem' },
  '& .MuiInputBase-input': { py: 0.72 },
  '& .MuiInputLabel-root': { fontSize: '0.76rem' },
} as const

const Money = ({ value }: { value: number }) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const getSelfNetworkServices = (country: string) => {
  const normalized = String(country || '').trim().toLowerCase()
  if (normalized === 'australia') return ['Self Australia Direct']
  if (normalized === 'new zealand') return ['Self New Zealand']
  if (normalized === 'canada') return ['Self Canada']
  if (normalized === 'united kingdom') return ['Self UK']
  if (normalized === 'united states' || normalized === 'usa') return ['Self USA']
  return ['Self Australia Direct', 'Self Canada', 'Self New Zealand', 'Self UK', 'Self USA']
}

const isIclCourier = (item: InternationalCourierCatalogItem) =>
  /(?:^|[^a-z])(icl|fedex)(?:$|[^a-z])/i.test(`${item.courierName} ${item.displayName || ''}`)

const ConsigneeFields = ({ control }: { control: Control<B2CFormData> }) => {
  const { getValues } = useFormContext<B2CFormData>()
  const fields: Array<{
    name: keyof B2CFormData
    label: string
    required?: boolean
    full?: boolean
    type?: string
  }> = [
    { name: 'buyerName', label: 'Company Name', required: true, full: true },
    { name: 'consigneeContactName', label: 'Contact Name' },
    { name: 'address', label: 'Address 1', required: true },
    { name: 'addressLocality', label: 'Address 2', full: true },
    { name: 'pincode', label: 'Pincode / ZIP', required: true },
    { name: 'city', label: 'City', required: true },
    { name: 'state', label: 'State', required: true },
    { name: 'consigneeTelephone', label: 'Telephone' },
    { name: 'buyerPhone', label: 'Mobile No.', required: true },
    { name: 'buyerEmail', label: 'E-Mail', type: 'email' },
    { name: 'consigneeIecNumber', label: 'IEC No.' },
    { name: 'consigneeDocumentNumber', label: 'Document No.' },
  ]

  return (
    <Grid container spacing={0.55}>
      <Grid size={{ xs: 12, sm: 8 }}>
        <Controller
          name="country"
          control={control}
          rules={{ required: 'Country is required' }}
          render={({ field, fieldState }) => (
            <TextField
              {...field}
              select
              fullWidth
              required
              size="small"
              label="Destination"
              value={field.value || ''}
              error={!!fieldState.error}
              helperText={fieldState.error?.message}
              sx={compactFieldSx}
            >
              {SHIPPING_COUNTRIES.filter((country) => country.name !== 'India').map((country) => (
                <MenuItem key={country.code} value={country.name}>{country.name}</MenuItem>
              ))}
            </TextField>
          )}
        />
      </Grid>
      <Grid size={{ xs: 12, sm: 4 }}>
        <Controller
          name="consigneeDocumentType"
          control={control}
          render={({ field, fieldState }) => (
            <TextField {...field} select fullWidth size="small" label="Doc Type" value={field.value || ''} error={!!fieldState.error} helperText={fieldState.error?.message} sx={compactFieldSx}>
              <MenuItem value="">Select</MenuItem>
              {ICL_CONSIGNEE_DOCUMENTS.map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
            </TextField>
          )}
        />
      </Grid>
      {fields.map((item) => (
        <Grid key={item.name} size={{ xs: 12, sm: item.full ? 12 : 6 }}>
          <Controller
            name={item.name}
            control={control}
            rules={{
              ...(item.required ? { required: `${item.label} is required` } : {}),
              ...(item.name === 'buyerPhone'
                ? { pattern: { value: /^\+?[0-9 -]{7,16}$/, message: 'Enter a valid phone number' } }
                : {}),
              ...(item.name === 'pincode'
                ? { pattern: { value: /^[A-Z0-9][A-Z0-9 -]{1,11}$/i, message: 'Enter a valid postal code' } }
                : {}),
              ...(item.name === 'consigneeDocumentNumber'
                ? { validate: (value: unknown) => !getValues('consigneeDocumentType') || Boolean(String(value ?? '').trim()) || 'Document number is required when a document type is selected' }
                : {}),
            }}
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                value={field.value ?? ''}
                fullWidth
                required={item.required}
                size="small"
                type={item.type || 'text'}
                label={item.label}
                error={!!fieldState.error}
                helperText={fieldState.error?.message}
                sx={compactFieldSx}
              />
            )}
          />
        </Grid>
      ))}
    </Grid>
  )
}

const InternationalKycUpload = () => {
  const { watch, setValue } = useFormContext<B2CFormData>()
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const fileName = watch('internationalKycFileName') || ''

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      setError('Choose a non-empty PDF, JPEG, or PNG no larger than 10 MB.')
      return
    }
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) {
      setError('Choose a PDF, JPEG, or PNG KYC document.')
      return
    }
    setError('')
    setProgress(0)
    setUploading(true)
    try {
      const uploaded = await uploadInternationalKycDocument(file, setProgress)
      setValue('internationalKycObjectKey', uploaded.key, { shouldDirty: true, shouldValidate: true })
      setValue('internationalKycFileName', uploaded.originalName, { shouldDirty: true })
      setValue('internationalKycContentType', uploaded.contentType, { shouldDirty: true })
      setValue('internationalKycSize', uploaded.size, { shouldDirty: true })
    } catch (uploadError: any) {
      setError(uploadError?.response?.data?.message || 'KYC upload failed. No document URL was saved.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <Stack gap={0.6}>
      <Button component="label" variant="outlined" size="small" disabled={uploading}>
        {fileName ? 'Replace KYC document' : 'Upload KYC document'}
        <input hidden type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" onChange={handleFile} />
      </Button>
      {fileName && <Typography variant="caption">Selected document: {fileName}</Typography>}
      {uploading && <LinearProgress variant="determinate" value={progress} />}
      <Typography variant="caption" color="text.secondary">
        Seller-scoped private R2 upload, PDF/JPEG/PNG, maximum 10 MB. The backend rejects uploads until the bucket owner confirms R2 privacy.
      </Typography>
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  )
}

export default function InternationalOrderLayout({
  control,
  fields,
  append,
  remove,
  subtotal,
  productTax,
  totalOrderValue,
}: Props) {
  const { watch, setValue } = useFormContext<B2CFormData>()
  const [courierCatalog, setCourierCatalog] = useState<InternationalCourierCatalogItem[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const selectedCourierName = watch('internationalCourierName') || ''
  const selectedServiceName = watch('internationalServiceType') || ''
  const destinationCountry = watch('country') || ''
  const selectedBusinessType = watch('internationalBusinessType') || ''
  const selectedCsbType = watch('internationalCsbType') || ''
  const iclBookingCombinationSupported = isIclBookingCombinationSupported(selectedBusinessType, selectedCsbType)
  const visibleCourierCatalog = courierCatalog.filter((item) => !isIclCourier(item) || iclBookingCombinationSupported)
  const selectedCourier = visibleCourierCatalog.find((item) =>
    item.courierName === selectedCourierName && item.serviceType === selectedServiceName,
  ) || visibleCourierCatalog.find((item) => item.courierName === selectedCourierName)
  // The catalog is service-level. Non-self couriers are shown once, while each
  // DilliKing service is exposed directly instead of the generic Self Network.
  const courierOptions = Array.from(
    new Map(
      visibleCourierCatalog.map((item) => [
        item.courierName.toLowerCase() === 'dilliking'
          ? `self::${item.serviceType.toLowerCase()}`
          : String(item.displayName || item.courierName).trim().toLowerCase(),
        item,
      ]),
    ).values(),
  )
  const selectedCourierIsSelfNetwork = selectedCourierName.toLowerCase() === 'dilliking'
  const serviceOptions = selectedCourierIsSelfNetwork
    ? Array.from(new Set([
        ...getSelfNetworkServices(destinationCountry),
        ...(selectedServiceName ? [selectedServiceName] : []),
      ]))
    : [...new Set(visibleCourierCatalog.filter((item) => item.courierName === selectedCourierName).map((item) => item.serviceType))]

  useEffect(() => {
    const selectedIsIcl = courierCatalog.some((item) =>
      isIclCourier(item) && [item.courierName, item.displayName].some((name) =>
        String(name || '').trim().toLowerCase() === String(selectedCourierName).trim().toLowerCase()),
    )
    if (selectedIsIcl && !iclBookingCombinationSupported) {
      setValue('internationalCourierName', '')
      setValue('internationalServiceType', '')
    }
  }, [courierCatalog, selectedCourierName, iclBookingCombinationSupported, setValue])

  useEffect(() => {
    let active = true
    getInternationalCourierCatalog()
      .then((items) => {
        if (active) setCourierCatalog(items)
      })
      .catch(() => {
        if (active) setCourierCatalog([])
      })
      .finally(() => {
        if (active) setCatalogLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <Stack gap={1.45} sx={{ pt: 0.7 }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
        <Stack direction="row" gap={0.7} alignItems="center">
          <Chip label="AWB" size="small" sx={{ bgcolor: NAVY, color: '#fff', fontWeight: 800 }} />
          <Chip label="International" size="small" variant="outlined" sx={{ color: ACCENT, fontWeight: 800 }} />
        </Stack>
        <Stack direction="row" gap={0.7} alignItems="center" color="text.secondary">
          <FaGlobeAsia color={ACCENT} />
          <Typography variant="caption" fontWeight={700}>Choose your international courier</Typography>
        </Stack>
      </Stack>

      <Section title="Account Details">
        <Alert severity="warning" sx={{ mb: 1 }}>
          FedEx bookings use ICL. FedEx is shown only for B2B / CSB4 and B2C / CSB4, the combinations supported by the supplied ICL contract sample and ICL AWB history. Other courier options stay available for other combinations. A provider response that includes an AWB is treated as a booking even if ICL also returns an error message, so do not retry an order with an AWB.
        </Alert>
        <Grid container spacing={0.8} alignItems="flex-start">
          <Grid size={{ xs: 12, lg: 9 }}><OrderDetailsForm prepaidOnly /></Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <Controller
              name="internationalBusinessType"
              control={control}
              rules={{ required: 'Select Business Type' }}
              render={({ field, fieldState }) => (
                <TextField {...field} select required fullWidth size="small" label="Business Type" value={field.value || ''} error={!!fieldState.error} helperText={fieldState.error?.message} sx={compactFieldSx}>
                  <MenuItem value="">Select</MenuItem>
                  {ICL_BUSINESS_TYPES.map((value) => (
                    <MenuItem key={value} value={value}>{value === 'C2C' ? 'C2C (personal shipment)' : value}</MenuItem>
                  ))}
                </TextField>
              )}
            />
            <Controller
              name="internationalCsbType"
              control={control}
              rules={{ required: 'Select CSB type' }}
              render={({ field, fieldState }) => (
                <TextField {...field} select required fullWidth size="small" label="CSB Type (dashboard value)" value={field.value || ''} error={!!fieldState.error} helperText={fieldState.error?.message || 'Choose the ICL combination before selecting FedEx.'} sx={{ ...compactFieldSx, mt: 0.8 }}>
                  <MenuItem value="">Select</MenuItem>
                  {ICL_CSB_TYPES.map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                </TextField>
              )}
            />
          </Grid>
        </Grid>
      </Section>

      <Grid container spacing={1.35} alignItems="stretch">
        <Grid size={{ xs: 12, lg: 4 }}>
          <Section title="Shipper Details">
            <Stack gap={0.65}>
              <Stack direction="row" gap={0.6} alignItems="center" color="text.secondary">
                <FaMapMarkerAlt color={ACCENT} size={13} />
                <Typography variant="caption" fontWeight={700}>Sender details (manual)</Typography>
              </Stack>
              <PickupLocationForm compact manual />
              <Paper variant="outlined" sx={{ p: 0.85, mt: 0.35, borderColor: alpha(ACCENT, 0.25), bgcolor: alpha(ACCENT, 0.025) }}>
                <Typography variant="caption" fontWeight={800} color={NAVY}>
                  Shipper identity document
                </Typography>
                <Typography variant="caption" display="block" color="text.secondary" sx={{ mb: 0.6 }}>
                  This identifies the shipper. It is separate from KYC uploads and invoice documents.
                </Typography>
                <Grid container spacing={0.65}>
                  <Grid size={{ xs: 12, sm: 5 }}>
                    <Controller name="senderKycDocumentType" control={control} rules={{ required: 'Select a shipper document type' }} render={({ field, fieldState }) => (
                      <TextField {...field} select required fullWidth size="small" label="Shipper document type" value={field.value || ''} error={!!fieldState.error} helperText={fieldState.error?.message} sx={compactFieldSx}>
                        <MenuItem value="">Select</MenuItem>
                        {ICL_SHIPPER_DOCUMENTS.map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                      </TextField>
                    )} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 7 }}>
                    <Controller name="senderKycDocumentNumber" control={control} rules={{ required: 'Enter a shipper document number' }} render={({ field, fieldState }) => (
                      <TextField {...field} required fullWidth size="small" label="Shipper document number" value={field.value || ''} error={!!fieldState.error} helperText={fieldState.error?.message} sx={compactFieldSx} />
                    )} />
                  </Grid>
                </Grid>
                <Grid container spacing={0.65} sx={{ mt: 0.15 }}>
                  <Grid size={{ xs: 12, sm: 5 }}>
                    <Controller name="internationalKycDocumentType" control={control} render={({ field, fieldState }) => (
                      <TextField {...field} select fullWidth size="small" label="KYC upload type" value={field.value || ''} error={!!fieldState.error} helperText={fieldState.error?.message} sx={compactFieldSx}>
                        <MenuItem value="">Select</MenuItem>
                        {ICL_KYC_DOCUMENT_TYPES.map((item) => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
                      </TextField>
                    )} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 7 }}><InternationalKycUpload /></Grid>
                </Grid>
              </Paper>
            </Stack>
          </Section>
        </Grid>

        <Grid size={{ xs: 12, lg: 5 }}>
          <Section title="Consignee Details">
            <ConsigneeFields control={control} />
          </Section>
        </Grid>

        <Grid size={{ xs: 12, lg: 3 }}>
          <Section title="Services Details">
            <Stack gap={0.75}>
              <Controller
                name="internationalCourierName"
                control={control}
                rules={{ required: 'Select an international courier' }}
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    select
                    required
                    fullWidth
                    size="small"
                    label="Courier / Vendor"
                    value={field.value?.toLowerCase() === 'dilliking' ? selectedServiceName : field.value || ''}
                    disabled={catalogLoading}
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message || (catalogLoading ? 'Loading active couriers...' : (iclBookingCombinationSupported ? 'Choose an active international courier' : 'FedEx via ICL is shown only for B2B/CSB4 or B2C/CSB4'))}
                    onChange={(event) => {
                      const optionValue = event.target.value
                      const selectedOption = courierOptions.find((item) => (
                        item.courierName.toLowerCase() === 'dilliking'
                          ? item.serviceType === optionValue
                          : item.courierName === optionValue
                      ))
                      const courierName = selectedOption?.courierName || optionValue
                      const nextIsSelfNetwork = courierName.toLowerCase() === 'dilliking'
                      const nextServices = nextIsSelfNetwork
                        ? [selectedOption?.serviceType || getSelfNetworkServices(destinationCountry)[0]]
                        : [...new Set(courierCatalog.filter((item) => item.courierName === courierName).map((item) => item.serviceType))]
                      field.onChange(courierName)
                      setValue('internationalServiceType', nextServices[0] || '', { shouldValidate: true })
                    }}
                    sx={compactFieldSx}
                  >
                    {courierOptions.map((item) => (
                      <MenuItem
                        key={`${item.courierName}-${item.serviceType}`}
                        value={item.courierName.toLowerCase() === 'dilliking' ? item.serviceType : item.courierName}
                      >
                        {item.courierName.toLowerCase() === 'dilliking'
                          ? item.serviceType
                          : item.displayName || item.courierName}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              />
              <Controller
                name="internationalServiceType"
                control={control}
                rules={{ required: 'Select a service' }}
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    select
                    fullWidth
                    required
                    size="small"
                    label="Service"
                    value={field.value || selectedCourier?.serviceType || ''}
                    disabled={!selectedCourierName || serviceOptions.length === 0}
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message}
                    onChange={(event) => field.onChange(event.target.value)}
                    sx={compactFieldSx}
                  >
                    {serviceOptions.map((service) => (
                      <MenuItem key={service} value={service}>{service}</MenuItem>
                    ))}
                  </TextField>
                )}
              />
              <Controller name="internationalProductCode" control={control} rules={{ required: 'Select an ICL product code' }} render={({ field, fieldState }) => (
                <TextField {...field} select required fullWidth size="small" label="ICL product code" value={field.value || ''} error={!!fieldState.error} helperText={fieldState.error?.message || 'SPX is the only product code shown in the supplied request sample.'} sx={compactFieldSx}>
                  <MenuItem value="">Select</MenuItem>
                  <MenuItem value="SPX">SPX</MenuItem>
                </TextField>
              )} />
              <Controller
                name="internationalOriginName"
                control={control}
                rules={{ required: 'Enter the verified ICL origin code' }}
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    fullWidth
                    required
                    size="small"
                    label="ICL origin code"
                    placeholder="e.g. JAI"
                    value={field.value || ''}
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message || 'Use the origin code assigned by ICL for this pickup.'}
                    sx={compactFieldSx}
                  />
                )}
              />
              <Grid container spacing={0.65}>
                <Grid size={8}>
                  <TextField fullWidth disabled size="small" label="Shipment Value" value={totalOrderValue.toFixed(2)} sx={compactFieldSx} />
                </Grid>
                <Grid size={4}>
                  <TextField fullWidth disabled size="small" label="Currency" value="INR" sx={compactFieldSx} />
                </Grid>
              </Grid>
              <Typography variant="caption" color="text.secondary">
                The selected business category is preserved. KYC upload must pass the existing private-storage and seller-ownership checks before booking.
              </Typography>
              <Alert severity="info" sx={{ py: 0 }}>
                The ICL booking contract documents no rate-quote API. ShipBees rate-card estimates are not represented as an ICL quote.
              </Alert>
            </Stack>
          </Section>
        </Grid>
      </Grid>

      <Accordion defaultExpanded disableGutters elevation={0} sx={accordionSx}>
        <AccordionSummary expandIcon={<FaChevronDown size={12} />}><Typography fontWeight={800} fontSize="0.82rem">Click here to enter Pieces details</Typography></AccordionSummary>
        <AccordionDetails><PackageDimensionsForm weightUnit="kg" /></AccordionDetails>
      </Accordion>

      <Accordion defaultExpanded disableGutters elevation={0} sx={accordionSx}>
        <AccordionSummary expandIcon={<FaChevronDown size={12} />}>
          <Stack direction="row" gap={0.7} alignItems="center"><FaFileInvoice color={NAVY} /><Typography fontWeight={800} fontSize="0.82rem">Click here to enter performa details</Typography></Stack>
        </AccordionSummary>
        <AccordionDetails>
          <Section title="Invoice, commercial & performa details">
            <Grid container spacing={0.7} sx={{ mb: 1 }}>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                  <Controller name="internationalInvoiceFormat" control={control} rules={{ required: 'Select the dashboard report template' }} render={({ field, fieldState }) => (
                  <TextField {...field} select required fullWidth size="small" label="Format report template" value={field.value || ''} error={!!fieldState.error} helperText={fieldState.error?.message} sx={compactFieldSx}>
                    <MenuItem value="">Select</MenuItem>
                    {ICL_REPORT_TEMPLATES.map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                  </TextField>
                )} />
              </Grid>
              {[
                ['invoiceNumber', 'Invoice No.'],
                ['invoiceDate', 'Invoice Date'],
                ['exportReason', 'GiftNew (dashboard value)'],
              ].map(([name, label]) => (
                <Grid key={name} size={{ xs: 12, sm: 6, lg: 3 }}>
                  <Controller name={name as keyof B2CFormData} control={control} rules={{ required: `${label} is required` }} render={({ field, fieldState }) => (
                    <TextField {...field} value={field.value ?? ''} required fullWidth size="small" type={name === 'invoiceDate' ? 'date' : 'text'} label={label} error={!!fieldState.error} helperText={fieldState.error?.message} InputLabelProps={name === 'invoiceDate' ? { shrink: true } : undefined} sx={compactFieldSx} select={name === 'exportReason'}>
                      {name === 'exportReason' && [
                        <MenuItem key="empty" value="">Select</MenuItem>,
                        ...ICL_GIFT_VALUES.map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>),
                      ]}
                    </TextField>
                  )} />
                </Grid>
              ))}
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                <Controller name="invoiceTerms" control={control} rules={{ required: 'Select invoice terms' }} render={({ field, fieldState }) => (
                  <TextField {...field} select required fullWidth size="small" label="Term of Invoice" value={field.value || ''} error={!!fieldState.error} helperText={fieldState.error?.message} sx={compactFieldSx}>
                    <MenuItem value="">Select</MenuItem>
                    <MenuItem value="CFR">CFR</MenuItem>
                    <MenuItem value="CIF">CIF</MenuItem>
                    <MenuItem value="DDU">DDU</MenuItem>
                    <MenuItem value="DDP">DDP</MenuItem>
                  </TextField>
                )} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                <Controller name="iclIsCommercial" control={control} rules={{ required: 'Select the shipment-specific ICL commercial flag' }} render={({ field, fieldState }) => (
                  <TextField {...field} select required fullWidth size="small" label="ICL IsCommercial flag" value={field.value || ''} error={!!fieldState.error} helperText={fieldState.error?.message || 'Numeric API flag; not the B2B/B2C/C2C category.'} sx={compactFieldSx}>
                    <MenuItem value="">Select</MenuItem>
                    <MenuItem value="0">0</MenuItem>
                    <MenuItem value="1">1</MenuItem>
                  </TextField>
                )} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                <Controller name="internationalSelfInvoice" control={control} rules={{ validate: (value) => typeof value === 'boolean' || 'Select yes or no' }} render={({ field, fieldState }) => (
                  <TextField select required fullWidth size="small" label="Self invoice" value={typeof field.value === 'boolean' ? String(field.value) : ''} error={!!fieldState.error} helperText={fieldState.error?.message || 'Kept separate from KYC upload.'} onChange={(event) => field.onChange(event.target.value === 'true')} sx={compactFieldSx}>
                    <MenuItem value="">Select</MenuItem><MenuItem value="true">Yes</MenuItem><MenuItem value="false">No</MenuItem>
                  </TextField>
                )} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                <Controller name="internationalRequiredPerforma" control={control} rules={{ validate: (value) => typeof value === 'boolean' || 'Select yes or no' }} render={({ field, fieldState }) => (
                  <TextField select required fullWidth size="small" label="Performa required" value={typeof field.value === 'boolean' ? String(field.value) : ''} error={!!fieldState.error} helperText={fieldState.error?.message} onChange={(event) => field.onChange(event.target.value === 'true')} sx={compactFieldSx}>
                    <MenuItem value="">Select</MenuItem><MenuItem value="true">Yes</MenuItem><MenuItem value="false">No</MenuItem>
                  </TextField>
                )} />
              </Grid>
            </Grid>
            <Typography variant="caption" display="block" color="text.secondary" sx={{ mb: 0.8 }}>
              GiftNew is sent as ExportReason. The report-template selection is saved for review only; the documented nested Format value comes from CSB Type. ICL account acceptance for this shipment combination remains unverified.
            </Typography>
            <PackageDetailsForm control={control} fields={fields} append={append} remove={remove} />
            <Typography variant="subtitle2" fontWeight={800} sx={{ mt: 1.2, mb: 0.7 }}>Documented additionalInfo fields</Typography>
            <Grid container spacing={0.7}>
              {[
                ['iclDiscount', 'Discount'], ['iclFreightCharges', 'Freight charges'], ['iclInsurance', 'Insurance'],
                ['iclOtherCharges', 'Other charges'], ['iclSpecifyCharges', 'Specify charges'],
              ].map(([name, label]) => (
                <Grid key={name} size={{ xs: 12, sm: 6, lg: 3 }}>
                  <Controller name={name as keyof B2CFormData} control={control} render={({ field }) => (
                    <TextField {...field} value={field.value ?? ''} fullWidth size="small" label={label} sx={compactFieldSx} />
                  )} />
                </Grid>
              ))}
            </Grid>
            <Typography variant="subtitle2" fontWeight={800} sx={{ mt: 1.2, mb: 0.7 }}>Documented ManifestGstDetails fields</Typography>
            <Grid container spacing={0.7}>
              {[
                ['iclGstInvoice', 'GST invoice'], ['iclLutIgst', 'LUT IGST'], ['iclTotalIgst', 'Total IGST'],
                ['iclBankAdCode', 'Bank AD code'], ['iclBankAccount', 'Bank account'], ['iclBankIfsc', 'Bank IFSC'],
                ['iclLutNumber', 'LUT number'], ['iclExchangeRate', 'Exchange rate'], ['iclFirm', 'Firm'],
                ['iclNfei', 'NFEI'], ['iclPayOfIgst', 'Pay of IGST'], ['iclECommerce', 'E-Commerce'],
                ['iclMeisScheme', 'MEIS scheme'], ['iclManifestIecNumber', 'Manifest IEC number'],
              ].map(([name, label]) => (
                <Grid key={name} size={{ xs: 12, sm: 6, lg: 3 }}>
                  <Controller name={name as keyof B2CFormData} control={control} render={({ field }) => (
                    <TextField {...field} value={field.value ?? ''} fullWidth size="small" label={label} sx={compactFieldSx} />
                  )} />
                </Grid>
              ))}
            </Grid>
          </Section>
        </AccordionDetails>
      </Accordion>

      <Accordion disableGutters elevation={0} sx={accordionSx}>
        <AccordionSummary expandIcon={<FaChevronDown size={12} />}><Typography fontWeight={800} fontSize="0.82rem">Click here to enter Charge details</Typography></AccordionSummary>
        <AccordionDetails>
          <Grid container spacing={0.7}>
            {[
              ['Product subtotal', subtotal],
              ['Product tax', productTax],
              ['Total amount', totalOrderValue],
            ].map(([label, amount]) => (
              <Grid key={String(label)} size={{ xs: 12, sm: 4 }}>
                <Paper variant="outlined" sx={{ p: 1, borderColor: alpha(NAVY, 0.18) }}>
                  <Typography variant="caption" color="text.secondary">{label}</Typography>
                  <Typography fontWeight={800}>Rs <Money value={Number(amount)} /></Typography>
                </Paper>
              </Grid>
            ))}
          </Grid>
        </AccordionDetails>
      </Accordion>

      <Section title="Shipment Details">
        <Grid container spacing={0.75}>
          {[
            ['shipmentReference', 'Reference No.'],
            ['shipmentContent', 'Content'],
            ['shipmentInstruction', 'Instruction'],
          ].map(([name, label]) => (
            <Grid key={name} size={{ xs: 12, md: 4 }}>
              <Controller name={name as keyof B2CFormData} control={control} render={({ field }) => (
                <TextField {...field} value={field.value ?? ''} fullWidth size="small" label={label} sx={compactFieldSx} />
              )} />
            </Grid>
          ))}
        </Grid>
      </Section>

      <Paper variant="outlined" sx={{ p: 1, borderStyle: 'dashed', borderColor: alpha(ACCENT, 0.35), bgcolor: alpha(ACCENT, 0.025) }}>
        <Typography variant="caption" fontWeight={700} color="text.secondary">
          Shipper identity, consignee identity, KYC uploads and invoice documents are kept separate. No KYC file or invoice is auto-attached while the API mapping is unverified.
        </Typography>
      </Paper>
    </Stack>
  )
}

const accordionSx = {
  border: `1px solid ${BORDER}`,
  borderRadius: '8px !important',
  overflow: 'hidden',
  '&:before': { display: 'none' },
  '& .MuiAccordionSummary-root': { minHeight: 38, bgcolor: '#eef0f4', px: 1.2 },
  '& .MuiAccordionSummary-content': { my: 0.7 },
  '& .MuiAccordionDetails-root': { p: 1.1 },
} as const
