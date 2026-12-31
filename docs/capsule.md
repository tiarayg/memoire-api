# Time Capsule API

All `/capsules` endpoints require `Authorization: Bearer <token>`.

## Capsule lifecycle

- Drafts belong only to their creator and can be edited until sealed.
- Sealing a draft is a one-way transition. Sealed capsules have no content-edit
  endpoint; the creator may delete them.
- Personal capsules are visible only to their creator.
- Group members can join before the opening time with the capsule ID, creator's
  password, and creator's secret key.
- Both capsule types unlock automatically when `date_open` is reached. The
  schedule is the source of truth; member count, confirmation state, and the
  legacy `is_open` value do not gate access.
- Before opening, capsule contents and private metadata are omitted from
  member-facing responses. Draft details are returned only to their creator.
- Members may leave a Group Capsule. The creator cannot leave their own capsule.

## Draft endpoints

### `GET /capsules/drafts`

Returns drafts created by the authenticated user. No draft from another user is
returned.

### `POST /capsules/drafts`

Creates a Draft. Send `multipart/form-data` when attaching images; otherwise
JSON is accepted. `capsule_type` (`personal` or `group`) is required. Name,
description, opening date, and images may be completed later. Images require a
non-empty description and a valid `emoticon_id`; at most five are allowed.

### `GET /capsules/drafts/:id`

Returns draft fields and attachments, only for the creator.

### `PATCH /capsules/drafts/:id`

Updates draft fields and appends any new images. Only the creator can update a
Draft. The total attachment limit is five.

### `POST /capsules/drafts/:id/seal`

Validates and seals the Draft. `name` and `date_open` are required. Group
Capsules also require a password of at least four characters and a creator
secret key. The secret key is hashed and is required when a member joins.
Sealing makes the capsule read-only.

## Final capsules

### `GET /capsules`

Lists capsules the user created or joined. Supports `page`, `limit`,
`capsule_type`, and `search`. Before opening, `name`, `description`, and creator
details are omitted.

### `POST /capsules`

Creates a sealed capsule directly. Supports Personal and Group Capsules. Group
Capsules require `password` and `capsule_user_secret_key`; Personal Capsules do
not require either. Optional initial images require `description` and
`emoticon_id`.

### `POST /capsules/join`

Joins a Group Capsule before or after its scheduled opening. Request body:

```json
{
  "capsule_unique_id": "CAPS-A1B2C3D4",
  "capsule_password": "creator-password",
  "capsule_user_secret_key": "creator-secret-key"
}
```

Personal capsules and Drafts cannot be joined.

### `GET /capsules/:id/contents`

Returns safe status and schedule information while locked. Before opening,
`contents` is an empty array and name/description are omitted. At or after
`date_open`, an authorized creator or Group member can read the capsule.

### Delete and leave

- `DELETE /capsules/:id`: creator only; removes the capsule and its memberships,
  memories, and attachments.
- `DELETE /capsules/:id/membership`: non-creator Group member only.

There are no member-confirmation endpoints. Opening does not update or depend
on confirmation counts.

## Database migration

The additive migration `drizzle/0000_capsule_drafts.sql` adds the missing
`capsule_type` column with a `group` default and the `is_draft` column with a
`false` default. It also permits a missing `date_open` for Drafts and adds a
constraint requiring it for final capsules. Existing rows therefore remain
final Group Capsules; no rows or tables are deleted. Apply it transactionally
with:

```sh
npm run db:migrate:capsule-drafts
```

The migration is idempotent. Do not use `db:push` as a substitute for this
reviewed migration.

Run lifecycle unit tests with `npm run test:capsule`. The database integration
workflow uses temporary users and capsules in the configured database and
removes those records when finished; opt in explicitly with
`MEMOIRE_TEST_ALLOW_TEMP_DATA=1 npm run test:capsule:integration`.
