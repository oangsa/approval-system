# Issue #16 software design

Version 1.1.0. Version 1.0.0 was prepared before implementation; this revision restores the frozen B01–B03 contracts requested in PR #99 review.

Reuse Identity Authenticate, authoritative CurrentActor, PasswordHasher, authVersion/session families, existing shared collections/lookups and request submission guards. Confirm #1 identity/session and #9 routing/trusted-department integration in the staging base. Use Application orchestration and Domain rules through repository/unit-of-work ports, with database/HTTP in Infrastructure/Presentation.

New persistence adds optimistic versions to users and departments, hashed recovery proofs with consumption/expiry, assisted grant replay identity and redacted administrative audit. Existing configuration audit storage is reused. Transactions serialize identity-management mutations, current account/role checks and the last-admin invariant. Lock current authority before mutation, and recheck target version and active department. Password recovery consumes a proof, replaces the password hash, increments authVersion and revokes session families atomically. Replays never persist or reconstruct raw assisted-grant codes.

Public proof rejection is generic. Administration never grants request-content authority. Audit payloads contain actor, resource, changed field names and nonsecret outcomes, not passwords, proof hashes, raw codes, tokens or arbitrary request bodies. Assisted grant issuance additionally retains the allowlisted verification attestation/reason with grant ID/expiry as durable audit evidence in the issuance transaction. Trusted membership is server-owned and affects future submission routing only.

A shared existing LoginThrottle implementation provides bounded process-local protection, preserving the documented shared-store limitation at scale. No mail reset, OAuth or automatic real-world identity verification is introduced.
