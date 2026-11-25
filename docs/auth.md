# Auth Module Documentation

Base URL: `/auth`

---

## POST `/auth/register`

Register a new user account.

### Request Body

```json
{
  "name": "John Doe",
  "email": "john@example.com",
  "password": "secret123"
}
```

| Field      | Type   | Required | Rules                  |
|------------|--------|----------|------------------------|
| `name`     | string | ✅       | Non-empty              |
| `email`    | string | ✅       | Valid email format     |
| `password` | string | ✅       | Min 8 characters       |

### Response `201`

```json
{
  "success": true,
  "message": "Registration successful.",
  "data": {
    "user": {
      "id": 1,
      "name": "John Doe",
      "email": "john@example.com",
      "is_admin": false
    },
    "token": "<JWT>"
  }
}
```

### Error Responses

| Status | Message                    |
|--------|----------------------------|
| `409`  | Email already registered.  |
| `422`  | Validation failed.         |

---

## POST `/auth/login`

Login with email and password.

### Request Body

```json
{
  "email": "john@example.com",
  "password": "secret123"
}
```

| Field      | Type   | Required |
|------------|--------|----------|
| `email`    | string | ✅       |
| `password` | string | ✅       |

### Response `200`

```json
{
  "success": true,
  "message": "Login successful.",
  "data": {
    "user": {
      "id": 1,
      "name": "John Doe",
      "email": "john@example.com",
      "is_admin": false
    },
    "token": "<JWT>"
  }
}
```

### Error Responses

| Status | Message                                               |
|--------|-------------------------------------------------------|
| `401`  | Invalid email or password.                            |
| `401`  | Account uses Google login. Please use Google sign-in. |
| `422`  | Validation failed.                                    |

---

## POST `/auth/login-google`

Login or register via Google OAuth2 ID Token.

### Request Body

```json
{
  "token": "<Google ID Token>"
}
```

| Field   | Type   | Required | Description                        |
|---------|--------|----------|------------------------------------|
| `token` | string | ✅       | Google ID Token from client SDK    |

### Response `200`

```json
{
  "success": true,
  "message": "Google login successful.",
  "data": {
    "user": {
      "id": 2,
      "name": "Jane Doe",
      "email": "jane@gmail.com",
      "is_admin": false
    },
    "token": "<JWT>"
  }
}
```

> **Note:** If the Google email already exists as a regular account, the Google ID will be linked automatically.

### Error Responses

| Status | Message            |
|--------|--------------------|
| `422`  | Validation failed. |
| `500`  | Internal server error (e.g. invalid Google token). |

---

## Forgot Password Flow

The forgot-password feature is a **3-step flow**:

```
1. POST /auth/forgot-password/email          → sends OTP to email
2. POST /auth/forgot-password/submit-otp     → verifies OTP → returns reset_token
3. POST /auth/forgot-password/reset-password → uses reset_token to set new password
```

---

### Step 1 — POST `/auth/forgot-password/email`

Send a 6-digit OTP to the user's email. OTP expires in **10 minutes**.

#### Request Body

```json
{
  "email": "john@example.com"
}
```

| Field   | Type   | Required |
|---------|--------|----------|
| `email` | string | ✅       |

#### Response `200`

```json
{
  "success": true,
  "message": "OTP has been sent to your email."
}
```

> **Note:** If the email is not registered, the response is the same (to prevent email enumeration).

#### Error Responses

| Status | Message            |
|--------|--------------------|
| `422`  | Validation failed. |

---

### Step 2 — POST `/auth/forgot-password/submit-otp`

Submit the 6-digit OTP received via email. Returns a short-lived `reset_token` (valid **15 minutes**).

#### Request Body

```json
{
  "email": "john@example.com",
  "otp": "482910"
}
```

| Field   | Type   | Required | Rules            |
|---------|--------|----------|------------------|
| `email` | string | ✅       | Valid email       |
| `otp`   | string | ✅       | Exactly 6 digits |

#### Response `200`

```json
{
  "success": true,
  "message": "OTP verified successfully.",
  "data": {
    "reset_token": "<short-lived JWT>"
  }
}
```

#### Error Responses

| Status | Message                   |
|--------|---------------------------|
| `400`  | Invalid or expired OTP.   |
| `422`  | Validation failed.        |

---

### Step 3 — POST `/auth/forgot-password/reset-password`

Set a new password using the `reset_token` from Step 2.

#### Request Body

```json
{
  "reset_token": "<reset_token from step 2>",
  "new_password": "newSecret123",
  "confirm_password": "newSecret123"
}
```

| Field              | Type   | Required | Rules                              |
|--------------------|--------|----------|------------------------------------|
| `reset_token`      | string | ✅       | Issued from submit-otp step        |
| `new_password`     | string | ✅       | Min 8 characters                   |
| `confirm_password` | string | ✅       | Must match `new_password`          |

#### Response `200`

```json
{
  "success": true,
  "message": "Password has been reset successfully."
}
```

#### Error Responses

| Status | Message                                      |
|--------|----------------------------------------------|
| `400`  | Reset token is invalid or has expired.       |
| `400`  | Reset token not found or already used.       |
| `422`  | Validation failed. (passwords don't match)   |

---

## Auth Middlewares

Two reusable middlewares in `src/utils/`:

### `authMiddleware`

Protects routes that require a logged-in user.

```js
import { authMiddleware } from "../../utils/auth_middleware.js";

router.get("/profile", authMiddleware, getProfile);
```

Reads `Authorization: Bearer <token>` header. On success, attaches decoded payload to `req.user`:

```js
req.user = { id, email, is_admin }
```

### `authAdminMiddleware`

Same as `authMiddleware` but also checks `is_admin === true`.

```js
import { authAdminMiddleware } from "../../utils/auth_admin_middleware.js";

router.delete("/user/:id", authAdminMiddleware, deleteUser);
```

### Error Responses (Middlewares)

| Status | Message                        |
|--------|--------------------------------|
| `401`  | Unauthorized. Token not provided. |
| `401`  | Token has expired.             |
| `401`  | Invalid token.                 |
| `403`  | Forbidden. Admin access required. |

---

## JWT Payload

```json
{
  "id": 1,
  "email": "john@example.com",
  "is_admin": false,
  "iat": 1700000000,
  "exp": 1700604800
}
```

---

## Environment Variables Required

```env
JWT_SECRET=your_jwt_secret
JWT_EXPIRES_IN=7d
GOOGLE_CLIENT_ID=your_google_client_id

MAIL_HOST=smtp.mailtrap.io
MAIL_PORT=587
MAIL_USER=your_smtp_user
MAIL_PASS=your_smtp_pass
MAIL_FROM=no-reply@memoire.app
```
