import {
  Alert,
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Chip,
  Grid,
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
import { useEffect, useState } from 'react'
import { FaChevronDown, FaFileInvoice, FaGlobeAsia, FaMapMarkerAlt } from 'react-icons/fa'
import {
  getInternationalCourierCatalog,
  type InternationalCourierCatalogItem,
} from '../../../api/internationalRates'
import { SHIPPING_COUNTRIES } from '../../../constants/internationalCountries'
import OrderDetailsForm from '../OrderDetailsForm'
import PickupLocationForm from '../PickupLocationForm'
import PackageDetailsForm from './PackageDetailsForm'
import PackageDimensionsForm from './PackageDimensionsForm'
import type { B2CFormData } from './B2COrderForm'

const NAVY = '#1d3154'
const ACCENT = '#6B50F6'
const BORDER = '#d9deea'

// Authenticated ICL dashboard values. These are display/form values only; the
// backend deliberately blocks AWB submission until their API mapping is proven.
const ICL_CSB_TYPES = ['CSB4', 'CSB5', 'COMMERCIAL'] as const
const ICL_GIFT_VALUES = ['SALE', 'Commercial', 'Samples not for sale'] as const
const ICL_REPORT_TEMPLATES = ['B2B.rpt', 'B2C.rpt', 'C2C.rpt', 'COM.rpt', 'COMMERCIAL.rpt', 'csb5.rpt', 'PERSONAL.rpt'] as const
const ICL_SHIPPER_DOCUMENTS = ['GSTIN (Normal)', 'IEC CERTIFICATE', 'PAN Number'] as const
const ICL_CONSIGNEE_DOCUMENTS = [
  'Aadhaar Number', 'Agreement Copy', 'BILL OF ENTRY', 'CSBV (CUSTOMS BONDED WAREHOUSE)',
  'Driving License', 'GSTIN (Normal)', 'IEC CERTIFICATE', 'Others', 'PAN Number',
  'Passport Number', 'Performa Invoice', 'SHIPPING BILL', 'TAN Number', 'VAT', 'Voter Id',
] as const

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

const ConsigneeFields = ({ control }: { control: Control<B2CFormData> }) => {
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
          render={({ field }) => (
            <TextField {...field} select fullWidth size="small" label="Doc Type" value={field.value || ''} sx={compactFieldSx}>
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
  const selectedCourier = courierCatalog.find((item) =>
    item.courierName === selectedCourierName && item.serviceType === selectedServiceName,
  ) || courierCatalog.find((item) => item.courierName === selectedCourierName)
  // The catalog is service-level. Non-self couriers are shown once, while each
  // DilliKing service is exposed directly instead of the generic Self Network.
  const courierOptions = Array.from(
    new Map(
      courierCatalog.map((item) => [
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
    : [...new Set(courierCatalog.filter((item) => item.courierName === selectedCourierName).map((item) => item.serviceType))]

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
          ICL dashboard values are shown below for review. GiftNew → ExportReason, Format → InvoiceFormat and account API permission are not verified, so ICL AWB submission remains blocked.
        </Alert>
        <Grid container spacing={0.8} alignItems="flex-start">
          <Grid size={{ xs: 12, lg: 9 }}><OrderDetailsForm prepaidOnly /></Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <Controller
              name="internationalBusinessType"
              control={control}
              render={({ field }) => (
                <TextField {...field} select fullWidth size="small" label="Business Type" value={field.value || ''} sx={compactFieldSx}>
                  <MenuItem value="C2C">C2C (personal shipment)</MenuItem>
                  <MenuItem value="B2C">B2C</MenuItem>
                  <MenuItem value="B2B">B2B</MenuItem>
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
                    <Controller name="senderKycDocumentType" control={control} render={({ field }) => (
                      <TextField {...field} select fullWidth size="small" label="Shipper document type" value={field.value || ''} sx={compactFieldSx}>
                        <MenuItem value="">Select</MenuItem>
                        {ICL_SHIPPER_DOCUMENTS.map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                      </TextField>
                    )} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 7 }}>
                    <Controller name="senderKycDocumentNumber" control={control} render={({ field }) => (
                      <TextField {...field} fullWidth size="small" label="Shipper document number" value={field.value || ''} sx={compactFieldSx} />
                    )} />
                  </Grid>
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
                    helperText={fieldState.error?.message || (catalogLoading ? 'Loading active couriers...' : 'Choose any active international courier')}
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
              <TextField fullWidth disabled size="small" label="Product" value="DOX / NON-DOX" sx={compactFieldSx} />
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
                Commercial classification comes from Business Type; self-invoice/KYC upload mapping is not enabled.
              </Typography>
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
          <Section title="Manifest GST Detail">
            <Grid container spacing={0.7} sx={{ mb: 1 }}>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                  <Controller name="internationalCsbType" control={control} render={({ field }) => (
                  <TextField {...field} select fullWidth size="small" label="CSB Type (dashboard value)" value={field.value || ''} sx={compactFieldSx}>
                    <MenuItem value="">Select</MenuItem>
                    {ICL_CSB_TYPES.map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                  </TextField>
                )} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                  <Controller name="internationalInvoiceFormat" control={control} render={({ field }) => (
                  <TextField {...field} select fullWidth size="small" label="Format report template" value={field.value || ''} sx={compactFieldSx}>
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
                  <Controller name={name as keyof B2CFormData} control={control} render={({ field }) => (
                    <TextField {...field} value={field.value ?? ''} fullWidth size="small" type={name === 'invoiceDate' ? 'date' : 'text'} label={label} InputLabelProps={name === 'invoiceDate' ? { shrink: true } : undefined} sx={compactFieldSx} select={name === 'exportReason'}>
                      {name === 'exportReason' && [
                        <MenuItem key="empty" value="">Select</MenuItem>,
                        ...ICL_GIFT_VALUES.map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>),
                      ]}
                    </TextField>
                  )} />
                </Grid>
              ))}
              <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
                <Controller name="invoiceTerms" control={control} render={({ field }) => (
                  <TextField {...field} select fullWidth size="small" label="Term of Invoice" sx={compactFieldSx}>
                    <MenuItem value="CFR">CFR</MenuItem>
                    <MenuItem value="CIF">CIF</MenuItem>
                    <MenuItem value="DDU">DDU</MenuItem>
                    <MenuItem value="DDP">DDP</MenuItem>
                  </TextField>
                )} />
              </Grid>
            </Grid>
            <PackageDetailsForm control={control} fields={fields} append={append} remove={remove} />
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
