# Time Capsule Module Documentation

Base URL: `/capsules` (juga dapat diakses via `/capsule`)

> [!IMPORTANT]
> Seluruh endpoint pada modul ini dilindungi oleh **`auth_middleware.js`**.
> Sertakan header `Authorization: Bearer <token>` pada setiap request.
> Request tanpa token atau dengan token yang tidak valid/kedaluwarsa akan menerima respon `401 Unauthorized`.

---

## 1. GET `/capsules`

Mengambil daftar seluruh time capsule yang dimiliki atau diikuti oleh user yang sedang login (ditemukan berdasarkan relasi ke tabel `capsule_users`). Menampilkan informasi pembuat, status pembukaan (`is_open`), tanggal target buka (`date_open`), total anggota, serta status konfirmasi user saat ini (`is_confirm_to_open`).

### Query Parameters

| Parameter | Type   | Default | Deskripsi                                                     |
|-----------|--------|---------|---------------------------------------------------------------|
| `page`    | number | `1`     | Nomor halaman                                                 |
| `limit`   | number | `10`    | Jumlah data per halaman                                       |
| `search`  | string | —       | Filter kata kunci pada `name`, `unique_id`, atau `description` |

### Headers

| Header          | Type   | Required | Contoh                         |
|-----------------|--------|----------|--------------------------------|
| `Authorization` | string | ✅       | `Bearer eyJhbGciOiJIUzI1Ni...` |

### Response `200 OK`

```json
{
  "success": true,
  "message": "Capsules retrieved successfully.",
  "data": {
    "items": [
      {
        "capsule_user_id": 1,
        "is_confirm_to_open": false,
        "capsule": {
          "id": 10,
          "unique_id": "CAPS-A1B2C3D4",
          "name": "Kapsul Kenangan Kampus 2024",
          "description": "Kapsul memori masa-masa perjuangan skripsi bareng.",
          "date_open": "2026-12-31T23:59:59.000Z",
          "is_open": false,
          "created_by": 1
        },
        "creator": {
          "id": 1,
          "name": "John Doe",
          "email": "john@example.com"
        },
        "total_members": 4,
        "confirmed_members": 1
      }
    ],
    "pagination": {
      "total": 1,
      "total_pages": 1,
      "current_page": 1,
      "per_page": 10,
      "has_next": false,
      "has_prev": false
    }
  }
}
```

---

## 2. POST `/capsules`

Membuat capsule baru. Ketika capsule dibuat, user pembuat secara otomatis ditambahkan ke tabel `capsule_users` sebagai anggota pertama dengan status `is_confirm_to_open = false`.

### Headers

| Header          | Type   | Required | Contoh                         |
|-----------------|--------|----------|--------------------------------|
| `Authorization` | string | ✅       | `Bearer eyJhbGciOiJIUzI1Ni...` |
| `Content-Type`  | string | ✅       | `application/json`             |

### Request Body

```json
{
  "name": "Kapsul Kenangan Kampus 2024",
  "password": "PasswordKapsul123",
  "description": "Kapsul memori masa-masa perjuangan skripsi bareng.",
  "date_open": "2026-12-31T23:59:59.000Z",
  "capsule_user_secret_key": "RahasiaPribadiJohn"
}
```

| Field                     | Type     | Required | Deskripsi                                                       |
|---------------------------|----------|----------|-----------------------------------------------------------------|
| `name`                    | string   | ✅       | Nama kapsul (maks. 255 karakter)                                |
| `password`                | string   | ✅       | Password untuk join kapsul (min. 4 karakter, dienkripsi)        |
| `description`             | string   | ❌       | Deskripsi atau catatan mengenai kapsul                          |
| `date_open`               | datetime | ✅       | Waktu kapan kapsul bisa mulai dibuka (format ISO8601)           |
| `capsule_user_secret_key` | string   | ✅       | Secret key pribadi pembuat untuk menyetujui pembukaan kapsul    |

### Response `201 Created`

```json
{
  "success": true,
  "message": "Capsule created successfully.",
  "data": {
    "id": 10,
    "unique_id": "CAPS-A1B2C3D4",
    "name": "Kapsul Kenangan Kampus 2024",
    "description": "Kapsul memori masa-masa perjuangan skripsi bareng.",
    "date_open": "2026-12-31T23:59:59.000Z",
    "is_open": false,
    "created_by": 1,
    "capsule_user": {
      "id": 1,
      "is_confirm_to_open": false
    }
  }
}
```

---

## 3. POST `/capsules/join`

