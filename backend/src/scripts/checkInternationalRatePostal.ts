import assert from 'node:assert/strict'
import { selectInternationalRatesForPostalCode } from '../utils/internationalRatePostal'

const rates = [
  { courier_name: 'FedEx', service_type: 'International Priority' },
  { courier_name: 'DHL Express', service_type: 'Express Worldwide' },
  { courier_name: 'DilliKing', service_type: 'Self USA' },
]
const rules = [
  { courier_name: 'DilliKing', postal_pattern: '^10\\d{3}$' },
]

const withoutPostal = selectInternationalRatesForPostalCode(rates, rules, '')
assert.deepEqual(withoutPostal.rates.map((rate) => rate.courier_name), ['FedEx', 'DHL Express'])
assert.deepEqual(withoutPostal.hiddenCourierNames, ['DilliKing'])

const matchingPostal = selectInternationalRatesForPostalCode(rates, rules, '10001')
assert.deepEqual(matchingPostal.rates.map((rate) => rate.courier_name), [
  'FedEx',
  'DHL Express',
  'DilliKing',
])

const nonMatchingPostal = selectInternationalRatesForPostalCode(rates, rules, '90210')
assert.deepEqual(nonMatchingPostal.rates.map((rate) => rate.courier_name), ['FedEx', 'DHL Express'])

const selfWithoutRule = selectInternationalRatesForPostalCode(
  [{ courier_name: 'Self Network', service_type: 'Self Canada' }],
  [],
  'M5V 3L9',
)
assert.equal(selfWithoutRule.rates.length, 0)

console.log(JSON.stringify({
  ok: true,
  checks: [
    'country-wide couriers remain available without a postal code',
    'Self courier requires a matching configured postal rule',
    'non-matching postal code does not hide country-wide couriers',
    'unverified Self routes stay blocked',
  ],
}))
