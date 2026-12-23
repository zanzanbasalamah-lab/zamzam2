# Security Specification — Cek Resi Massal J&T Cargo

## Data Invariants
1. Every document under `/users/{userId}/...` belongs strictly to `request.auth.uid == userId`. No other user may read, list, create, update, or delete another user's shipments, outlet aliases, or preferences.
2. All writes require `request.auth != null` and `request.auth.token.email_verified == true`.
3. `ownerId` and `createdAt` are immutable after creation; `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
4. All document IDs (`userId`, `waybillId`, `outletCode`, `settingId`) must match `^[a-zA-Z0-9_\-]+$` with bounded length (`<= 128`).
5. Every string field has a strict `.size()` limit, arrays (`events <= 30`, `subWaybills <= 50`) are size-bounded with first-element type checks, and no extra/shadow fields are allowed (`hasOnly`).

## Dirty Dozen Test Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/u1/shipments/200123456789`.
2. Unverified-email user attempting `create` on `/users/u1/shipments/200123456789`.
3. Cross-user read: user `u2` attempting `get` or `list` on `/users/u1/shipments`.
4. Cross-user write: user `u2` creating `/users/u1/outlets/SUB060A` with `ownerId: "u2"`.
5. Identity spoofing: user `u1` creating `/users/u1/shipments/200123456789` with `ownerId: "u2"`.
6. Shadow field injection: adding `isAdmin: true` on `create` of `/users/u1/settings/preferences`.
7. Shadow update: modifying `ownerId` or `createdAt` during `update` of a shipment.
8. Client timestamp spoofing: setting `createdAt` to a past client date instead of `request.time`.
9. Resource poisoning ID: document ID longer than 128 characters or containing spaces/symbols.
10. Oversized string: `note` field of length 10,000 (> 500 limit).
11. Unbounded array: `events` array with 100 items (> 30 limit).
12. Invalid `settingId`: writing to `/users/u1/settings/arbitrary` instead of `preferences`.