Bergabung ke dalam time capsule yang sudah ada menggunakan `capsule_unique_id` dan `capsule_password`. User akan mendaftarkan `capsule_user_secret_key` pribadi yang nantinya dipakai untuk menyetujui pembukaan kapsul setelah melewati `date_open`.

### Headers

| Header          | Type   | Required | Contoh                         |
|-----------------|--------|----------|--------------------------------|
| `Authorization` | string | ✅       | `Bearer eyJhbGciOiJIUzI1Ni...` |
| `Content-Type`  | string | ✅       | `application/json`             |

### Request Body

```json
{
  "capsule_unique_id": "CAPS-A1B2C3D4",
  "capsule_password": "PasswordKapsul123",
  "capsule_user_secret_key": "RahasiaPribadiJane"
}
```

| Field                     | Type   | Required | Deskripsi                                        |
|---------------------------|--------|----------|--------------------------------------------------|
| `capsule_unique_id`       | string | ✅       | Unique ID kode kapsul                            |
| `capsule_password`        | string | ✅       | Password kapsul                                  |
| `capsule_user_secret_key` | string | ✅       | Secret key pribadi milik user yang sedang join   |

### Response `200 OK`

```json
{
  "success": true,
  "message": "Successfully joined the capsule.",
  "data": {
    "message": "Successfully joined the capsule.",
    "capsule": {
      "id": 10,
      "unique_id": "CAPS-A1B2C3D4",
      "name": "Kapsul Kenangan Kampus 2024",
      "description": "Kapsul memori masa-masa perjuangan skripsi bareng.",
      "date_open": "2026-12-31T23:59:59.000Z",
      "is_open": false
    },
    "capsule_user": {
      "id": 2,
      "is_confirm_to_open": false
    }
  }
}
```

### Response `400 Bad Request` (Password Salah)

```json
{
  "success": false,
  "message": "Invalid capsule password."
}
```

### Response `409 Conflict` (Sudah Pernah Join)

```json
{
  "success": false,
  "message": "You have already joined this capsule."
}
```

---

## 4. GET `/capsules/:id/contents`

Melihat isi konten di dalam capsule.
- **Jika `is_open == false`**: User **hanya bisa melihat konten miliknya sendiri** di dalam kapsul tersebut (konten anggota lain masih tersegel).
- **Jika `is_open == true`**: User dapat **melihat semua konten** dari seluruh anggota yang ada di dalam kapsul tersebut.

### Path Parameters

| Parameter | Type    | Required | Deskripsi  |
|-----------|---------|----------|------------|
| `id`      | integer | ✅       | ID Capsule |

### Headers

| Header          | Type   | Required | Contoh                         |
|-----------------|--------|----------|--------------------------------|
| `Authorization` | string | ✅       | `Bearer eyJhbGciOiJIUzI1Ni...` |

### Response `200 OK`

```json
{
  "success": true,
  "message": "Capsule contents retrieved successfully.",
  "data": {
    "capsule": {
      "id": 10,
      "unique_id": "CAPS-A1B2C3D4",
      "name": "Kapsul Kenangan Kampus 2024",
      "description": "Kapsul memori masa-masa perjuangan skripsi bareng.",
      "date_open": "2026-12-31T23:59:59.000Z",
      "is_open": false
    },
    "membership": {
      "id": 1,
      "is_confirm_to_open": false
    },
    "contents": [
      {
        "id": 5,
        "capsule_id": 10,
        "user_id": 1,
        "title": "Catatan Pertama di Kapsul",
        "content": "Ini adalah memori yang saya simpan untuk masa depan.",
        "author": {
          "id": 1,
          "name": "John Doe"
        },
        "emoticon": {
          "id": 1,
          "name": "😊 Happy"
        },
        "images": [
          {
            "id": 12,
            "img_url": "https://bucket-name.s3.ap-southeast-1.amazonaws.com/capsules/uuid-img.jpg"
          }
        ]
      }
    ]
  }
}
```

---

## 5. POST `/capsules/:id/contents`

Menambahkan konten memori ke dalam time capsule. Menggunakan format **`multipart/form-data`**. Jika file gambar disertakan pada field `images`, gambar akan otomatis diunggah ke AWS S3 via `s3helper.js` dan URL publiknya disimpan ke tabel `capsule_content_images`.

### Path Parameters

| Parameter | Type    | Required | Deskripsi  |
|-----------|---------|----------|------------|
| `id`      | integer | ✅       | ID Capsule |

### Headers

| Header          | Type   | Required | Contoh                         |
|-----------------|--------|----------|--------------------------------|
| `Authorization` | string | ✅       | `Bearer eyJhbGciOiJIUzI1Ni...` |
| `Content-Type`  | string | ✅       | `multipart/form-data`          |

