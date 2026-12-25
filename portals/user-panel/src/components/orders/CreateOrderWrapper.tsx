import { Box, Container, Stack, Tab, Tabs, Typography } from '@mui/material'
import { useEffect, useMemo, useState, type SyntheticEvent } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/auth/AuthContext'
import { getVisibleOrderTypes, type OrderBusinessType } from '../../utils/businessTypes'
import B2BOrderForm from './b2b/B2BOrderForm'
import B2COrderFormSteps from './b2c/B2COrderForm'

const getRequestedOrderType = (value: string | null): OrderBusinessType =>
  value === 'b2b' ? 'b2b' : 'b2c'

export type ShipmentScope = 'domestic' | 'international'

const getRequestedScope = (value: string | null): ShipmentScope =>
  value === 'international' ? 'international' : 'domestic'

const CreateOrderWrapper = () => {
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()
  const visibleOrderTypes = useMemo(
    () => getVisibleOrderTypes(user?.businessType),
    [user?.businessType],
  )
  const canCreateInternational = visibleOrderTypes.includes('b2c')
  const requestedType = getRequestedOrderType(searchParams.get('type'))
  const cloneCountry = String(
    (location.state as { cloneOrder?: { country?: string } } | null)?.cloneOrder?.country || '',
  ).trim()
  const routeScope = searchParams.has('scope')
    ? getRequestedScope(searchParams.get('scope'))
    : cloneCountry && cloneCountry.toLowerCase() !== 'india'
      ? 'international'
      : 'domestic'
  const requestedScope = routeScope === 'international' && !canCreateInternational
    ? 'domestic'
    : routeScope
  const initialType = visibleOrderTypes.includes(requestedType)
    ? requestedType
    : visibleOrderTypes[0]
  const [activeTab, setActiveTab] = useState<OrderBusinessType>(initialType)
  const [shipmentScope, setShipmentScope] = useState<ShipmentScope>(requestedScope)

  useEffect(() => {
    setShipmentScope(requestedScope)
    setActiveTab(
      requestedScope === 'international'
        ? 'b2c'
        : visibleOrderTypes.includes(requestedType)
          ? requestedType
          : visibleOrderTypes[0],
    )
  }, [requestedScope, requestedType, visibleOrderTypes])

  const updateRouteSelection = (scope: ShipmentScope, type: OrderBusinessType) => {
    const nextParams = new URLSearchParams(searchParams)
    nextParams.set('scope', scope)
    nextParams.set('type', type)
    setSearchParams(nextParams, { replace: true })
  }

  const handleScopeChange = (_event: SyntheticEvent, newValue: ShipmentScope) => {
    const nextType = newValue === 'international' ? 'b2c' : activeTab
    setShipmentScope(newValue)
    setActiveTab(nextType)
    updateRouteSelection(newValue, nextType)
  }

  const handleTabChange = (_event: SyntheticEvent, newValue: OrderBusinessType) => {
    setActiveTab(newValue)
    updateRouteSelection(shipmentScope, newValue)
  }

  return (
    <Container
      maxWidth={false}
      sx={{
        px: { xs: 0, sm: 0.25, md: 0.4 },
        py: 0,
        height: { md: 'calc(100dvh - 52px)' },
      }}
    >
      <Box
        sx={{
          flex: 1,
          bgcolor: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: { xs: 1.5, sm: 2 },
          boxShadow: '0 1px 6px rgba(0,0,0,0.05)',
          p: { xs: 0.65, sm: 0.75, md: 0.85 },
          minHeight: { xs: 'calc(100dvh - 52px)', md: '100%' },
          height: { md: '100%' },
          overflow: 'hidden',
        }}
      >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: 1,
              borderColor: 'divider',
              mb: 0.55,
              gap: 0.75,
              flexWrap: { xs: 'wrap', sm: 'nowrap' },
              minHeight: 30,
            }}
          >
            <Typography variant="body2" fontWeight={700} color="text.primary">
              Create Order
            </Typography>
            <Stack direction="row" spacing={{ xs: 0.5, sm: 1.25 }} alignItems="center">
              <Tabs
                value={shipmentScope}
                onChange={handleScopeChange}
                aria-label="shipment destination tabs"
                sx={tabStyles}
              >
                <Tab label="Domestic" value="domestic" />
                {canCreateInternational && <Tab label="International" value="international" />}
              </Tabs>
              {shipmentScope === 'domestic' && (
                <Tabs
                  value={activeTab}
                  onChange={handleTabChange}
                  aria-label="order type tabs"
                  sx={tabStyles}
                >
                  {visibleOrderTypes.includes('b2c') && <Tab label="B2C" value="b2c" />}
                  {visibleOrderTypes.includes('b2b') && <Tab label="B2B" value="b2b" />}
                </Tabs>
              )}
              {shipmentScope === 'international' && (
                <Typography variant="caption" fontWeight={700} color="text.secondary">
                  International Order
                </Typography>
              )}
            </Stack>
          </Box>

          <Box sx={{ height: { md: 'calc(100% - 36px)' }, minHeight: 0 }}>
            {activeTab === 'b2c' ? (
              <B2COrderFormSteps key={shipmentScope} shipmentScope={shipmentScope} />
            ) : (
              <B2BOrderForm />
            )}
          </Box>
        </Box>
    </Container>
  )
}

const tabStyles = {
  minHeight: 30,
  '& .MuiTab-root': {
    textTransform: 'none',
    fontWeight: 600,
    fontSize: '0.78rem',
    minHeight: 30,
    minWidth: 0,
    px: { xs: 0.75, sm: 1.1 },
  },
  '& .Mui-selected': { color: '#6B50F6' },
  '& .MuiTabs-indicator': { backgroundColor: '#6B50F6', height: 3 },
} as const

export default CreateOrderWrapper
