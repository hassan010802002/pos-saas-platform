# ADR-001: Modular Monolith

- Status: Accepted
- Decision: Begin with one NestJS codebase split into bounded domain modules, and separate API and worker processes at runtime.
- Rationale: Strong boundaries and independent worker scaling without premature distributed-systems complexity.
- Consequences: Module dependencies must be explicit; cross-module writes use application interfaces and domain events.
