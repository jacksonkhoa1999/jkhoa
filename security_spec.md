# Security Specification — Sổ Tay Anh Ngữ Firestore Rules

## 1. Data Invariants
1. **Default Deny**: All unmatched paths are denied for read and write.
2. **Teacher Ownership & Master Gate**: Every subcollection under `/teachers/{teacherId}/...` requires the parent `/teachers/{teacherId}` document to exist and belong to `request.auth.uid` (verified email) or bootstrapped admin (`jacksonkhoa1999@gmail.com` with `email_verified == true`).
3. **Zero Unauthenticated Enumeration**: `allow list` is NEVER permitted without `request.auth != null && request.auth.token.email_verified == true` and strict `resource.data.ownerId == request.auth.uid` (or admin).
4. **Cryptographic Student Login Isolation**: `/studentAccess/{accessKey}` requires `accessKey` to match `^[a-f0-9]{64}$` (SHA-256 of normalized username + password). It allows single-document `get` only (never `list` unauthenticated), contains zero PII (no emails, phones, addresses, or password hashes), and can only be written/deleted by its verified teacher `ownerId` whose parent `/teachers/{ownerId}` document exists.
5. **Curriculum Bundle Isolation**: `/classroomBundles/{bundleId}` requires `bundleId` to match `^[a-f0-9]{32,64}$`, allows single-document `get` only for students who received the `bundleId` from their verified `StudentAccessPass`, and strictly restricts all writes and list queries to the owning verified teacher.
6. **Strict Schema & Immutability**: Every `create` validates exact required and allowed keys (`hasAll` + `hasOnly`), string lengths, bounded array sizes, valid ID regexes, and `request.time` server timestamps. Every `update` wraps with `isValid[Entity](incoming())`, uses named action branches with `affectedKeys().hasOnly(...)`, enforces immutable `ownerId` and `createdAt`, and requires `updatedAt == request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated List Scraping (`studentAccess`)**: Unauthenticated `list` on `/studentAccess` -> MUST return `PERMISSION_DENIED`.
2. **Unauthenticated List Scraping (`teachers/.../students`)**: Unauthenticated `get`/`list` on `/teachers/t1/students` -> MUST return `PERMISSION_DENIED`.
3. **Cross-Teacher Read/Write**: Teacher B (`uid: t2`) tries to read or update `/teachers/t1/students/stu1` -> MUST return `PERMISSION_DENIED`.
4. **Shadow Field Injection on Create**: Teacher A creates `/teachers/t1/classes/c1` with extra ghost field `isAdmin: true` -> MUST return `PERMISSION_DENIED`.
5. **Shadow Field Injection on Update**: Teacher A updates `/teachers/t1/students/stu1` adding ghost field `role: "admin"` -> MUST return `PERMISSION_DENIED`.
6. **Identity Spoofing on Create**: Teacher A (`uid: t1`) creates `/studentAccess/<64-hex>` with `ownerId: "t2"` -> MUST return `PERMISSION_DENIED`.
7. **Unverified Email Admin Spoofing**: Attacker with `email: "jacksonkhoa1999@gmail.com"` and `email_verified: false` tries to read `/teachers/t1` -> MUST return `PERMISSION_DENIED`.
8. **ID Poisoning (Resource Exhaustion)**: Attempt to `get` or `create` `/teachers/t1/classes/<200-char-invalid-id!@#>` -> MUST return `PERMISSION_DENIED`.
9. **Value Poisoning on Whitelisted Update Key**: Teacher A updates `name` on `/teachers/t1/students/stu1` to a 500-character string or boolean `true` -> MUST return `PERMISSION_DENIED`.
10. **Immutable Field Tampering**: Teacher A updates `createdAt` or `ownerId` on `/teachers/t1/classes/c1` -> MUST return `PERMISSION_DENIED`.
11. **Client Timestamp Forgery**: Teacher A creates `/teachers/t1/classes/c1` with client-supplied `createdAt` not equal to `request.time` -> MUST return `PERMISSION_DENIED`.
12. **Orphaned Subcollection / AccessPass Write**: Authenticated user without an existing `/teachers/{uid}` parent workspace attempts to create `/teachers/{uid}/students/s1` or `/studentAccess/<64-hex>` -> MUST return `PERMISSION_DENIED`.
