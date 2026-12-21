import { Alert, Grid, MenuItem, TextField } from '@mui/material'
import { useFormContext } from 'react-hook-form'
import { SHIPPING_COUNTRIES } from '../../constants/internationalCountries'

export default function InternationalRateCalculator() {
  const { register, watch, formState: { errors } } = useFormContext()
  const length = Number(watch('length') || 0)
  const breadth = Number(watch('breadth') || 0)
  const height = Number(watch('height') || 0)
  const pieces = Number(watch('numberOfBoxes') || 1)
  const actual = Number(watch('weight') || 0)
  const volumetric = (length * breadth * height * pieces) / 5000
  const chargeable = Math.max(actual, volumetric)

  return (
    <Grid container spacing={2}>
      <Grid size={12}><Alert severity="info">International rates include zone pricing, fuel surcharge, handling, customs clearance, insurance and GST. All quotes are prepaid.</Alert></Grid>
      <Grid size={{ xs: 12, md: 6 }}>
        <TextField select fullWidth label="Destination country" defaultValue="" {...register('deliveryCountry', { required: 'Destination country is required' })} error={!!errors.deliveryCountry} helperText={errors.deliveryCountry?.message as string}>
          {SHIPPING_COUNTRIES.filter((item) => item.code !== 'IN').map((item) => <MenuItem key={item.code} value={item.code}>{item.name} ({item.code})</MenuItem>)}
        </TextField>
      </Grid>
      <Grid size={{ xs: 12, md: 6 }}>
        <TextField
          fullWidth
          label="Destination postal / ZIP code"
          inputProps={{ maxLength: 24 }}
          {...register('deliveryPostalCode', {
            pattern: {
              value: /^[A-Za-z0-9][A-Za-z0-9 /-]{0,23}$/,
              message: 'Enter a valid postal / ZIP code',
            },
          })}
          error={!!errors.deliveryPostalCode}
          helperText={(errors.deliveryPostalCode?.message as string) || 'Optional for country-wide couriers; required for Self and pincode-based services'}
        />
      </Grid>
      <Grid size={{ xs: 12, md: 3 }}><TextField fullWidth type="number" label="Actual weight (kg)" inputProps={{ min: 0.01, step: 0.01 }} {...register('weight', { required: 'Weight is required', min: 0.01 })} /></Grid>
      <Grid size={{ xs: 12, md: 3 }}><TextField fullWidth type="number" label="Pieces" inputProps={{ min: 1, step: 1 }} {...register('numberOfBoxes', { required: true, min: 1 })} /></Grid>
      <Grid size={{ xs: 12, md: 4 }}><TextField fullWidth type="number" label="Length (cm)" inputProps={{ min: 0.01, step: 0.01 }} {...register('length', { required: true, min: 0.01 })} /></Grid>
      <Grid size={{ xs: 12, md: 4 }}><TextField fullWidth type="number" label="Width (cm)" inputProps={{ min: 0.01, step: 0.01 }} {...register('breadth', { required: true, min: 0.01 })} /></Grid>
      <Grid size={{ xs: 12, md: 4 }}><TextField fullWidth type="number" label="Height (cm)" inputProps={{ min: 0.01, step: 0.01 }} {...register('height', { required: true, min: 0.01 })} /></Grid>
      <Grid size={12}><Alert severity="success" icon={false}>Actual: {actual.toFixed(2)} kg · Volumetric: {volumetric.toFixed(2)} kg · Chargeable: <strong>{chargeable.toFixed(2)} kg</strong></Alert></Grid>
    </Grid>
  )
}
