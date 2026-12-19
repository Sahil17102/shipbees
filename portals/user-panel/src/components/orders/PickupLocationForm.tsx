import { alpha, Chip, Grid, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material'
import { useEffect } from 'react'
import { Controller, useFormContext } from 'react-hook-form'
import { BiCheckCircle } from 'react-icons/bi'
import { usePickupAddresses } from '../../hooks/Pickup/usePickupAddresses'
import type { HydratedPickup } from '../../types/generic.types'
import { getDefaultPickupSlot } from '../../utils/pickupSchedule'
import type { B2BFormData } from './b2b/B2BOrderForm'
import type { B2CFormData } from './b2c/B2COrderForm'

const ACCENT = '#6B50F6'
const TEXT_PRIMARY = '#17171A'
const TEXT_MUTED = '#496189'

const PickupLocationForm = ({ compact = false, manual = false }: { compact?: boolean; manual?: boolean }) => {
  const { control, setValue, watch } = useFormContext<B2BFormData | B2CFormData>()
  const {
    data: locations,
    isLoading,
    isError,
  } = usePickupAddresses({
    isPickupEnabled: 'active' as unknown as boolean,
    // The normal management list is paginated. Shipment creation must show every warehouse.
    limit: 1000,
  })

  const pickupDate = watch('pickupDate') as string | undefined
  const pickupTime = watch('pickupTime') as string | undefined
  const pickupLocationId = watch('pickupLocationId') as string | undefined
  const pickupLocations = locations?.pickupAddresses ?? []
  const primaryLocation = pickupLocations.find((location) => location.isPrimary)

  const applyLocation = (location: HydratedPickup, markDirty = true) => {
    setValue('pickupLocationId', location.pickupId, {
      shouldValidate: true,
      shouldDirty: markDirty,
    })
    setValue('pickupLocationPincode', location.pickup?.pincode)
    setValue('pickupLocationName', location.pickup?.addressNickname)
    setValue('pickupLocationPOCName', location.pickup?.contactName)
    setValue('pickupLocationPOCPhone', location.pickup?.contactPhone)
    setValue('pickupAddress', location.pickup?.addressLine1)
    setValue('pickupCity', location.pickup?.city)
    setValue('pickupState', location.pickup?.state)

    if (location.isRTOSame) {
      setValue('isRtoSame', true)
      setValue('rtoLocationPincode', location.pickup?.pincode)
      setValue('rtoLocationName', location.pickup?.addressNickname)
      setValue('rtoLocationPOCName', location.pickup?.contactName)
      setValue('rtoLocationPOCPhone', location.pickup?.contactPhone)
      setValue('rtoAddress', location.pickup?.addressLine1)
      setValue('rtoCity', location.pickup?.city)
      setValue('rtoState', location.pickup?.state)
      return
    }

    if (location.rto) {
      setValue('isRtoSame', false)
      setValue('rtoLocationPincode', location.rto.pincode)
      setValue('rtoLocationName', location.rto.addressNickname)
      setValue('rtoLocationPOCName', location.rto.contactName)
      setValue('rtoLocationPOCPhone', location.rto.contactPhone)
      setValue('rtoAddress', location.rto.addressLine1)
      setValue('rtoCity', location.rto.city)
      setValue('rtoState', location.rto.state)
      return
    }

    setValue('isRtoSame', false)
    setValue('rtoLocationPincode', '')
    setValue('rtoLocationName', '')
    setValue('rtoLocationPOCName', '')
    setValue('rtoLocationPOCPhone', '')
    setValue('rtoAddress', '')
    setValue('rtoCity', '')
    setValue('rtoState', '')
  }

  useEffect(() => {
    const defaultPickupSlot = getDefaultPickupSlot()
    if (!pickupDate) setValue('pickupDate', defaultPickupSlot.pickupDate)
    if (!pickupTime) setValue('pickupTime', defaultPickupSlot.pickupTime)
  }, [pickupDate, pickupTime, setValue])

  useEffect(() => {
    if (manual) return
    if (!pickupLocationId && primaryLocation) applyLocation(primaryLocation, false)
    // Initialise the default once; never overwrite a warehouse chosen by the user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manual, pickupLocationId, primaryLocation?.pickupId])

  if (manual) {
    const fields: Array<[keyof (B2BFormData | B2CFormData), string]> = [
      ['pickupLocationName', 'Sender / Company Name'],
      ['pickupLocationPOCName', 'Contact Name'],
      ['pickupLocationPOCPhone', 'Mobile No.'],
      ['pickupLocationPincode', 'Pincode / ZIP'],
      ['pickupCity', 'City'],
      ['pickupState', 'State'],
      ['pickupAddress', 'Address'],
    ]

    return (
      <Stack gap={compact ? 0.55 : 1.25}>
        <Typography variant="caption" color="text.secondary">
          Enter sender details manually. No saved warehouse will be selected automatically.
        </Typography>
        <Grid container spacing={compact ? 0.55 : 1}>
          {fields.map(([name, label]) => (
            <Grid key={String(name)} size={{ xs: 12, sm: name === 'pickupAddress' ? 12 : 6 }}>
              <Controller
                name={name as never}
                control={control}
                rules={{ required: `${label} is required` }}
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    fullWidth
                    size="small"
                    label={label}
                    value={field.value ?? ''}
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message}
                    multiline={name === 'pickupAddress'}
                    minRows={name === 'pickupAddress' ? 2 : undefined}
                  />
                )}
              />
            </Grid>
          ))}
        </Grid>
        <Grid container spacing={compact ? 0.55 : 1}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Controller name="pickupDate" control={control} rules={{ required: 'Pickup date is required' }} render={({ field, fieldState }) => (
              <TextField {...field} type="date" label="Preferred Pickup Date" size="small" InputLabelProps={{ shrink: true }} fullWidth error={!!fieldState.error} helperText={fieldState.error?.message} />
            )} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Controller name="pickupTime" control={control} rules={{ required: 'Pickup time is required' }} render={({ field, fieldState }) => (
              <TextField {...field} type="time" label="Preferred Pickup Time" size="small" InputLabelProps={{ shrink: true }} fullWidth error={!!fieldState.error} helperText={fieldState.error?.message} />
            )} />
          </Grid>
        </Grid>
      </Stack>
    )
  }

  if (isLoading) return <Typography>Loading pickup locations...</Typography>
  if (isError) return <Typography color="error">Failed to load pickup locations</Typography>
  if (pickupLocations.length === 0) return <Typography>No active pickup locations found</Typography>

  return (
    <Controller
      name="pickupLocationId"
      control={control}
      rules={{ required: 'Please select a pickup warehouse' }}
      render={({ field, fieldState }) => {
        const selectedLocation =
          pickupLocations.find((location) => location.pickupId === field.value) ?? primaryLocation

        return (
          <Stack gap={compact ? 0.55 : 1.25}>
            <TextField
              select
              fullWidth
              size="small"
              label="Pickup warehouse"
              value={field.value ?? ''}
              onBlur={field.onBlur}
              onChange={(event) => {
                const selected = pickupLocations.find(
                  (location) => location.pickupId === event.target.value,
                )
                if (selected) applyLocation(selected)
              }}
              error={!!fieldState.error}
              helperText={
                fieldState.error?.message ??
                (pickupLocations.length > 1
                  ? 'Choose any active warehouse for this shipment'
                  : 'Only one active warehouse is available')
              }
              sx={{
                '& .MuiInputBase-input': {
                  py: compact ? 0.75 : undefined,
                  fontSize: compact ? '0.8rem' : undefined,
                },
                '& .MuiInputLabel-root': { fontSize: compact ? '0.76rem' : undefined },
              }}
            >
              {pickupLocations.map((location) => (
                <MenuItem key={location.pickupId} value={location.pickupId}>
                  {location.pickup?.addressNickname || location.pickup?.contactName || 'Warehouse'}
                  {location.isPrimary ? ' (Primary)' : ''}
                  {location.pickup?.city ? ` — ${location.pickup.city}` : ''}
                </MenuItem>
              ))}
            </TextField>

            {selectedLocation && (
              <Paper
                sx={{
                  p: compact ? 0.8 : 1.25,
                  borderRadius: 2,
                  border: `2px solid ${ACCENT}`,
                  background: alpha(ACCENT, 0.04),
                  mb: 0.5,
                }}
              >
                <Stack spacing={compact ? 0.35 : 0.8}>
                  <Stack direction="row" alignItems="center" justifyContent="space-between">
                    <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
                      <Typography
                        variant="subtitle1"
                        fontWeight={700}
                        sx={{ color: TEXT_PRIMARY, fontSize: compact ? '0.8rem' : undefined }}
                      >
                        {selectedLocation.pickup?.addressNickname ||
                          selectedLocation.pickup?.contactName}
                      </Typography>
                      {selectedLocation.isPrimary && (
                        <Chip
                          label="Primary"
                          size="small"
                          variant="outlined"
                          sx={{
                            borderColor: alpha(ACCENT, 0.35),
                            color: ACCENT,
                            bgcolor: alpha(ACCENT, 0.03),
                            height: compact ? 20 : undefined,
                          }}
                        />
                      )}
                    </Stack>
                    <BiCheckCircle style={{ fontSize: compact ? 18 : 24, color: ACCENT }} />
                  </Stack>
                  <Typography
                    variant="body2"
                    sx={{
                      color: TEXT_MUTED,
                      fontSize: compact ? '0.74rem' : undefined,
                      lineHeight: compact ? 1.25 : undefined,
                    }}
                  >
                    {selectedLocation.pickup?.addressLine1}
                    {selectedLocation.pickup?.addressLine2
                      ? `, ${selectedLocation.pickup.addressLine2}`
                      : ''}
                  </Typography>
                  <Stack direction={{ xs: 'column', sm: 'row' }} gap={compact ? 0.6 : 1.5}>
                    <Typography
                      variant="caption"
                      sx={{ color: TEXT_MUTED, fontSize: compact ? '0.68rem' : undefined }}
                    >
                      {selectedLocation.pickup?.city}, {selectedLocation.pickup?.state} -{' '}
                      {selectedLocation.pickup?.pincode}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{ color: TEXT_MUTED, fontSize: compact ? '0.68rem' : undefined }}
                    >
                      {selectedLocation.pickup?.contactName} •{' '}
                      {selectedLocation.pickup?.contactPhone}
                    </Typography>
                  </Stack>
                  <Chip
                    label={
                      selectedLocation.isRTOSame
                        ? 'RTO same as pickup'
                        : selectedLocation.rto
                          ? `RTO: ${selectedLocation.rto.addressNickname || selectedLocation.rto.city}`
                          : 'No RTO address set'
                    }
                    size="small"
                    variant="outlined"
                    sx={{ width: 'fit-content', borderColor: alpha(ACCENT, 0.32), color: ACCENT }}
                  />
                </Stack>
              </Paper>
            )}

            <Grid container spacing={compact ? 0.55 : 1.25}>
              <Grid size={{ xs: 12, sm: compact ? 6 : 12, md: 6 }}>
                <Controller
                  name="pickupDate"
                  control={control}
                  rules={{ required: 'Pickup date is required' }}
                  render={({ field: dateField, fieldState: dateState }) => (
                    <TextField
                      {...dateField}
                      type="date"
                      label="Preferred Pickup Date"
                      size="small"
                      InputLabelProps={{ shrink: true }}
                      fullWidth
                      error={!!dateState.error}
                      helperText={dateState.error?.message}
                    />
                  )}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: compact ? 6 : 12, md: 6 }}>
                <Controller
                  name="pickupTime"
                  control={control}
                  rules={{ required: 'Pickup time window is required' }}
                  render={({ field: timeField, fieldState: timeState }) => (
                    <TextField
                      {...timeField}
                      type="time"
                      label="Preferred Pickup Time"
                      size="small"
                      InputLabelProps={{ shrink: true }}
                      fullWidth
                      error={!!timeState.error}
                      helperText={timeState.error?.message ?? 'Use local warehouse timezone'}
                    />
                  )}
                />
              </Grid>
            </Grid>
          </Stack>
        )
      }}
    />
  )
}

export default PickupLocationForm
