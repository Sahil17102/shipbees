import {
  Alert,
  AlertIcon,
  Box,
  FormControl,
  FormHelperText,
  FormLabel,
  Input,
  Select,
  SimpleGrid,
  Text,
} from '@chakra-ui/react'

const countries = [
  ['AU', 'Australia'], ['AT', 'Austria'], ['BE', 'Belgium'], ['BG', 'Bulgaria'],
  ['CA', 'Canada'], ['HR', 'Croatia'], ['CY', 'Cyprus'], ['CZ', 'Czech Republic'],
  ['DK', 'Denmark'], ['EE', 'Estonia'], ['FI', 'Finland'], ['FR', 'France'],
  ['DE', 'Germany'], ['GR', 'Greece'], ['HK', 'Hong Kong'], ['HU', 'Hungary'],
  ['IS', 'Iceland'], ['IE', 'Ireland'], ['IT', 'Italy'], ['JP', 'Japan'],
  ['LV', 'Latvia'], ['LT', 'Lithuania'], ['LU', 'Luxembourg'], ['MY', 'Malaysia'],
  ['MT', 'Malta'], ['MX', 'Mexico'], ['NL', 'Netherlands'], ['NZ', 'New Zealand'],
  ['NO', 'Norway'], ['PL', 'Poland'], ['PT', 'Portugal'], ['RO', 'Romania'],
  ['SA', 'Saudi Arabia'], ['RS', 'Serbia'], ['SG', 'Singapore'], ['SK', 'Slovakia'],
  ['SI', 'Slovenia'], ['KR', 'South Korea'], ['ES', 'Spain'], ['SE', 'Sweden'],
  ['CH', 'Switzerland'], ['AE', 'United Arab Emirates'], ['GB', 'United Kingdom'],
  ['US', 'United States'], ['UA', 'Ukraine'],
]

const NumberField = ({ label, field, value, onChange, helper }) => (
  <FormControl isRequired>
    <FormLabel>{label}</FormLabel>
    <Input type="number" min="0.01" step="0.01" value={value} onChange={(event) => onChange(field, event.target.value)} />
    {helper && <FormHelperText>{helper}</FormHelperText>}
  </FormControl>
)

export default function InternationalForm({ formData, onChange }) {
  const volumetric = formData.length && formData.width && formData.height
    ? (Number(formData.length) * Number(formData.width) * Number(formData.height) * Number(formData.pieceCount || 1)) / 5000
    : 0
  const chargeable = Math.max(Number(formData.weight || 0), volumetric)

  return (
    <Box>
      <Alert status="info" borderRadius="lg" mb={5}>
        <AlertIcon />
        Rates use destination zones, 5,000 volumetric divisor, fuel, handling, customs, insurance and GST.
      </Alert>
      <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} spacing={5}>
        <FormControl isRequired>
          <FormLabel>Destination country</FormLabel>
          <Select placeholder="Select country" value={formData.countryCode || ''} onChange={(event) => onChange('countryCode', event.target.value)}>
            {countries.map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
          </Select>
        </FormControl>
        <FormControl>
          <FormLabel>Destination postal / ZIP code</FormLabel>
          <Input
            maxLength={24}
            value={formData.internationalPostalCode || ''}
            onChange={(event) => onChange('internationalPostalCode', event.target.value.toUpperCase())}
            placeholder="Required for Self / pincode-based services"
          />
          <FormHelperText>Optional for FedEx, DHL and other country-wide rates</FormHelperText>
        </FormControl>
        <NumberField label="Actual weight (kg)" field="weight" value={formData.weight} onChange={onChange} />
        <FormControl isRequired>
          <FormLabel>Pieces</FormLabel>
          <Input type="number" min="1" step="1" value={formData.pieceCount || ''} onChange={(event) => onChange('pieceCount', event.target.value)} />
        </FormControl>
        <NumberField label="Length (cm)" field="length" value={formData.length} onChange={onChange} />
        <NumberField label="Width (cm)" field="width" value={formData.width} onChange={onChange} />
        <NumberField label="Height (cm)" field="height" value={formData.height} onChange={onChange} />
        <NumberField label="Shipment value (INR)" field="orderAmount" value={formData.orderAmount} onChange={onChange} helper="Used for insurance calculation" />
      </SimpleGrid>
      <SimpleGrid columns={{ base: 1, md: 3 }} spacing={3} mt={5}>
        <Box bg="purple.50" p={3} borderRadius="lg"><Text fontSize="xs" color="gray.500">Actual weight</Text><Text fontWeight="bold">{Number(formData.weight || 0).toFixed(2)} kg</Text></Box>
        <Box bg="purple.50" p={3} borderRadius="lg"><Text fontSize="xs" color="gray.500">Volumetric weight</Text><Text fontWeight="bold">{volumetric.toFixed(2)} kg</Text></Box>
        <Box bg="purple.100" p={3} borderRadius="lg"><Text fontSize="xs" color="gray.600">Chargeable weight</Text><Text fontWeight="bold" color="purple.700">{chargeable.toFixed(2)} kg</Text></Box>
      </SimpleGrid>
    </Box>
  )
}
