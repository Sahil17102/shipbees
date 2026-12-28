# ShipBees ICL transient KYC and label delivery

## Behavior prepared in this release

- The existing seller booking endpoint and its order-specific authorization, wallet reservation/settlement, duplicate-AWB, seller-ownership, payload, and provider-response checks remain in place.
- The KYC object is still read through the existing private R2 flow after its current privacy and seller-prefix checks. Its validated bytes are held in request memory, encoded into the documented ICL request, and the service clears its base64 field after the provider attempt. No KYC contents are logged or copied to a new store.
- The existing private R2 label path remains the default. The optional transient label path can only be selected when both `ICL_TRANSIENT_LABEL_DELIVERY_ENABLED=true` and `ICL_KYC_RETENTION_APPROVED=true`. Both are unset/false by default. No environment file was changed.
- After a successful ICL response, ShipBees persists the returned AWB through the existing order transaction. Only after that transaction succeeds can the returned PDF enter a short-lived, process-memory cache. The authenticated seller UI requests it immediately from the order-scoped endpoint. The response is private/no-store; download completion clears the cached bytes. An interrupted download can retry during the five-minute in-memory window. A process restart, eviction or expiry loses that temporary copy.
- If the transient label is absent or its immediate delivery fails, the booking stays successful and must not be retried. Recovery is the verified ICL dashboard route: Reports → Vendor AWB Print. The code does not claim automatic seller-panel label retrieval after the immediate window.

## Retention gate still unresolved

The ICL API reference and dashboard evidence reviewed so far do not specify how long ICL retains submitted KYC images or the applicable deletion procedure. The CBIC Courier Imports and Exports Regulations require an **Authorised Courier** to verify client identity using reliable, independent and authentic evidence, and to keep records and accounts for five years. The regulation does not expressly say that every raw identity-image file must itself be kept for five years; the required record form is subject to Customs directions. This five-year duty applies to the authorised courier (likely ICL for this provider flow), and does not by itself establish ShipBees' role or retention duty. [CBIC consolidated regulation 12(1)(iv), (ix)](https://courier.cbic.gov.in/COURIER-IMPORTS-AND-EXPORTS.pdf#page=7)

India's DPDP Act/Rules have phased commencement. The official 13 November 2025 notification schedules the main processing obligations and Rules 3–16, 22–23 for eighteen months after publication (13 May 2027). Rule 8(3)'s one-year minimum is tied to security incident detection and remediation purposes; it is not a general KYC retention period. [Official commencement notification](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf), [DPDP Rules 2025](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf)

ShipBees' current general privacy language says data is retained as needed for purpose, law and disputes, then deleted or anonymized; it does not establish a KYC-specific period or whether the existing R2 KYC upload may be removed after booking. Before setting `ICL_KYC_RETENTION_APPROVED=true`, ShipBees must establish and record:

1. Whether ICL's five-year courier-record duty applies to these submitted KYC artifacts, and the specific record format ICL/Customs require (raw image, verification result, or another record).
2. The applicable ShipBees role and contractual retention period for the seller's R2 KYC upload and the transmitted ICL copy.
3. Whether existing R2 KYC documents remain required for audit/reconciliation and their approved deletion schedule.
4. The approved process for access, deletion, legal holds and incident response.

Until those points are resolved, production activation must remain disabled. This work did not enable either gate, deploy, migrate or submit a booking.

## Local verification

Run the backend build, the existing synthetic prototype checks, and the isolated database E2E script. The E2E script requires `ICL_TRANSIENT_TEST_DATABASE_URL` for a loopback-only PostgreSQL database whose name contains `test`. It creates only a temporary table on that test connection and refuses remote or non-test database targets. The ICL provider is mocked; no real booking or AWB is created.

`ICL_TRANSIENT_LABEL_DELIVERY_ENABLED` and `ICL_KYC_RETENTION_APPROVED` are feature gates, not substitutes for actual approval evidence.
