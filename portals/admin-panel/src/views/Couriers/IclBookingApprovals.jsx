import {
  Alert, AlertIcon, Badge, Box, Button, Checkbox, Divider, Flex, FormControl,
  FormLabel, Heading, Input, SimpleGrid, Spinner, Stack, Table,
  Tbody, Td, Text, Th, Thead, Tr, useToast, VStack,
} from '@chakra-ui/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from 'services/axios'
import { useMemo, useState } from 'react'
import { formatIclApprovalWeight } from 'utils/iclBookingApprovalFormat'

const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const referenceFor = (order) => `SB-${order.sellerPublicId}-${String(order.orderNumber || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 34)}`
const renewedReferenceFor = (order, previousReference) => {
  const previousSequence = Number(String(previousReference || '').match(/-R(\d+)$/i)?.[1] || 1)
  const suffix = `-R${previousSequence + 1}`
  return `${referenceFor(order).slice(0, 50 - suffix.length)}${suffix}`
}
const format = (value) => value === null || value === undefined || value === '' ? 'Not provided' : String(value)
const chargeMismatchFor = (authorization) => authorization?.providerResponse?.kind === 'charge_cap_mismatch'
  ? Number(authorization.providerResponse.currentCharge)
  : null
const providerAwbFor = (authorization) => String(authorization?.providerResponse?.awbNumber || '').trim()

