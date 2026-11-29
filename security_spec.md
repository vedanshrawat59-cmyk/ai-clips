# ClipForge Studio — Firestore Security Specification

## 1. Data Invariants
1. **Master Gate & Ownership**: Every `/users/{userId}/clips/{clipId}` document can only exist under an existing `/users/{userId}` parent document (`exists(/databases/$(database)/documents/users/$(userId))`) and must satisfy `userId == request.auth.uid` and `data.ownerId == request.auth.uid`.
2. **Verified Email Identity**: Write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Strict Schema & Key Allowlisting**: Both `/users/{userId}` and `/users/{userId}/clips/{clipId}` enforce `data.keys().hasAll(...)` and `data.keys().hasOnly(...)` on `create` and `affectedKeys().hasOnly(...)` on `update` to reject shadow/ghost fields.
4. **Path ID & String Size Guarding**: Every path parameter (`userId`, `clipId`) passes `isValidId()` (`<= 128` chars, `^[a-zA-Z0-9_\-]+$`), and every string and bounded array enforces explicit `.size()` limits.
5. **PII Isolation**: `/users/{userId}` contains `email` and is readable/writable strictly by `isOwner(userId)` — never via blanket `isSignedIn()`.
6. **Temporal Integrity & Immutability**: `createdAt == request.time` on `create` and immutable on `update`; `updatedAt == request.time` on both `create` and `update`; `ownerId`, `uid`, and `id` are immutable.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read or write on `/users/{uid}` or `/users/{uid}/clips/{clipId}`.
2. Authenticated user reading another user's `/users/{otherUid}` PII document.
3. Authenticated user listing `/users/{otherUid}/clips` or querying clips with `ownerId != request.auth.uid`.
4. Unverified email (`email_verified: false`) attempting `create` or `update` on `/users/{uid}`.
5. Shadow field injection (`isAdmin: true` or `role: 'admin'`) on `/users/{uid}` or `/users/{uid}/clips/{clipId}`.
6. Identity spoofing (`ownerId: 'other-uid'` or `uid: 'other-uid'`) during `create`.
7. Creating a clip under a non-existent `/users/{uid}` parent document (orphaned subcollection write).
8. Path variable poisoning (`clipId` containing spaces, dots, or > 128 chars).
9. String payload exhaustion (`prompt` > 1500 chars or `narrationScript` > 4000 chars).
10. Unbounded array poisoning (`segments` > 10 items or `captionCues` > 24 items, or invalid element types).
11. Backdated or forged timestamp (`createdAt != request.time` or `updatedAt != request.time`).
12. Mutating immutable fields (`createdAt`, `ownerId`, or `id`) during an `update`.
