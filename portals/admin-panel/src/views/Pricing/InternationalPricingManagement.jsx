import {
  Badge,
  Box,
  Button,
  Checkbox,
  Flex,
  FormControl,
  FormLabel,
  Grid,
  GridItem,
  Heading,
  Input,
  InputGroup,
  InputLeftElement,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Select,
  SimpleGrid,
  Spinner,
  Stat,
  StatHelpText,
  StatLabel,
  StatNumber,
  Table,
  Tbody,
  Td,
  Text,
  Textarea,
  Th,
  Thead,
  Tr,
  useColorModeValue,
  useDisclosure,
  useToast,
} from '@chakra-ui/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconEdit,
  IconGlobe,
  IconMapPin,
  IconPlaneDeparture,
  IconPlus,
  IconSearch,
  IconSettings,
  IconShieldCheck,
  IconTrash,
} from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { internationalRatesService } from '../../services/internationalRates.service'

const money = (value, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(Number(value || 0))

const countryFlag = (code = '') =>
  code
    .toUpperCase()
    .split('')
    .map((letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)))
    .join('')

const numericFields = [
  ['baseWeightKg', 'Base weight (kg)'],
  ['baseRate', 'Base rate'],
  ['additionalRatePerKg', 'Additional / kg'],
  ['fuelSurchargePercent', 'Fuel surcharge (%)'],
  ['handlingFee', 'Handling fee'],
  ['customsClearanceFee', 'Customs clearance fee'],
  ['insurancePercent', 'Insurance (%)'],
  ['taxPercent', 'Shipping tax / GST (%)'],
]

const emptyRate = {
  countryCode: '',
  countryName: '',
  region: 'Europe',
  zoneId: '',
  courierName: '',
  serviceType: 'International Express',
  currency: 'INR',
  baseWeightKg: 0.5,
  baseRate: '',
  additionalRatePerKg: '',
  fuelSurchargePercent: 0,
  handlingFee: 0,
  customsClearanceFee: 0,
  insurancePercent: 0,
  taxPercent: 18,
  dutiesMode: 'DDU',
  isActive: true,
}

const regionOptions = ['Europe', 'Asia', 'Middle East', 'North America', 'South America', 'Africa', 'Oceania']