### Form-Data Body

| Field         | Type    | Required | Deskripsi                                        |
|---------------|---------|----------|--------------------------------------------------|
| `emoticon_id` | integer | ✅       | ID emoticon / mood penanda konten                |
| `title`       | string  | ✅       | Judul konten (maks. 255 karakter)                |
| `content`     | string  | ✅       | Isi memori/pesan                                 |
| `images`      | file[]  | ❌       | File foto/gambar (bisa multiple, max 5 file, 10MB/file) |

### Response `201 Created`

```json
{
  "success": true,
  "message": "Capsule content added successfully.",
  "data": {
    "id": 6,
    "capsule_id": 10,
    "user_id": 1,
    "emoticon_id": 1,
    "title": "Foto Hari Kelulusan",
    "content": "Momen tak terlupakan bersama teman-teman seperjuangan.",
    "emoticon": {
      "id": 1,
      "name": "😊 Happy"
    },
    "images": [
      {
        "id": 13,
        "img_url": "https://bucket-name.s3.ap-southeast-1.amazonaws.com/capsules/kelulusan.jpg"
      }
    ]
  }
}
```

---

## 6. POST `/capsules/confirm-open` (atau `/capsules/:id/confirm-open`)

Menyetujui pembukaan time capsule.
**Aturan Bisnis & Validasi:**
1. Kapsul harus belum terbuka (`is_open == false`).
2. Tanggal saat ini **harus wajib melewati `capsule.date_open`** (`NOW() >= date_open`). Jika belum, request ditolak.
3. Cocokkan `secret_key` user dengan yang tersimpan pada tabel `capsule_users`.
4. Jika valid, update `capsule_user.is_confirm_to_open` menjadi `true`.
5. **Pemeriksaan Konsensus Otomatis**: Sistem memeriksa apakah seluruh anggota di `capsule_users` untuk kapsul tersebut sudah `is_confirm_to_open == true` semua. Jika **seluruhnya sudah `true`**, maka `capsules.is_open` otomatis diubah menjadi `true`!

### Headers

| Header          | Type   | Required | Contoh                         |
|-----------------|--------|----------|--------------------------------|
| `Authorization` | string | ✅       | `Bearer eyJhbGciOiJIUzI1Ni...` |
| `Content-Type`  | string | ✅       | `application/json`             |

### Request Body

```json
{
  "capsule_user": 1,
  "secret_key": "RahasiaPribadiJohn"
}
```
*(Catatan: `capsule_user` dapat berupa ID dari baris `capsule_users` atau ID `capsule`. Jika memanggil endpoint `/capsules/:id/confirm-open`, ID kapsul juga otomatis diambil dari parameter URL).*

| Field          | Type           | Required | Deskripsi                                        |
|----------------|----------------|----------|--------------------------------------------------|
| `capsule_user` | integer/string | ❌       | ID `capsule_users` atau ID `capsule` (opsional jika via URL param) |
| `secret_key`   | string         | ✅       | Secret key pribadi yang dimasukkan saat buat/join |

### Response `200 OK` (Belum Semua Anggota Konfirmasi)

```json
{
  "success": true,
  "message": "Your confirmation has been recorded. Waiting for other members to confirm.",
  "data": {
    "capsule_user_id": 1,
    "is_confirm_to_open": true,
    "is_capsule_opened": false,
    "total_members": 3,
    "confirmed_members": 2,
    "message": "Your confirmation has been recorded. Waiting for other members to confirm."
  }
}
```

### Response `200 OK` (Semua Anggota Sudah Konfirmasi -> Kapsul Terbuka!)

```json
{
  "success": true,
  "message": "All members have confirmed their secret keys! Capsule is now fully OPENED 🎉",
  "data": {
    "capsule_user_id": 2,
    "is_confirm_to_open": true,
    "is_capsule_opened": true,
    "total_members": 3,
    "confirmed_members": 3,
    "message": "All members have confirmed their secret keys! Capsule is now fully OPENED 🎉"
  }
}
```

### Response `400 Bad Request` (Waktu `date_open` Belum Tercapai)

```json
{
  "success": false,
  "message": "Capsule cannot be opened yet. The opening date is 2026-12-31T23:59:59.000Z."
}
```

### Response `400 Bad Request` (Secret Key Salah)

```json
{
  "success": false,
  "message": "Invalid secret key."
}
```

### Response `400 Bad Request` (Kapsul Sudah Pernah Terbuka)

```json
{
  "success": false,
  "message": "Capsule is already opened."
}
```
