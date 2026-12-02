# ADR-004: Payment orchestration

- Status: Accepted
- Decision: Provider adapters, separate tender allocations from provider transactions, immutable payment events, idempotency keys, verified webhooks, and explicit refund allocations.
- Security: Never store PAN/CVV/PIN. Do not assume online gateways support offline authorization or store-and-forward.