const InternationalPricingManagement = () => {
  const cardBg = useColorModeValue('white', 'gray.800')
  const borderColor = useColorModeValue('gray.200', 'gray.700')
  const softBg = useColorModeValue('purple.50', 'whiteAlpha.100')
  const tableHeadBg = useColorModeValue('gray.50', 'gray.900')
  const { isOpen, onOpen, onClose } = useDisclosure()
  const { isOpen: isZonesOpen, onOpen: onZonesOpen, onClose: onZonesClose } = useDisclosure()
  const { isOpen: isZoneEditOpen, onOpen: onZoneEditOpen, onClose: onZoneEditClose } = useDisclosure()
  const { isOpen: isZoneRatesOpen, onOpen: onZoneRatesOpen, onClose: onZoneRatesClose } = useDisclosure()
  const [editing, setEditing] = useState(null)
  const [isCreating, setIsCreating] = useState(false)
  const [destinationTemplate, setDestinationTemplate] = useState('new')
  const [search, setSearch] = useState('')
  const [region, setRegion] = useState('All regions')
  const [zone, setZone] = useState('All zones')
  const [courier, setCourier] = useState('All couriers')
  const [status, setStatus] = useState('Active')
  const toast = useToast()
  const queryClient = useQueryClient()
  const [zoneForm, setZoneForm] = useState({ id: null, code: '', name: '', description: '', countryCodes: [], isActive: true })
  const [selectedZone, setSelectedZone] = useState(null)
  const [zoneRateForm, setZoneRateForm] = useState({ ...emptyRate, courierName: '' })

  const { data: rates = [], isLoading, isError } = useQuery({
    queryKey: ['international-rates'],
    queryFn: internationalRatesService.list,
  })

  const { data: zones = [], isLoading: zonesLoading } = useQuery({
    queryKey: ['international-zones'],
    queryFn: internationalRatesService.listZones,
  })

  const updateRate = useMutation({
    mutationFn: ({ id, payload }) => internationalRatesService.update(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['international-rates'] })
      toast({ title: 'International rate updated', status: 'success', duration: 2500 })
      onClose()
    },
    onError: (error) =>
      toast({
        title: 'Rate could not be saved',
        description: error?.response?.data?.message || error.message,
        status: 'error',
        duration: 4000,
      }),
  })

  const createRate = useMutation({
    mutationFn: internationalRatesService.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['international-rates'] })
      toast({ title: 'International rate card added', status: 'success', duration: 2500 })
      onClose()
    },
    onError: (error) =>
      toast({
        title: 'Rate card could not be added',
        description: error?.response?.data?.message || error.message,
        status: 'error',
        duration: 4000,
      }),
  })

  const refreshInternationalPricing = () => {
    queryClient.invalidateQueries({ queryKey: ['international-rates'] })
    queryClient.invalidateQueries({ queryKey: ['international-zones'] })
  }

  const saveZoneMutation = useMutation({
    mutationFn: (payload) => payload.id
      ? internationalRatesService.updateZone(payload.id, payload)
      : internationalRatesService.createZone(payload),
    onSuccess: () => {
      refreshInternationalPricing()
      onZoneEditClose()
      toast({ title: 'International zone saved', status: 'success', duration: 2500 })
    },
    onError: (error) => toast({ title: 'Zone could not be saved', description: error?.response?.data?.message || error.message, status: 'error' }),
  })

  const deleteZoneMutation = useMutation({
    mutationFn: internationalRatesService.deleteZone,
    onSuccess: () => {
      refreshInternationalPricing()
      toast({ title: 'International zone deleted', status: 'success', duration: 2500 })
    },
    onError: (error) => toast({ title: 'Zone could not be deleted', description: error?.response?.data?.message || error.message, status: 'error' }),
  })

  const saveZoneRatesMutation = useMutation({
    mutationFn: ({ id, payload }) => internationalRatesService.updateZoneRates(id, payload),
    onSuccess: (result) => {
      refreshInternationalPricing()
      onZoneRatesClose()
      toast({ title: `${result.updated || 0} rate cards updated`, status: 'success', duration: 3000 })
    },
    onError: (error) => toast({ title: 'Zone rates could not be saved', description: error?.response?.data?.message || error.message, status: 'error' }),
  })

  const regions = useMemo(() => [...new Set(rates.map((item) => item.region))], [rates])
  const couriers = useMemo(() => [...new Set(rates.map((item) => item.displayCourierName || item.courierName))], [rates])
  const destinations = useMemo(() => {
    const byCode = new Map()
    rates.forEach((item) => {
      if (!byCode.has(item.countryCode)) {
        byCode.set(item.countryCode, {
          countryCode: item.countryCode,
          countryName: item.countryName,
          region: item.region,
          zoneId: item.zoneId || '',
        })
      }
    })
    return [...byCode.values()].sort((a, b) => a.countryName.localeCompare(b.countryName))
  }, [rates])
  const filteredRates = useMemo(() => {
    const term = search.trim().toLowerCase()
    return rates.filter((item) => {
      const matchesSearch =
        !term ||
        item.countryName.toLowerCase().includes(term) ||
        item.countryCode.toLowerCase().includes(term) ||
        (item.displayCourierName || item.courierName).toLowerCase().includes(term)
      return (
        matchesSearch &&
        (region === 'All regions' || item.region === region) &&
        (zone === 'All zones' || String(item.zoneId || '') === zone) &&
        (courier === 'All couriers' || (item.displayCourierName || item.courierName) === courier) &&
        (status === 'All' || item.isActive === (status === 'Active'))
      )
    })
  }, [rates, search, region, zone, courier, status])

  const openEditor = (rate) => {
    setIsCreating(false)
    setEditing({ ...rate })
    onOpen()
  }

  const openCreator = () => {
    setIsCreating(true)
    setDestinationTemplate('new')
    setEditing({ ...emptyRate })
    onOpen()
  }

  const chooseDestination = (code) => {
    setDestinationTemplate(code)
    if (code === 'new') {
      setEditing((current) => ({ ...current, countryCode: '', countryName: '', region: 'Europe', zoneId: '' }))
      return
    }
    const destination = destinations.find((item) => item.countryCode === code)
    if (destination) setEditing((current) => ({ ...current, ...destination }))
  }

  const updateField = (field, value) => setEditing((current) => ({ ...current, [field]: value }))

  const openZoneEditor = (item = null) => {
    setZoneForm(item
      ? { ...item, countryCodes: item.countryCodes || [] }
      : { id: null, code: '', name: '', description: '', countryCodes: [], isActive: true })
    onZoneEditOpen()
  }

  const saveZone = () => {
    if (!zoneForm.code.trim() || !zoneForm.name.trim()) {
      toast({ title: 'Zone code and name are required', status: 'warning' })
      return
    }
    saveZoneMutation.mutate(zoneForm)
  }

  const removeZone = (item) => {
    if (window.confirm(`Delete international zone ${item.name}? Its rate cards will remain unassigned.`)) {
      deleteZoneMutation.mutate(item.id)
    }
  }

  const openZoneRates = (item) => {
    const current = rates.find((rate) => rate.zoneId === item.id) || emptyRate
    setSelectedZone(item)
    setZoneRateForm({ ...emptyRate, ...current, courierName: '' })
    onZoneRatesOpen()
  }

  const saveZoneRates = () => {
    const payload = { ...zoneRateForm }
    numericFields.forEach(([field]) => { payload[field] = Number(payload[field]) })
    if (payload.baseWeightKg <= 0 || payload.baseRate <= 0) {
      toast({ title: 'Base weight and base rate must be greater than zero', status: 'warning' })
      return
    }
    saveZoneRatesMutation.mutate({ id: selectedZone.id, payload })
  }

  const save = () => {
    const payload = { ...editing }
    numericFields.forEach(([field]) => {
      payload[field] = Number(payload[field])
    })
    if (isCreating) {
      if (!payload.countryName?.trim() || !/^[A-Za-z]{2}$/.test(payload.countryCode || '')) {
        toast({ title: 'Enter a country name and valid 2-letter ISO code', status: 'warning', duration: 3000 })
        return
      }
      if (!payload.courierName?.trim() || !payload.serviceType?.trim()) {
        toast({ title: 'Courier name and service type are required', status: 'warning', duration: 3000 })
        return
      }
      if (payload.baseWeightKg <= 0 || payload.baseRate <= 0) {
        toast({ title: 'Base weight and base rate must be greater than zero', status: 'warning', duration: 3000 })
        return
      }
      createRate.mutate(payload)
    } else {
      updateRate.mutate({ id: editing.id, payload })
    }
  }

  const activeCount = rates.filter((item) => item.isActive).length
  const countryCount = new Set(rates.map((item) => item.countryCode)).size

  return (
    <Box pt={{ base: '130px', md: '80px' }} px={{ base: 4, md: 6 }} pb={10}>
      <Flex justify="space-between" align={{ base: 'flex-start', lg: 'center' }} gap={4} mb={6} direction={{ base: 'column', lg: 'row' }}>
        <Box>
          <Flex align="center" gap={3} mb={2}>
            <Flex w="42px" h="42px" align="center" justify="center" borderRadius="12px" bg="purple.500" color="white">
              <IconGlobe size={23} />
            </Flex>
            <Heading size="lg">International Pricing</Heading>
          </Flex>
          <Text color="gray.600" fontSize="sm">
            Country-wise courier rates, export charges and tax settings in one place
          </Text>
        </Box>
        <Flex align="center" gap={3} wrap="wrap">
          <Badge px={4} py={2} borderRadius="full" colorScheme="purple" textTransform="none" fontSize="sm">
            Rates from India · INR
          </Badge>
          <Button variant="outline" colorScheme="purple" leftIcon={<IconMapPin size={18} />} onClick={onZonesOpen}>
            Manage zones
          </Button>
          <Button colorScheme="purple" leftIcon={<IconPlus size={18} />} onClick={openCreator}>
            Add rate card
          </Button>
        </Flex>
      </Flex>

      <SimpleGrid columns={{ base: 1, sm: 2, xl: 4 }} spacing={4} mb={6}>
        <Stat bg={cardBg} borderWidth="1px" borderColor={borderColor} borderRadius="xl" p={5}>
          <StatLabel color="gray.500">Countries covered</StatLabel>
          <StatNumber>{countryCount}</StatNumber>
          <StatHelpText mb={0}>Europe + key global markets</StatHelpText>
        </Stat>
        <Stat bg={cardBg} borderWidth="1px" borderColor={borderColor} borderRadius="xl" p={5}>
          <StatLabel color="gray.500">Courier services</StatLabel>
          <StatNumber>{couriers.length}</StatNumber>
          <StatHelpText mb={0}>Independent rate cards</StatHelpText>
        </Stat>
        <Stat bg={cardBg} borderWidth="1px" borderColor={borderColor} borderRadius="xl" p={5}>
          <StatLabel color="gray.500">Active rate cards</StatLabel>
          <StatNumber>{activeCount}</StatNumber>
          <StatHelpText mb={0}>Ready for quotations</StatHelpText>
        </Stat>
        <Stat bg={softBg} borderWidth="1px" borderColor="purple.200" borderRadius="xl" p={5}>
          <StatLabel color="purple.600">Default export tax</StatLabel>
          <StatNumber>18%</StatNumber>
          <StatHelpText mb={0}>Editable per courier & country</StatHelpText>
        </Stat>
      </SimpleGrid>

      <Box bg={cardBg} borderWidth="1px" borderColor={borderColor} borderRadius="xl" overflow="hidden" shadow="sm">
        <Flex p={5} gap={3} direction={{ base: 'column', xl: 'row' }} borderBottomWidth="1px" borderColor={borderColor}>
          <InputGroup flex="2">
            <InputLeftElement pointerEvents="none"><IconSearch size={18} color="#718096" /></InputLeftElement>
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search country, code or courier" />
          </InputGroup>
          <Select value={region} onChange={(event) => setRegion(event.target.value)} flex="1">
            <option>All regions</option>
            {regions.map((item) => <option key={item}>{item}</option>)}
          </Select>
          <Select value={zone} onChange={(event) => setZone(event.target.value)} flex="1">
            <option>All zones</option>
            {zones.map((item) => <option key={item.id} value={String(item.id)}>{item.code} · {item.name}</option>)}
          </Select>
          <Select value={courier} onChange={(event) => setCourier(event.target.value)} flex="1">
            <option>All couriers</option>
            {couriers.map((item) => <option key={item}>{item}</option>)}
          </Select>
          <Select value={status} onChange={(event) => setStatus(event.target.value)} maxW={{ xl: '160px' }}>
            <option>Active</option><option>Inactive</option><option>All</option>
          </Select>
        </Flex>

        {isLoading ? (
          <Flex minH="300px" align="center" justify="center"><Spinner color="purple.500" size="lg" /></Flex>
        ) : isError ? (
          <Flex minH="240px" align="center" justify="center" direction="column" gap={2}>
            <Text fontWeight="700">International rates are temporarily unavailable</Text>
            <Text color="gray.500" fontSize="sm">Please refresh after the backend deployment finishes.</Text>
          </Flex>
        ) : (
          <Box overflowX="auto">
            <Table variant="simple" size="sm" minW="1180px">
              <Thead bg={tableHeadBg}>
                <Tr>
                  <Th>Destination</Th><Th>Zone</Th><Th>Courier service</Th><Th isNumeric>Base slab</Th>
                  <Th isNumeric>Additional / kg</Th><Th isNumeric>Fuel</Th><Th isNumeric>Tax</Th>
                  <Th>Duties</Th><Th>Status</Th><Th textAlign="right">Action</Th>
                </Tr>
              </Thead>
              <Tbody>
                {filteredRates.map((rate) => (
                  <Tr key={rate.id} _hover={{ bg: softBg }}>
                    <Td>
                      <Flex align="center" gap={3}>
                        <Text fontSize="xl">{countryFlag(rate.countryCode)}</Text>
                        <Box><Text fontWeight="700">{rate.countryName}</Text><Text fontSize="xs" color="gray.500">{rate.region} · {rate.countryCode}</Text></Box>
                      </Flex>
                    </Td>
                    <Td><Badge colorScheme={rate.zoneId ? 'purple' : 'gray'}>{rate.zoneCode || 'Unassigned'}</Badge></Td>
                    <Td><Text fontWeight="600">{rate.displayCourierName || rate.courierName}</Text><Text fontSize="xs" color="gray.500">{rate.serviceType}</Text></Td>
                    <Td isNumeric><Text fontWeight="700">{money(rate.baseRate, rate.currency)}</Text><Text fontSize="xs" color="gray.500">up to {rate.baseWeightKg} kg</Text></Td>
                    <Td isNumeric>{money(rate.additionalRatePerKg, rate.currency)}</Td>
                    <Td isNumeric>{rate.fuelSurchargePercent}%</Td>
                    <Td isNumeric>{rate.taxPercent}%</Td>
                    <Td><Badge colorScheme={rate.dutiesMode === 'DDP' ? 'green' : 'orange'}>{rate.dutiesMode}</Badge></Td>
                    <Td><Badge colorScheme={rate.isActive ? 'green' : 'gray'}>{rate.isActive ? 'Active' : 'Paused'}</Badge></Td>
                    <Td textAlign="right"><Button size="sm" variant="outline" colorScheme="purple" leftIcon={<IconEdit size={15} />} onClick={() => openEditor(rate)}>Edit</Button></Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>
            {!filteredRates.length && <Text textAlign="center" color="gray.500" py={12}>No rate cards match these filters.</Text>}
          </Box>
        )}
      </Box>

      <Box mt={5} p={4} borderRadius="lg" bg="blue.50" color="blue.900" borderWidth="1px" borderColor="blue.100">
        <Flex gap={3} align="flex-start"><IconShieldCheck size={21} /><Text fontSize="sm"><b>Tax note:</b> 18% is a configurable shipping GST placeholder. Destination customs duty and import tax vary by product, HS code and shipment value; choose DDU or DDP per rate card and confirm the final duty during booking.</Text></Flex>
      </Box>

      <Modal isOpen={isOpen} onClose={onClose} size="3xl" scrollBehavior="inside">
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>
            <Flex align="center" gap={3}>
              <IconPlaneDeparture size={22} />
              {isCreating ? 'Add international rate card' : `Edit ${editing?.countryName} · ${editing?.displayCourierName || editing?.courierName}`}
            </Flex>
          </ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            {editing && (
              <Grid templateColumns={{ base: '1fr', md: 'repeat(2, 1fr)' }} gap={5}>
                {isCreating && (
                  <>
                    <GridItem colSpan={{ base: 1, md: 2 }}>
                      <FormControl>
                        <FormLabel>Destination</FormLabel>
                        <Select value={destinationTemplate} onChange={(e) => chooseDestination(e.target.value)}>
                          <option value="new">Add a new country</option>
                          {destinations.map((item) => (
                            <option key={item.countryCode} value={item.countryCode}>
                              {item.countryName} ({item.countryCode})
                            </option>
                          ))}
                        </Select>
                        <Text mt={1} fontSize="xs" color="gray.500">
                          Select an existing destination or add any country using its ISO code.
                        </Text>
                      </FormControl>
                    </GridItem>
                    <GridItem><FormControl isRequired><FormLabel>Country name</FormLabel><Input value={editing.countryName} onChange={(e) => updateField('countryName', e.target.value)} placeholder="e.g. Brazil" /></FormControl></GridItem>
                    <GridItem><FormControl isRequired><FormLabel>Country code</FormLabel><Input value={editing.countryCode} maxLength={2} textTransform="uppercase" onChange={(e) => updateField('countryCode', e.target.value.toUpperCase())} placeholder="e.g. BR" /></FormControl></GridItem>
                    <GridItem><FormControl isRequired><FormLabel>Region</FormLabel><Select value={editing.region} onChange={(e) => updateField('region', e.target.value)}>{regionOptions.map((item) => <option key={item}>{item}</option>)}</Select></FormControl></GridItem>
                    <GridItem><FormControl isRequired><FormLabel>Courier</FormLabel><Input list="international-couriers" value={editing.courierName} onChange={(e) => updateField('courierName', e.target.value)} placeholder="e.g. DHL Express" /><datalist id="international-couriers">{couriers.map((item) => <option key={item} value={item} />)}</datalist></FormControl></GridItem>
                    <GridItem colSpan={{ base: 1, md: 2 }}><FormControl isRequired><FormLabel>Service name</FormLabel><Input value={editing.serviceType} onChange={(e) => updateField('serviceType', e.target.value)} placeholder="e.g. Express Worldwide" /></FormControl></GridItem>
                  </>
                )}
                <GridItem colSpan={{ base: 1, md: 2 }}>
                  <FormControl>
                    <FormLabel>International zone</FormLabel>
                    <Select value={editing.zoneId || ''} onChange={(e) => updateField('zoneId', e.target.value)}>
                      <option value="">Unassigned</option>
                      {zones.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
                    </Select>
                  </FormControl>
                </GridItem>
                <GridItem><FormControl><FormLabel>Currency</FormLabel><Select value={editing.currency} onChange={(e) => updateField('currency', e.target.value)}><option>INR</option><option>USD</option><option>EUR</option><option>GBP</option></Select></FormControl></GridItem>
                <GridItem><FormControl><FormLabel>Duties model</FormLabel><Select value={editing.dutiesMode} onChange={(e) => updateField('dutiesMode', e.target.value)}><option value="DDU">DDU · Receiver pays duties</option><option value="DDP">DDP · Sender pays duties</option></Select></FormControl></GridItem>
                {numericFields.map(([field, label]) => (
                  <GridItem key={field}><FormControl isRequired={field === 'baseWeightKg' || field === 'baseRate'}><FormLabel>{label}</FormLabel><Input type="number" min={field === 'baseWeightKg' || field === 'baseRate' ? '0.01' : '0'} step="0.01" value={editing[field]} onChange={(e) => updateField(field, e.target.value)} /></FormControl></GridItem>
                ))}
                <GridItem colSpan={{ base: 1, md: 2 }}><Checkbox isChecked={editing.isActive} onChange={(e) => updateField('isActive', e.target.checked)} colorScheme="purple">Rate card is active and available for quotation</Checkbox></GridItem>
              </Grid>
            )}
          </ModalBody>
          <ModalFooter gap={3}><Button variant="ghost" onClick={onClose}>Cancel</Button><Button colorScheme="purple" onClick={save} isLoading={updateRate.isPending || createRate.isPending}>{isCreating ? 'Add rate card' : 'Save rate card'}</Button></ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={isZonesOpen} onClose={onZonesClose} size="6xl" scrollBehavior="inside">
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>
            <Flex justify="space-between" align="center" pr={10}>
              <Flex align="center" gap={2}><IconMapPin size={22} />International zones</Flex>
              <Button size="sm" colorScheme="purple" leftIcon={<IconPlus size={16} />} onClick={() => openZoneEditor()}>
                Add zone
              </Button>
            </Flex>
          </ModalHeader>
          <ModalCloseButton />
          <ModalBody pb={6}>
            <Text fontSize="sm" color="gray.600" mb={4}>Group destination countries into zones, then apply one rate setup to every country in that zone.</Text>
            {zonesLoading ? <Flex justify="center" py={12}><Spinner color="purple.500" /></Flex> : (
              <Box borderWidth="1px" borderRadius="lg" overflowX="auto">
                <Table size="sm">
                  <Thead bg={tableHeadBg}><Tr><Th>Code</Th><Th>Zone</Th><Th>Countries</Th><Th>Rate cards</Th><Th textAlign="right">Actions</Th></Tr></Thead>
                  <Tbody>
                    {zones.map((item) => (
                      <Tr key={item.id}>
                        <Td><Badge colorScheme="purple">{item.code}</Badge></Td>
                        <Td><Text fontWeight="700">{item.name}</Text><Text fontSize="xs" color="gray.500">{item.description}</Text></Td>
                        <Td>{item.countryCount}</Td><Td>{item.rateCount}</Td>
                        <Td><Flex justify="flex-end" gap={2}>
                          <Button size="xs" colorScheme="purple" leftIcon={<IconSettings size={14} />} onClick={() => openZoneRates(item)}>Set rates</Button>
                          <Button size="xs" variant="outline" leftIcon={<IconEdit size={14} />} onClick={() => openZoneEditor(item)}>Edit</Button>
                          <Button size="xs" variant="ghost" colorScheme="red" leftIcon={<IconTrash size={14} />} onClick={() => removeZone(item)} isLoading={deleteZoneMutation.isPending}>Delete</Button>
                        </Flex></Td>
                      </Tr>
                    ))}
                  </Tbody>
                </Table>
                {!zones.length && <Text textAlign="center" color="gray.500" py={10}>No international zones yet.</Text>}
              </Box>
            )}
          </ModalBody>
        </ModalContent>
      </Modal>

      <Modal isOpen={isZoneEditOpen} onClose={onZoneEditClose} size="4xl" scrollBehavior="inside">
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>{zoneForm.id ? 'Edit international zone' : 'Add international zone'}</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            <Grid templateColumns={{ base: '1fr', md: '1fr 2fr' }} gap={4} mb={5}>
              <FormControl isRequired><FormLabel>Zone code</FormLabel><Input value={zoneForm.code} maxLength={20} textTransform="uppercase" onChange={(e) => setZoneForm((v) => ({ ...v, code: e.target.value.toUpperCase() }))} placeholder="e.g. Z1" /></FormControl>
              <FormControl isRequired><FormLabel>Zone name</FormLabel><Input value={zoneForm.name} onChange={(e) => setZoneForm((v) => ({ ...v, name: e.target.value }))} placeholder="e.g. Europe Zone 1" /></FormControl>
              <GridItem colSpan={{ base: 1, md: 2 }}><FormControl><FormLabel>Description</FormLabel><Textarea value={zoneForm.description} onChange={(e) => setZoneForm((v) => ({ ...v, description: e.target.value }))} /></FormControl></GridItem>
            </Grid>
            <FormControl>
              <FormLabel>Countries in this zone ({zoneForm.countryCodes.length})</FormLabel>
              <SimpleGrid columns={{ base: 1, sm: 2, md: 3 }} spacing={2} borderWidth="1px" borderRadius="lg" p={4} maxH="320px" overflowY="auto">
                {destinations.map((item) => (
                  <Checkbox key={item.countryCode} colorScheme="purple" isChecked={zoneForm.countryCodes.includes(item.countryCode)} onChange={(e) => setZoneForm((current) => ({
                    ...current,
                    countryCodes: e.target.checked
                      ? [...new Set([...current.countryCodes, item.countryCode])]
                      : current.countryCodes.filter((code) => code !== item.countryCode),
                  }))}>
                    {countryFlag(item.countryCode)} {item.countryName} ({item.countryCode})
                  </Checkbox>
                ))}
              </SimpleGrid>
              <Text fontSize="xs" color="gray.500" mt={2}>A country can belong to one international zone. Reassigning it here moves all of its courier rate cards.</Text>
            </FormControl>
          </ModalBody>
          <ModalFooter gap={3}><Button variant="ghost" onClick={onZoneEditClose}>Cancel</Button><Button colorScheme="purple" onClick={saveZone} isLoading={saveZoneMutation.isPending}>Save zone</Button></ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={isZoneRatesOpen} onClose={onZoneRatesClose} size="3xl" scrollBehavior="inside">
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Set rates · {selectedZone?.code} {selectedZone?.name}</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            <Text fontSize="sm" color="gray.600" mb={5}>Apply these values to all countries in this zone. Select a courier to update only that courier, or leave it on all couriers.</Text>
            <Grid templateColumns={{ base: '1fr', md: 'repeat(2, 1fr)' }} gap={5}>
              <GridItem colSpan={{ base: 1, md: 2 }}><FormControl><FormLabel>Courier scope</FormLabel><Select value={zoneRateForm.courierName || ''} onChange={(e) => setZoneRateForm((v) => ({ ...v, courierName: e.target.value }))}><option value="">All couriers in this zone</option>{couriers.map((item) => <option key={item}>{item}</option>)}</Select></FormControl></GridItem>
              <GridItem><FormControl><FormLabel>Currency</FormLabel><Select value={zoneRateForm.currency} onChange={(e) => setZoneRateForm((v) => ({ ...v, currency: e.target.value }))}><option>INR</option><option>USD</option><option>EUR</option><option>GBP</option></Select></FormControl></GridItem>
              <GridItem><FormControl><FormLabel>Duties model</FormLabel><Select value={zoneRateForm.dutiesMode} onChange={(e) => setZoneRateForm((v) => ({ ...v, dutiesMode: e.target.value }))}><option value="DDU">DDU · Receiver pays duties</option><option value="DDP">DDP · Sender pays duties</option></Select></FormControl></GridItem>
              {numericFields.map(([field, label]) => <GridItem key={field}><FormControl isRequired={field === 'baseWeightKg' || field === 'baseRate'}><FormLabel>{label}</FormLabel><Input type="number" min={field === 'baseWeightKg' || field === 'baseRate' ? '0.01' : '0'} step="0.01" value={zoneRateForm[field]} onChange={(e) => setZoneRateForm((v) => ({ ...v, [field]: e.target.value }))} /></FormControl></GridItem>)}
              <GridItem colSpan={{ base: 1, md: 2 }}><Checkbox colorScheme="purple" isChecked={zoneRateForm.isActive} onChange={(e) => setZoneRateForm((v) => ({ ...v, isActive: e.target.checked }))}>Keep updated rate cards active</Checkbox></GridItem>
            </Grid>
          </ModalBody>
          <ModalFooter gap={3}><Button variant="ghost" onClick={onZoneRatesClose}>Cancel</Button><Button colorScheme="purple" onClick={saveZoneRates} isLoading={saveZoneRatesMutation.isPending}>Apply zone rates</Button></ModalFooter>
        </ModalContent>
      </Modal>
    </Box>
  )
}

export default InternationalPricingManagement
