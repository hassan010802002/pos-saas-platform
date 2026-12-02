# ADR-005: Offline-first synchronization

- Status: Accepted
- Decision: IndexedDB local store, durable local operation outbox, stable operation IDs, monotonic device sequence, versioned payloads, cursor-based pull, and server reconciliation.
- Conflict policy: Financial and stock conflicts are not blindly resolved by last-write-wins.
- Limit: Offline operation capability depends on cached data, device authorization, and explicit business policy.