const IclBookingApprovals = () => {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [selectedId, setSelectedId] = useState('')
  const [mappingConfirmed, setMappingConfirmed] = useState(false)
  const [draft, setDraft] = useState({})
  const queue = useQuery({
    queryKey: ['icl-booking-review-items'],
    queryFn: async () => (await api.get('/admin/couriers/icl-booking-authorizations')).data.data || [],
    refetchInterval: 30000,
  })
  const approveBooking = useMutation({
    mutationFn: (payload) => api.post('/admin/couriers/icl-booking-authorizations', payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['icl-booking-review-items'] })
      setMappingConfirmed(false)
      toast({ title: 'Single booking approved', description: 'The order-specific authorization is available until it expires or is claimed.', status: 'success', duration: 5000 })
    },
    onError: (error) => toast({ title: 'Approval failed', description: error.response?.data?.message || error.message, status: 'error', duration: 6000 }),
  })
  const items = queue.data || []
  const selected = useMemo(() => items.find((item) => item.order.id === selectedId) || items[0], [items, selectedId])

  const approve = (item) => {
    const current = draft[item.order.id] || {}
    const defaultReference = item.authorization
      ? renewedReferenceFor(item.order, item.authorization.customerReference)
      : referenceFor(item.order)
    const customerReference = String(current.customerReference || defaultReference).slice(0, 50)
    const suggestedCharge = chargeMismatchFor(item.authorization)
    const chargeCap = Number(current.chargeCap ?? (suggestedCharge ?? item.order.sellerCharge) ?? 0)
    if (!mappingConfirmed || !customerReference || !(chargeCap > 0)) {
      toast({ title: 'Review mapping, reference and exact charge cap first', status: 'warning', duration: 4500 })
      return
    }
    approveBooking.mutate({
      orderId: item.order.id, sellerId: item.order.sellerId, customerReference,
      chargeCap, confirmedChargeCap: chargeCap, mappingConfirmed: true, expiresInMinutes: 10,
    })
  }

  if (queue.isLoading) return <Flex p="8" justify="center"><Spinner /></Flex>
  if (queue.isError) return <Alert status="error"><AlertIcon />Could not load ICL review items. {queue.error?.response?.data?.message || queue.error.message}</Alert>

  return <VStack align="stretch" spacing={5}>
    <Box>
      <Heading size="lg">ICL booking approvals</Heading>
      <Text mt={2} color="gray.600">Review the saved international draft, documented ICL mapping and exact approved seller charge before creating a single-admin, order-specific authorization.</Text>
    </Box>
    <Alert status="warning" alignItems="flex-start"><AlertIcon mt="1" /><Box><Text fontWeight="700">This screen authorizes one booking; it does not submit a provider request.</Text><Text fontSize="sm">The seller’s normal shipment, customs, KYC, wallet and ICL mapping validation remains active. Do not approve a C2C or B2C shipment using a B2B mapping.</Text></Box></Alert>
    {!items.length ? <Alert status="info"><AlertIcon />No eligible international drafts or prior authorization records were found.</Alert> : <SimpleGrid columns={{ base: 1, xl: 2 }} spacing={5} alignItems="start">
      <Box borderWidth="1px" borderRadius="lg" overflow="hidden">
        <Flex p={4} justify="space-between" align="center"><Heading size="sm">Drafts and reconciliation</Heading><Button size="sm" onClick={() => queue.refetch()}>Refresh</Button></Flex>
        <Table size="sm" variant="simple"><Thead><Tr><Th>Order / seller</Th><Th>Classification</Th><Th>Status</Th><Th>Seller charge</Th></Tr></Thead><Tbody>
          {items.map((item) => <Tr key={item.order.id} bg={selected?.order.id === item.order.id ? 'purple.50' : undefined} cursor="pointer" onClick={() => { setSelectedId(item.order.id); setMappingConfirmed(false) }}>
            <Td><Text fontWeight="700">{item.order.orderNumber}</Text><Text fontSize="xs" color="gray.600">Seller {item.order.sellerPublicId} · {item.order.sellerEmail}</Text></Td>
            <Td>{format(item.order.businessType)}<Text fontSize="xs">CSB {format(item.order.csbType)}</Text></Td>
            <Td><Badge colorScheme={item.authorization?.status === 'uncertain' ? 'orange' : item.authorization?.status === 'approved' ? 'green' : 'gray'}>{item.authorization?.status || item.order.status}</Badge></Td>
            <Td>{money(item.order.sellerCharge)}</Td>
          </Tr>)}
        </Tbody></Table>
      </Box>
      {selected && <Stack spacing={4} borderWidth="1px" borderRadius="lg" p={4}>
        <Flex justify="space-between" align="start"><Box><Heading size="md">{selected.order.orderNumber}</Heading><Text color="gray.600">Seller {selected.order.sellerPublicId} · {selected.order.sellerEmail}</Text></Box><Badge colorScheme={selected.authorization?.status === 'uncertain' ? 'orange' : 'purple'}>{selected.authorization?.status || selected.order.status}</Badge></Flex>
        <Divider />
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
          <Box><Text fontWeight="700">Shipment and destination</Text><Text>Type: {format(selected.order.businessType)} · CSB: {format(selected.order.csbType)}</Text><Text>Export reason: {format(selected.order.exportReason)}</Text><Text>Consignee: {format(selected.order.destination?.recipient)} · {format(selected.order.destination?.phone)}</Text><Text>{format(selected.order.destination?.address)} {selected.order.destination?.address2 || ''}</Text><Text>{format(selected.order.destination?.city)}, {format(selected.order.destination?.state)}, {format(selected.order.destination?.postalCode)} · {format(selected.order.destination?.country)}</Text><Text>Courier: {format(selected.order.courierPartner)} · service: {format(selected.order.shippingMode)}</Text><Text>Weight: {formatIclApprovalWeight(selected.order.weight)} · dimensions: {format(selected.order.dimensions?.length)} × {format(selected.order.dimensions?.breadth)} × {format(selected.order.dimensions?.height)} cm</Text></Box>
          <Box><Text fontWeight="700">Invoice and charge</Text><Text>Invoice: {format(selected.order.invoiceNumber)} · date: {format(selected.order.invoiceDate)}</Text><Text>Invoice amount: {money(selected.order.invoiceAmount)}</Text><Text>Seller charge: {money(selected.order.sellerCharge)}</Text><Text>Charge is a ShipBees seller amount; it is not an ICL quote.</Text><Text>Existing AWB: {format(selected.order.awbNumber)}</Text></Box>
        </SimpleGrid>
        <Box><Text fontWeight="700">Products and customs review</Text><Text fontSize="sm" whiteSpace="pre-wrap">{JSON.stringify(selected.order.products || [], null, 2)}</Text><Text fontSize="sm">Invoice terms: {format(selected.order.internationalDetails?.invoiceTerms)} · format: {format(selected.order.internationalDetails?.invoiceFormat)} · commercial: {format(selected.order.internationalDetails?.commercial ?? selected.order.internationalDetails?.isCommercial)}</Text></Box>
        <Box><Text fontWeight="700">Documents</Text><Text>Shipper document: {format(selected.order.internationalDetails?.documentType)} · number: {format(selected.order.internationalDetails?.documentNumber)}</Text><Text>Consignee document: {format(selected.order.internationalDetails?.consigneeDocumentType)} · number: {format(selected.order.internationalDetails?.consigneeDocumentNumber)}</Text><Text>KYC type: {format(selected.order.internationalDetails?.kycDocumentType)} · uploaded: {selected.order.internationalDetails?.kycDocumentUploaded ? 'yes' : 'no'}</Text><Text fontSize="xs" color="gray.600">Document files and private storage keys are not shown here.</Text></Box>
        <Divider />
        {selected.authorization ? <Stack spacing={3}>
          <Text><b>Customer reference:</b> {selected.authorization.customerReference} · <b>cap:</b> {money(selected.authorization.chargeCap)} · <b>expires:</b> {new Date(selected.authorization.expiresAt).toLocaleString()}</Text>
          <Text><b>Authorized by admin:</b> {selected.authorization.firstApproverId} · <b>mapping confirmed:</b> {selected.authorization.mappingConfirmed ? 'yes' : 'no'}</Text>
          {selected.authorization.status === 'pending_second_approval' && <Alert status="info"><AlertIcon />This authorization was created under the previous approval flow. It expires at the time shown; then review and create a fresh single-admin authorization.</Alert>}
          {selected.authorization.providerError && <Alert status={selected.authorization.status === 'uncertain' ? 'warning' : 'error'}><AlertIcon /><Box><Text fontWeight="700">{selected.authorization.providerResponse?.kind === 'charge_cap_mismatch' ? 'Pre-booking charge check' : 'Provider result'}</Text><Text>{selected.authorization.providerError}</Text>{selected.authorization.status === 'uncertain' && <Text fontSize="sm">Do not retry an uncertain request. Reconcile this reference with ICL first.</Text>}</Box></Alert>}
          {providerAwbFor(selected.authorization) && !selected.order.awbNumber && <Alert status="warning"><AlertIcon /><Box><Text fontWeight="700">ICL returned an AWB; local order needs reconciliation</Text><Text>AWB {providerAwbFor(selected.authorization)} is attached to this ICL customer reference. Do not approve or submit another booking for this order.</Text></Box></Alert>}
          {selected.authorization.providerResponse && selected.authorization.providerResponse.kind !== 'charge_cap_mismatch' && <Box><Text fontWeight="700">Sanitized provider response</Text><Text fontSize="sm" whiteSpace="pre-wrap">{JSON.stringify(selected.authorization.providerResponse, null, 2)}</Text></Box>}
          {selected.authorization.status === 'uncertain' && <Alert status="warning"><AlertIcon />Booking result is uncertain; reference and reserved funds remain held pending reconciliation.</Alert>}
          {selected.authorization.status === 'succeeded' && <Alert status="success"><AlertIcon />Provider success recorded · AWB {format(selected.authorization.providerResponse?.awbNumber)}</Alert>}
          {(selected.authorization.status === 'rejected' || (['pending_second_approval', 'approved'].includes(selected.authorization.status) && new Date(selected.authorization.expiresAt).getTime() <= Date.now())) && selected.order.status === 'draft' && !selected.order.awbNumber && !providerAwbFor(selected.authorization) && <Stack spacing={3}>
            <Alert status="info"><AlertIcon />{selected.authorization.providerResponse?.kind === 'charge_cap_mismatch'
              ? `Current wallet charge is ${money(selected.authorization.providerResponse.currentCharge)}; the previous approved cap was ${money(selected.authorization.providerResponse.approvedCharge)}. No funds were reserved and no ICL request was sent. Recheck the current quote and approve the exact charge below.`
              : 'This authorization is closed or expired. Review the unchanged draft and create a fresh single-admin authorization.'}</Alert>
            <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
              <FormControl><FormLabel>New ICL customer reference</FormLabel><Input value={draft[selected.order.id]?.customerReference ?? renewedReferenceFor(selected.order, selected.authorization.customerReference)} onChange={(event) => setDraft((prev) => ({ ...prev, [selected.order.id]: { ...prev[selected.order.id], customerReference: event.target.value } }))} maxLength={50} /></FormControl>
              <FormControl><FormLabel>Exact seller charge cap (INR)</FormLabel><Input type="number" min="0.01" step="0.01" value={draft[selected.order.id]?.chargeCap ?? chargeMismatchFor(selected.authorization) ?? selected.order.sellerCharge ?? ''} onChange={(event) => setDraft((prev) => ({ ...prev, [selected.order.id]: { ...prev[selected.order.id], chargeCap: event.target.value } }))} /></FormControl>
            </SimpleGrid>
            <Checkbox isChecked={mappingConfirmed} onChange={(event) => setMappingConfirmed(event.target.checked)}>I reviewed an authorized ICL reference for this exact {format(selected.order.businessType)} / CSB {format(selected.order.csbType)} combination and confirm the exact charge cap shown.</Checkbox>
            <Button colorScheme="purple" isLoading={approveBooking.isPending} isDisabled={!mappingConfirmed} onClick={() => approve(selected)}>Approve one booking</Button>
          </Stack>}
        </Stack> : <Stack spacing={3}>
          <Alert status="info"><AlertIcon />Approval creates a ten-minute authorization for this order and customer reference. It will not submit a shipment.</Alert>
          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
            <FormControl><FormLabel>Proposed unique ICL reference</FormLabel><Input value={draft[selected.order.id]?.customerReference ?? referenceFor(selected.order)} onChange={(event) => setDraft((prev) => ({ ...prev, [selected.order.id]: { ...prev[selected.order.id], customerReference: event.target.value } }))} maxLength={50} /></FormControl>
            <FormControl><FormLabel>Exact seller charge cap (INR)</FormLabel><Input type="number" min="0.01" step="0.01" value={draft[selected.order.id]?.chargeCap ?? selected.order.sellerCharge ?? ''} onChange={(event) => setDraft((prev) => ({ ...prev, [selected.order.id]: { ...prev[selected.order.id], chargeCap: event.target.value } }))} /></FormControl>
          </SimpleGrid>
          <Checkbox isChecked={mappingConfirmed} onChange={(event) => setMappingConfirmed(event.target.checked)}>I reviewed an authorized ICL reference for this exact {format(selected.order.businessType)} / CSB {format(selected.order.csbType)} combination and confirm the exact charge cap shown.</Checkbox>
          <Button colorScheme="purple" isLoading={approveBooking.isPending} isDisabled={!mappingConfirmed || selected.order.status !== 'draft' || selected.order.awbNumber || !(Number(draft[selected.order.id]?.chargeCap ?? selected.order.sellerCharge) > 0)} onClick={() => approve(selected)}>Approve one booking</Button>
        </Stack>}
      </Stack>}
    </SimpleGrid>}
  </VStack>
}

export default IclBookingApprovals
