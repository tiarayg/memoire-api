# Time Capsule Module Documentation

Base URL: `/capsules` (juga dapat diakses via `/capsule`)

> [!IMPORTANT]
> Seluruh endpoint pada modul ini dilindungi oleh **`auth_middleware.js`**.
> Sertakan header `Authorization: Bearer <token>` pada setiap request.
> Request tanpa token atau dengan token yang tidak valid/kedaluwarsa akan menerima respon `401 Unauthorized`.
> Setelah update, jalankan `npm run db:push` di `memoire-api`. Kolom `capsule_type` memiliki default `group`, sehingga capsule lama tetap berfungsi sebagai Group Capsule.

---

## 1. GET `/capsules`

Mengambil daftar seluruh time capsule yang dimiliki atau diikuti user yang sedang login. Sebelum isi capsule benar-benar dapat dibuka, response hanya memuat kode join dan metadata umum. Personal Capsule terbuka saat `date_open`; Group Capsule tetap menyembunyikan nama, deskripsi, dan identitas pembuat sampai tanggal tercapai **dan** seluruh anggota mengonfirmasi sehingga `is_open` bernilai `true`. Pencarian nama/deskripsi mengikuti aturan pembukaan yang sama.

### Query Parameters

| Parameter | Type   | Default | Deskripsi                                                     |
|-----------|--------|---------|---------------------------------------------------------------|
| `page`    | number | `1`     | Nomor halaman                                                 |
| `limit`   | number | `10`    | Jumlah data per halaman                                       |
| `capsule_type` | string | — | Filter jenis kapsul: `personal` atau `group` |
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
          "capsule_type": "group",
          "date_open": "2026-12-31T23:59:59.000Z",
          "is_open": false,
          "created_at": "2026-12-30T01:16:53.967Z",
          "is_unlocked": false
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

Membuat Personal atau Group Capsule. Jika `capsule_type` tidak dikirim, server mempertahankan kompatibilitas dengan menetapkan `group`. Capsule lama juga tetap bertipe `group`. Server mencatat waktu pembuatan pada `created_at`; pembuat otomatis ditambahkan sebagai anggota pertama. Personal Capsule hanya dapat diakses pembuat dan tidak dapat di-join. Group Capsule dapat diikuti menggunakan ID + password.
Personal Capsule tidak memerlukan password atau kunci rahasia; capsule terbuka otomatis saat `date_open`. Group Capsule tetap menggunakan password join dan konfirmasi kunci rahasia dari anggota.

### Headers

| Header          | Type   | Required | Contoh                         |
|-----------------|--------|----------|--------------------------------|
| `Authorization` | string | ✅       | `Bearer eyJhbGciOiJIUzI1Ni...` |
| `Content-Type`  | string | ✅       | `application/json` tanpa lampiran atau `multipart/form-data` dengan lampiran |

### Request Body

| Field                     | Type     | Required | Deskripsi                                                       |
|---------------------------|----------|----------|-----------------------------------------------------------------|
| `capsule_type`            | string   | ❌       | `personal` atau `group`; default `group` untuk request lama     |
| `name`                    | string   | ✅       | Nama kapsul (maks. 255 karakter)                                |
| `password`                | string   | Group    | Password join Group Capsule (min. 4 karakter, di-hash). Untuk Personal Capsule dibuat acak di server. |
| `description`             | string   | ❌       | Deskripsi atau catatan mengenai kapsul                          |
| `date_open`               | datetime | ✅       | Waktu kapan kapsul bisa mulai dibuka (format ISO8601)           |
| `capsule_user_secret_key` | string   | Group    | Kunci rahasia pembuat untuk konfirmasi pembukaan Group Capsule  |
| `emoticon_id`             | integer  | ✅*      | Mood memory awal; wajib jika mengirim gambar                    |
| `images`                  | file[]   | ❌       | Gambar memory awal (maksimal 5 file, 10 MB per file)             |

