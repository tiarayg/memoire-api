# Anonymous Capsule Module Documentation

Base URL: `/anonymous-capsule`

> [!IMPORTANT]
> Semua endpoint pada modul ini dilindungi oleh **`auth_middleware.js`**.
> Sertakan header `Authorization: Bearer <token>` pada setiap request.
> Request tanpa token atau dengan token yang tidak valid/kedaluwarsa akan menerima respon `401 Unauthorized`.

---

## 1. GET `/anonymous-capsule/`

Mengambil data anonymous capsule dengan urutan **terbaru lebih dulu** (`created_at DESC, id DESC`, atau `sort=random` bila ingin acak), membawa data relasi gambar (`images`), informasi emoticon, `created_at`, jumlah like (`likes_count`), dan status `is_liked`. Menggunakan paginasi bawaan dengan default 5 data per halaman (`pagination.js`).

### Query Parameters

| Parameter     | Type   | Default  | Deskripsi                                                              |
|---------------|--------|----------|------------------------------------------------------------------------|
| `page`        | number | `1`      | Nomor halaman                                                          |
| `limit`       | number | `5`      | Jumlah data per halaman                                                |
| `search`      | string | —        | Filter kata kunci pada `title` atau `content`                          |
| `emoticon_id` | number | —        | Filter berdasarkan ID emoticon                                         |
| `sort`        | string | `latest` | `latest` (terbaru dulu) atau `random` (acak)                           |
| `seed`        | string | —        | Seed pengacakan konsisten saat `sort=random`                           |

### Headers

| Header          | Type   | Required | Contoh                         |
|-----------------|--------|----------|--------------------------------|
| `Authorization` | string | ✅       | `Bearer eyJhbGciOiJIUzI1Ni...` |

### Response `200 OK`

```json
{
  "success": true,
  "message": "Anonymous capsules retrieved.",
  "data": {
    "items": [
      {
        "id": 14,
        "user_id": 3,
        "emoticons_id": 2,
        "title": "Hari yang cukup berat",
        "content": "Hari ini semuanya terasa melelahkan, tapi semoga besok bisa lebih baik.",
        "created_at": "2026-12-29T04:36:00.000Z",
        "emoticon": {
          "id": 2,
          "name": "😢 Sad"
        },
        "images": [
          {
            "id": 1,
            "img_url": "https://bucket-name.s3.ap-southeast-1.amazonaws.com/anonymous-capsules/uuid-1.jpg"
          }
        ],
        "likes_count": 8,
        "is_liked": true
      }
    ],
    "pagination": {
      "total": 35,
      "total_pages": 7,
      "current_page": 1,
      "per_page": 5,
      "has_next": true,
      "has_prev": false
    }
  }
}
```

---

## 2. POST `/anonymous-capsule/like`

Melakukan toggle like/unlike pada anonymous capsule. Jika user belum pernah like, sistem akan menambahkan like. Jika user sudah pernah like, sistem akan menghapus like (unlike).

### Headers

| Header          | Type   | Required | Contoh                         |
|-----------------|--------|----------|--------------------------------|
| `Authorization` | string | ✅       | `Bearer eyJhbGciOiJIUzI1Ni...` |
| `Content-Type`  | string | ✅       | `application/json`             |

### Request Body

```json
{
  "user_id": 3,
  "anonymous_capsule_id": 14
}
```

| Field                  | Type    | Required | Deskripsi                         |
|------------------------|---------|----------|-----------------------------------|
| `user_id`              | integer | ✅       | ID user yang melakukan aksi like |
| `anonymous_capsule_id` | integer | ✅       | ID anonymous capsule target       |

### Response `200 OK` (Saat di-Like)

```json
{
  "success": true,
  "message": "Anonymous capsule liked successfully.",
  "data": {
    "liked": true,
    "message": "Anonymous capsule liked successfully."
  }
}
```

### Response `200 OK` (Saat di-Unlike)

```json
{
  "success": true,
  "message": "Anonymous capsule unliked successfully.",
  "data": {
    "liked": false,
    "message": "Anonymous capsule unliked successfully."
  }
}
```

### Response `404 Not Found`

```json
{
  "success": false,
  "message": "Anonymous capsule not found."
}
```

---

## 3. GET `/anonymous-capsule/list-emoticon`

Menampilkan seluruh daftar isi tabel `emoticons`. Berguna untuk menampilkan pilihan mood/emoticon saat user ingin membuat anonymous capsule baru tanpa memerlukan role admin.

### Headers

| Header          | Type   | Required | Contoh                         |
|-----------------|--------|----------|--------------------------------|
| `Authorization` | string | ✅       | `Bearer eyJhbGciOiJIUzI1Ni...` |

