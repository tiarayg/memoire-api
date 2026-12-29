# Emoticon Module Documentation

Base URL: `/emoticons`

> [!IMPORTANT]
> All endpoints require an **Admin JWT token**.
> Include `Authorization: Bearer <token>` in the request header.
> Non-admin requests receive `403 Forbidden`.

---

## GET `/emoticons`

Retrieve a paginated list of emoticons. Supports optional keyword search.

### Query Parameters

| Parameter | Type   | Default | Description                      |
|-----------|--------|---------|----------------------------------|
| `page`    | number | `1`     | Page number                      |
| `limit`   | number | `10`    | Items per page (max 100)         |
| `search`  | string | —       | Filter by name (case-insensitive)|

### Response `200`

```json
{
  "success": true,
  "message": "Emoticons retrieved.",
  "data": {
    "items": [
      { "id": 1, "name": "😊 Happy" },
      { "id": 2, "name": "😢 Sad" }
    ],
    "pagination": {
      "total": 25,
      "total_pages": 3,
      "current_page": 1,
      "per_page": 10,
      "has_next": true,
      "has_prev": false
    }
  }
}
```

---

## GET `/emoticons/:id`

Retrieve a single emoticon by ID.

### Path Parameters

| Parameter | Type    | Required |
|-----------|---------|----------|
| `id`      | integer | ✅       |

### Response `200`

```json
{
  "success": true,
  "message": "Emoticon retrieved.",
  "data": { "id": 1, "name": "😊 Happy" }
}
```

### Error Responses

| Status | Message                            |
|--------|------------------------------------|
| `404`  | Emoticon not found.                |
| `422`  | ID must be a positive integer.     |

---

## POST `/emoticons`

Create a new emoticon.

### Request Body

```json
{
  "name": "😊 Happy"
}
```

| Field  | Type   | Required | Rules     |
|--------|--------|----------|-----------|
| `name` | string | ✅       | Non-empty |

### Response `201`

```json
{
  "success": true,
  "message": "Emoticon created.",
  "data": { "id": 3, "name": "😊 Happy" }
}
```

### Error Responses

| Status | Message                        |
|--------|--------------------------------|
| `409`  | Emoticon name already exists.  |
| `422`  | Validation failed.             |

---

## PUT `/emoticons/:id`

Update an existing emoticon's name.

### Path Parameters

| Parameter | Type    | Required |
|-----------|---------|----------|
| `id`      | integer | ✅       |

### Request Body

```json
{
  "name": "😄 Very Happy"
}
```

| Field  | Type   | Required |
|--------|--------|----------|
| `name` | string | ✅       |

### Response `200`

```json
{
  "success": true,
  "message": "Emoticon updated.",
  "data": { "id": 3, "name": "😄 Very Happy" }
}
```

### Error Responses

| Status | Message                       |
|--------|-------------------------------|
| `404`  | Emoticon not found.           |
| `409`  | Emoticon name already exists. |
| `422`  | Validation failed.            |

---

## DELETE `/emoticons/:id`

Delete an emoticon by ID.

### Path Parameters

| Parameter | Type    | Required |
|-----------|---------|----------|
| `id`      | integer | ✅       |

### Response `200`

```json
{
  "success": true,
  "message": "Emoticon deleted."
}
```

### Error Responses

| Status | Message                                               |
|--------|-------------------------------------------------------|
| `404`  | Emoticon not found.                                   |
| `409`  | Emoticon is currently in use and cannot be deleted.   |
| `422`  | Validation failed.                                    |

---

## Common Error Responses (All Endpoints)

| Status | Message                           | Cause                          |
|--------|-----------------------------------|--------------------------------|
| `401`  | Unauthorized. Token not provided. | Missing `Authorization` header |
| `401`  | Token has expired.                | JWT expired                    |
| `401`  | Invalid token.                    | Malformed JWT                  |
| `403`  | Forbidden. Admin access required. | User is not an admin           |
| `500`  | Internal server error.            | Unexpected server error        |
