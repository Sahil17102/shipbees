import {
  Badge, Box, Button, Flex, FormControl, FormLabel, Input, SimpleGrid, Stack, Text, useToast,
} from '@chakra-ui/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { IconPlaneDeparture } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { updateIclCredentials, updateIclUatCredentials } from '../../services/courier.service'

const ENVIRONMENTS = {
  production: { title: 'FedEx International Production API', apiBase: 'https://cloud.iclinternational.in' },
  uat: { title: 'FedEx International UAT API', apiBase: 'https://uatcloud.iclinternational.in' },
}

const EnvironmentCard = ({ environment, credentials }) => {
  const toast = useToast()
  const queryClient = useQueryClient()
  const config = ENVIRONMENTS[environment]
  const [form, setForm] = useState({ apiBase: config.apiBase, userId: '', customerCode: '', password: '' })

  useEffect(() => {
    setForm({ apiBase: config.apiBase, userId: credentials?.userId || '', customerCode: credentials?.customerCode || '', password: '' })
  }, [config.apiBase, credentials])

  const saveMutation = useMutation({
    mutationFn: environment === 'uat' ? updateIclUatCredentials : updateIclCredentials,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['courierCredentials'] })
      setForm((current) => ({ ...current, password: '' }))
      toast({ title: `${environment === 'uat' ? 'UAT' : 'Production'} credentials saved separately`, status: 'success' })
    },
    onError: (error) => toast({ title: 'Could not save FedEx credentials', description: error.message, status: 'error' }),
  })

  return (
    <Box borderWidth="1px" borderColor={environment === 'uat' ? 'purple.200' : 'blue.200'} bg={environment === 'uat' ? 'purple.50' : 'blue.50'} borderRadius="xl" p={{ base: 4, md: 6 }}>
      <Flex justify="space-between" align={{ base: 'flex-start', md: 'center' }} gap={3} mb={5} direction={{ base: 'column', md: 'row' }}>
        <Flex align="center" gap={3}>
          <Flex w="40px" h="40px" borderRadius="lg" bg={environment === 'uat' ? 'purple.700' : 'blue.700'} color="white" align="center" justify="center"><IconPlaneDeparture size={22} /></Flex>
          <Box><Text fontWeight="800">{config.title}</Text><Text fontSize="sm" color="gray.600">Credentials are isolated from the other environment.</Text></Box>
        </Flex>
        <Badge colorScheme={credentials?.configured ? 'orange' : 'red'} px={3} py={1} borderRadius="full">{credentials?.configured ? 'Configured / untested' : 'Setup required'}</Badge>
      </Flex>
      <SimpleGrid columns={{ base: 1, md: 2, xl: 4 }} spacing={4}>
        <FormControl><FormLabel>API Base URL</FormLabel><Input bg="gray.100" value={form.apiBase} isReadOnly /></FormControl>
        <FormControl><FormLabel>User ID</FormLabel><Input bg="white" value={form.userId} onChange={(e) => setForm((value) => ({ ...value, userId: e.target.value }))} /></FormControl>
        <FormControl><FormLabel>Customer code</FormLabel><Input bg="white" value={form.customerCode} onChange={(e) => setForm((value) => ({ ...value, customerCode: e.target.value }))} /></FormControl>
        <FormControl><FormLabel>Password</FormLabel><Input bg="white" type="password" value={form.password} placeholder={credentials?.hasPassword ? 'Leave blank to keep saved password' : 'Enter environment-specific password'} onChange={(e) => setForm((value) => ({ ...value, password: e.target.value }))} /></FormControl>
      </SimpleGrid>
      <Button mt={4} colorScheme={environment === 'uat' ? 'purple' : 'blue'} onClick={() => saveMutation.mutate(form)} isLoading={saveMutation.isPending}>Save {environment === 'uat' ? 'UAT' : 'production'} credentials</Button>
      <Text mt={4} fontSize="xs" color="gray.600">No connection test is offered because the original ICL contract documents only an AWB booking endpoint. Saving and status display never send a provider request.</Text>
    </Box>
  )
}

const IclCredentialsPanel = ({ credentials, uatCredentials }) => (
  <Stack spacing={5}>
    <EnvironmentCard environment="production" credentials={credentials} />
    <EnvironmentCard environment="uat" credentials={uatCredentials} />
  </Stack>
)

export default IclCredentialsPanel