### Response `200 OK`

```json
{
  "success": true,
  "message": "Emoticons retrieved.",
  "data": [
    {
      "id": 1,
      "name": "😊 Happy"
    },
    {
      "id": 2,
      "name": "😢 Sad"
    },
    {
      "id": 3,
      "name": "🔥 Energetic"
    }
  ]
}
```

---

## 4. POST `/anonymous-capsule`

Membuat anonymous capsule baru. Request dikirim dalam format **`multipart/form-data`** karena mendukung upload multiple images secara opsional. Jika gambar dilampirkan, file akan otomatis diunggah ke AWS S3 menggunakan `s3helper.js` dan URL publiknya disimpan ke tabel `anonymous_capsule_images`.

### Headers

| Header          | Type   | Required | Contoh                         |
|-----------------|--------|----------|--------------------------------|
| `Authorization` | string | ✅       | `Bearer eyJhbGciOiJIUzI1Ni...` |
| `Content-Type`  | string | ✅       | `multipart/form-data`          |

### Form-Data Body

| Field         | Type     | Required | Deskripsi                                        |
|---------------|----------|----------|--------------------------------------------------|
| `user_id`     | integer  | ✅       | ID user pembuat                                  |
| `emoticon_id` | integer  | ✅       | ID emoticon yang dipilih                         |
| `title`       | string   | ❌       | Judul kapsul (opsional, maks. 255 karakter)      |
| `content`     | string   | ✅       | Isi tulisan / unek-unek kapsul                   |
| `images`      | file[]   | ❌       | File foto/gambar (bisa multiple, max 5 file, 10MB/file) |

### Response `201 Created`

```json
{
  "success": true,
  "message": "Anonymous capsule created.",
  "data": {
    "id": 15,
    "user_id": 3,
    "emoticons_id": 1,
    "title": "Awal yang baru",
    "content": "Hari ini akhirnya berhasil menyelesaikan tugas yang sudah lama tertunda!",
    "emoticon": {
      "id": 1,
      "name": "😊 Happy"
    },
    "images": [
      {
        "id": 2,
        "img_url": "https://bucket-name.s3.ap-southeast-1.amazonaws.com/anonymous-capsules/abc-123.jpg"
      }
    ],
    "likes_count": 0
  }
}
```

### Response `422 Unprocessable Entity` (Validation Error)

```json
{
  "success": false,
  "message": "Validation failed.",
  "errors": [
    {
      "type": "field",
      "value": "",
      "msg": "title is required.",
      "path": "title",
      "location": "body"
    }
  ]
}
```

---

## 5. DELETE `/anonymous-capsule/:id`

Menghapus data anonymous capsule beserta relasi gambar di tabel `anonymous_capsule_images`, file fisik di AWS S3 (jika ada), dan data likes di tabel `anonymous_capsule_likes`.

### Path Parameters

| Parameter | Type    | Required | Deskripsi                     |
|-----------|---------|----------|-------------------------------|
| `id`      | integer | ✅       | ID anonymous capsule          |

### Headers

| Header          | Type   | Required | Contoh                         |
|-----------------|--------|----------|--------------------------------|
| `Authorization` | string | ✅       | `Bearer eyJhbGciOiJIUzI1Ni...` |

### Response `200 OK`

```json
{
  "success": true,
  "message": "Anonymous capsule deleted.",
  "data": {
    "id": 15
  }
}
```

### Response `403 Forbidden`

```json
{
  "success": false,
  "message": "Forbidden. You can only delete your own anonymous capsule."
}
```

### Response `404 Not Found`

```json
{
  "success": false,
  "message": "Anonymous capsule not found."
}
```

---

## 6. GET `/anonymous-capsule/:id`

Mengambil detail 1 anonymous capsule berdasarkan ID (digunakan saat link cerita dibagikan ke media sosial). Endpoint ini dapat diakses secara publik tanpa wajib login (jika header `Authorization` disertakan, field `is_liked` ikut dihitung).

### Path Parameters

| Parameter | Type    | Required | Deskripsi            |
|-----------|---------|----------|----------------------|
| `id`      | integer | ✅       | ID anonymous capsule |

### Response `200 OK`

```json
{
  "success": true,
  "message": "Anonymous capsule retrieved.",
  "data": {
    "id": 15,
    "user_id": 3,
    "emoticons_id": 1,
    "title": "",
    "content": "Hari ini akhirnya berhasil menyelesaikan tugas yang sudah lama tertunda!",
    "emoticon": {
      "id": 1,
      "name": "😊 Happy"
    },
    "images": [],
    "likes_count": 4,
    "is_liked": false
  }
}
```
