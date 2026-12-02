# Account recovery operations

Issue #16, version 1.0.0.

Registration issues ten recovery codes once. Save them privately offline, using deliberate copy or print, then acknowledge the display. Codes never enter application browser storage. An administrator-created user signs in with the securely delivered initial password, changes that password and generates recovery codes from Settings. An administrator assigns an active trusted department before departmental submission.

A user with a saved unused code uses /auth/recover. A successful reset consumes that code, changes the password and revokes all existing account sessions. A new sign-in is required. Regenerating codes in Settings requires the current password and invalidates the previous set immediately. Password change also requires the current password and revokes all sessions.

An administrator handling a lost-code case must independently verify the claimant outside the application using the organization's established verification process. Email possession or knowledge of the account email alone is insufficient. Record a concise verification attestation and reason in the account's assisted recovery form, confirm independent verification and deliberately issue a grant. The application retains the verification attestation and reason, grant ID/expiry and audit actor/target/time atomically with issuance. Keep notes concise and free of passwords, recovery codes and grant secrets. The application does not verify real-world identity itself.

Deliver the once-displayed administrator code privately to that verified claimant through a secure out-of-band channel. Never place it in issues, chat logs, screenshots, test reports or shared clipboard history. Confirm secure saving/handoff before dismissing the display. The default lifetime is 15 minutes. The claimant uses /auth/assisted-reset with their email, the code and a new password. Success consumes the code and revokes every existing session.

If issuance has an ambiguous network result, use Recover issuance result. It resends the original payload and UUID key. A committed replay returns the original grant ID and expiry with no raw code. That code cannot be recovered. Independently verify the claimant again, refresh the account version and deliberately issue a replacement. Replacement uses a new key and invalidates all outstanding assisted grants for the target. Stale version conflicts require a refresh and a new deliberate operation. A different semantic request under a prior key conflicts. No separate revoke endpoint is introduced.

Unknown, inactive, invalid, expired and consumed recovery credentials share the same public invalid-credential response. Rate limits use the existing bounded process-local throttle. Deployment across multiple API instances requires the already documented shared-store follow-up. Never use a production database or real claimant to exercise these procedures in automated tests.

Migration 0021 adds the department-name uniqueness constraint without renaming, deleting or merging existing departments. Before rollout, privately check for existing duplicate stored names and have the owner resolve them explicitly. If duplicates exist, migration fails transactionally and can be retried after resolution; IDs, request snapshots and routing records are not rewritten.