`emoticon_id` dan `images` membuat memory awal sebagai bagian dari proses
pembuatan capsule. Tidak ada endpoint untuk menambahkan atau mengubah memory
setelah capsule dibuat. Jika gambar diberikan, `description` juga wajib dan
digunakan sebagai isi memory awal.

### Response `201 Created`

```json
{
  "success": true,
  "message": "Capsule created successfully.",
  "data": {
    "id": 10,
    "unique_id": "CAPS-A1B2C3D4",
    "capsule_type": "group",
    "created_at": "2026-12-30T01:16:53.967Z",
    "date_open": "2026-12-31T23:59:59.000Z",
    "is_open": false,
    "is_unlocked": false,
    "capsule_user": {
      "id": 1,
      "is_confirm_to_open": false
    }
  }
}
```

---

## 3. POST `/capsules/join`

Bergabung ke Group Capsule menggunakan `capsule_unique_id` dan `capsule_password`. Personal Capsule tidak dapat di-join. User yang berhasil bergabung akan menjadi penerima. Setelah `date_open`, anggota harus mengonfirmasi dengan `capsule_user_secret_key`; isi capsule baru terlihat setelah seluruh anggota mengonfirmasi dan capsule menjadi terbuka.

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
      "capsule_type": "group",
      "created_at": "2026-12-30T01:16:53.967Z",
      "date_open": "2026-12-31T23:59:59.000Z",
      "is_open": false,
      "is_unlocked": false
    },
    "capsule_user": {
      "id": 2,
      "is_confirm_to_open": false,
      "is_creator": false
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

### Response `400 Bad Request` (Personal Capsule)

```json
{
  "success": false,
  "message": "Personal capsules cannot be joined."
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

Melihat status capsule dan isinya. Personal Capsule hanya dapat diakses pemiliknya. Sampai isi benar-benar terbuka, response tidak memuat nama, deskripsi, judul, pesan, mood, author, maupun URL gambar; `contents` selalu berupa array kosong. Personal Capsule terbuka otomatis saat `date_open`. Group Capsule hanya mengembalikan konten setelah `date_open` tercapai dan seluruh anggota mengonfirmasi (`is_open: true`, `is_unlocked: true`). Jadi status siap dikonfirmasi (`Ready to Open`) tidak membuka isi. Pemeriksaan waktu dan status pembukaan dilakukan di backend.
File gambar capsule lokal juga ditolak oleh server sampai kondisi pembukaan untuk jenis capsule tersebut terpenuhi.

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
      "capsule_type": "group",
      "created_at": "2026-12-30T01:16:53.967Z",
      "date_open": "2026-12-31T23:59:59.000Z",
      "is_open": false,
      "is_unlocked": false
    },
    "membership": {
      "id": 1,
      "is_confirm_to_open": false,
      "is_creator": true
    },
    "contents": []
  }
}
```

---

## 5. POST `/capsules/confirm-open` (atau `/capsules/:id/confirm-open`)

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

---

## Pengelolaan capsule

Capsule baru menyimpan `created_at`. Capsule yang sudah ada sebelum migrasi tidak
memiliki tanggal pembuatan yang dapat dipulihkan; nilainya tetap `null` dan API
tidak mengarang tanggal untuk data lama.

Sinkronkan schema dari folder `memoire-api` dengan `npm run db:push`.

### DELETE `/capsules/:id`

Hanya pembuat capsule yang dapat menghapusnya. Penghapusan menghapus capsule,
keanggotaan, memory, serta lampiran memory.

### DELETE `/capsules/:id/membership`

Anggota selain pembuat dapat keluar dari capsule. Memory yang sudah disimpan
anggota tersebut tetap berada di dalam capsule.

Kedua endpoint mengembalikan `403` jika pengguna tidak memiliki hak yang sesuai
dan `404` jika capsule tidak ditemukan.
