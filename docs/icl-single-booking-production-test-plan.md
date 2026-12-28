# ShipBees ICL single booking production test

## Current inspection

- Production AWB endpoint is fixed to `https://cloud.iclinternational.in/api/v1/Awbentry/Awbentry`.
- Production credentials are loaded from the `icl` `courier_credentials` row first, then the `ICL_USER_ID`, `ICL_PASSWORD`, and `ICL_CUSTOMER_CODE` environment variables. Credential values were not inspected or printed. The local checkout has only `backend/.env.example`; live PM2 configuration and database credentials were not available here.
- `ICL_INTERNATIONAL_MAPPING_VERIFIED` is hard-coded to `false`. `validateIclBusinessFields` blocks every production request until dashboard GiftNew/Format mappings are verified. The current account API permission is also not verified.
- ICL booking uses one `axios.post` with a 60-second timeout and no automatic retry. A provider-side timeout can still leave an ambiguous outcome, so a timeout must not be retried automatically.
- Provider rejection handling currently reduces the response to a message. The response code and structured rejection fields are not durably attached to a draft.
- The service calls ICL before its final wallet transaction and wallet-balance check. A single-order gate must validate and reserve/confirm the approved seller debit before the provider call; an unconfirmed or unavailable rate is a hard stop.
- No genuine, unbooked candidate order or confirmed charge was supplied or available through this local checkout. The prior demo order must not be used.

## Proposed one-time authorization

Add an additive `icl_single_booking_authorizations` record, keyed to the exact `b2c_orders.id`, seller ID, and unique customer reference. Do not use a global seller flag or an environment switch that can open booking generally. Store:

- Two distinct authorized approver IDs, approval timestamps, exact order ID, seller ID, and customer reference.
- Exact approved wallet debit in INR, charge breakdown/source, and a short expiry.
- State: `approved`, `claimed`, `succeeded`, `rejected`, or `uncertain`, with timestamps and sanitized provider result fields.
- Unique constraints on order ID and customer reference.

At the provider boundary, after normal shipment, customs, KYC, document, rate, wallet and mapping validation, perform one atomic conditional claim (`approved` → `claimed`) matching the order, seller, reference, expiry, exact charge and current `draft`/no-AWB state. Only the process that claims the row may submit. A repeated click, concurrent request or later retry sees a non-approved state and stops before ICL.

Send the same unique customer reference once. Persist an allowlisted response summary: HTTP outcome, `ResponseCode`, `Status`, `ErrorCode`, `APIStatus`, `APIError`, provider `Error[].Description`, `RefNo`, `RefNoExists`, and `AWBNo`. Do not persist credentials, request PII, KYC content, or base64 label data in diagnostic logs. Record explicit provider rejection as `rejected`; record a timeout or connection loss after dispatch as `uncertain`. Never re-arm either state automatically. Reconcile `uncertain` against ICL using the same reference before any new authorization.

The existing global mapping guard stays closed until ICL confirms the exact mapping for the candidate's genuine classification and selected shipment values. A one-time authorization must not bypass that guard or any mandatory validation. ICL account API permission remains a separate ICL-side dependency; the one approved request can establish whether the account is permitted only after payload mapping is verified.

## Candidate and charge evidence required

Before producing an executable approval, obtain one actual seller draft which is not the demo order and verify read-only:

1. Order UUID/number, seller identity, `draft` status, no AWB, no earlier provider request, and a unique ICL customer reference.
2. Genuine C2C/B2C/B2B class, CSB type and confirmed export-reason mapping; invoice, actual items/HSN/value, KYC/documents, pickup origin, weight and dimensions.
3. Confirmed ShipBees seller wallet debit in INR (freight, other charges, applicable GST) and its rate source. If no applicable quote is available, do not book.
4. Candidate-specific evidence that all mandatory ICL fields are present and that the documented API mapping applies to this classification.

The ICL document does not describe a non-booking rate quote endpoint. Do not call a ShipBees rate-card figure an ICL quote.

## Deployment and single-booking sequence

1. Prepare and review the additive migration, order-bound claim/result service, sanitized response handling, tests, and backend/seller artifacts. Keep the mapping guard closed.
2. After a genuine candidate and exact charge are verified, obtain two distinct admin approvals for the exact order/reference and charge cap. Approval does not authorize a different order.
3. Deploy the additive migration first, then backend code with the one-order gate still non-issuable by default. Confirm the active API listener and release paths using the existing deployment procedure.
4. Enable only the approved row through the controlled admin/operator workflow. Confirm its exact order, seller, reference, expiry and charge cap read-only before use.
5. Submit once from the authenticated seller flow. Capture the provider result and reconcile any AWB with the same reference. For `rejected` or `uncertain`, stop; do not retry.
6. Review the result and wallet transaction. Keep future ICL booking blocked unless a separate mapping and permission release is approved.

## Rollback

- Before the one request: disable authorization issuance and roll back application code if needed. Leave the additive table and audit rows in place; do not delete or reset them.
- After `succeeded`, `rejected`, or `uncertain`: do not reverse the record to `approved`, replay the order, or drop audit data. Reconcile the AWB/reference and wallet ledger first. Roll back only the application release while retaining the migration and the consumed state.
- If the request outcome is uncertain, preserve `uncertain`, stop all booking attempts for that reference, and obtain ICL-side reconciliation before any further action.

## Approval status

No deployment or provider request is approved or performed by this preparation. A concrete single-booking approval is not ready because the candidate order, its genuine customs/KYC details, exact charge evidence, and verified mapping for that classification are missing. Do not create an authorization row until those items are reviewed.
