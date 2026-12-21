import { Box, Card, CardContent, Chip, Grid, Stack, Typography } from '@mui/material'
import type { InternationalQuote } from '../../api/internationalRates'

const money = (value: number, currency = 'INR') => new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value || 0)

export default function InternationalRateResults({ quotes }: { quotes: InternationalQuote[] }) {
  if (!quotes.length) return null
  return (
    <Box>
      <Typography variant="h6" fontWeight={800} mb={2}>International courier quotes</Typography>
      <Grid container spacing={2}>
        {quotes.map((quote, index) => (
          <Grid key={`${quote.id}-${quote.courierName}`} size={{ xs: 12, md: 6, xl: 4 }}>
            <Card variant="outlined" sx={{ height: '100%', borderRadius: 3, borderColor: index === 0 ? '#6B50F6' : '#E2E8F0' }}>
              <CardContent>
                <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={2}>
                  <Box><Typography fontWeight={800}>{quote.courierName}</Typography><Typography variant="body2" color="text.secondary">{quote.serviceType}</Typography></Box>
                  {index === 0 ? <Chip label="Best price" size="small" color="success" /> : <Chip label={quote.zoneCode || 'International'} size="small" variant="outlined" />}
                </Stack>
                <Typography variant="h5" fontWeight={900} color="#6B50F6" my={2}>{money(quote.total, quote.currency)}</Typography>
                <Stack spacing={0.6}>
                  <Typography variant="body2">Chargeable weight: <strong>{quote.chargeableWeightKg} kg</strong></Typography>
                  <Typography variant="body2">Freight: {money(quote.baseFreight + quote.additionalFreight, quote.currency)}</Typography>
                  <Typography variant="body2">Fuel: {money(quote.fuelSurcharge, quote.currency)} · GST: {money(quote.tax, quote.currency)}</Typography>
                  <Typography variant="body2">Customs/handling: {money(quote.customsClearanceFee + quote.handlingFee, quote.currency)}</Typography>
                  <Typography variant="body2">Estimated delivery: <strong>{quote.estimatedDelivery}</strong></Typography>
                </Stack>
                <Stack direction="row" spacing={1} mt={2} flexWrap="wrap" useFlexGap>
                  <Chip size="small" label={quote.dutiesMode} color={quote.dutiesMode === 'DDP' ? 'success' : 'warning'} />
                  <Chip size="small" label="Prepaid" variant="outlined" />
                  <Chip size="small" label={quote.rateScope === 'postal-code' ? `Pincode ${quote.destinationPostalCode}` : 'Country-wide rate'} variant="outlined" color={quote.rateScope === 'postal-code' ? 'primary' : 'default'} />
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
    </Box>
  )
}
