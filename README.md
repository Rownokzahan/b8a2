# EventHive API

EventHive is an event and ticket-booking platform built with Express 5, TypeScript and PostgreSQL. Attendees can browse events, book tickets and manage their bookings. Organizers can also manage their own events.

## Project links

| Resource | Link |
| --- | --- |
| Live API | [https://b8a2-drab.vercel.app/](https://b8a2-drab.vercel.app/) |
| Interview video | [https://drive.google.com/file/d/1Ff2_OJulykuMV0TFXFpImkfUpxhBVshq/view](https://drive.google.com/file/d/1Ff2_OJulykuMV0TFXFpImkfUpxhBVshq/view) |

## Setup

### Prerequisites

- Node.js 22.x or 24.x LTS
- npm
- PostgreSQL

### Run locally

1. Install dependencies.

   ```sh
   npm ci
   ```

2. Copy `.env.example` to `.env`.

   ```sh
   cp .env.example .env
   ```

   On PowerShell, use `Copy-Item .env.example .env`.

3. Set `DATABASE_URL` and `JWT_SECRET` in `.env`. Use a strong random secret.
4. Start the server.

   ```sh
   npm run dev
   ```

The local API base URL is `http://localhost:8000/api/v1` when `PORT=8000`. The server creates missing tables on startup. Existing tables are not altered automatically. If `bookings.total_price` is still an integer, migrate it to `NUMERIC(20, 2)` before using decimal prices.

### Environment example

```dotenv
PORT=8000
DATABASE_URL=postgresql://username:password@localhost:5432/eventhive
JWT_SECRET=replace-with-a-long-random-secret
JWT_EXPIRES_IN=7d
```

Keep the real `.env` private.

## API reference

All endpoints use the `/api/v1` prefix. Send JSON bodies with `Content-Type: application/json`.

Protected routes accept either `Authorization: Bearer <JWT_TOKEN>` or `Authorization: <JWT_TOKEN>`. Obtain the token from the login endpoint.

Successful responses have this structure

```json
{
  "success": true,
  "message": "Operation description",
  "data": {}
}
```

Errors contain `success: false` and `message`. Validation errors also include an `errors` array of `{ "field": "...", "message": "..." }` entries. Unexpected failures return `500`.

### 1. Register

**POST /api/v1/auth/signup** · Public

```json
{
  "name": "Sarah Connor",
  "email": "sarah@example.com",
  "password": "securePassword123",
  "role": "organizer"
}
```

`role` is optional and defaults to `attendee`. Accepted roles are `attendee` and `organizer`.

**201** — `User registered successfully`

```json
{
  "success": true,
  "message": "User registered successfully",
  "data": {
    "id": 1,
    "name": "Sarah Connor",
    "email": "sarah@example.com",
    "role": "organizer",
    "created_at": "2026-11-15T09:00:00.000Z",
    "updated_at": "2026-11-15T09:00:00.000Z"
  }
}
```

**Errors** — `400` invalid input, `409` email already registered.

### 2. Login

**POST /api/v1/auth/login** · Public

```json
{
  "email": "sarah@example.com",
  "password": "securePassword123"
}
```

**200** — `Login successful`

```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "token": "<JWT_TOKEN>",
    "user": {
      "id": 1,
      "name": "Sarah Connor",
      "email": "sarah@example.com",
      "role": "organizer"
    }
  }
}
```

**Errors** — `400` invalid input, `401` invalid credentials.

### 3. Create an event

**POST /api/v1/events** · Organizer

```json
{
  "title": "TypeScript Workshop",
  "description": "A practical TypeScript session.",
  "category": "tech",
  "date": "2030-12-10T10:00:00.000Z",
  "location": "Dhaka Tech Hub",
  "total_seats": 50,
  "price": 1500
}
```

All fields are required. `total_seats` must be a positive integer and `price` must be nonnegative with at most two decimal places. The organizer ID comes from the token.

**201** — `Event created successfully`

```json
{
  "success": true,
  "message": "Event created successfully",
  "data": {
    "id": 1,
    "title": "TypeScript Workshop",
    "description": "A practical TypeScript session.",
    "category": "tech",
    "date": "2030-12-10T10:00:00.000Z",
    "location": "Dhaka Tech Hub",
    "total_seats": 50,
    "available_seats": 50,
    "price": "1500.00",
    "organizer_id": 1,
    "created_at": "2026-11-15T10:30:00.000Z",
    "updated_at": "2026-11-15T10:30:00.000Z"
  }
}
```

**Errors** — `400` invalid input, `401` authentication required, `403` organizer role required.

### 4. List events

**GET /api/v1/events** · Public

Optional `search` query parameter matches the title or description, ignoring case.

```http
GET /api/v1/events?search=TypeScript
```

**200** — `Events retrieved successfully`. `data` is an array of events, newest first. Empty results return `[]`.

**Errors** — `400` invalid search parameter.

### 5. Get an event

**GET /api/v1/events/:id** · Public

**200** — `Event retrieved successfully`. `data` contains the event and an `organizer` object with `id`, `name` and `email`.

**Errors** — `400` invalid ID, `404` event not found.

### 6. Update an event

**PATCH /api/v1/events/:id** · Owning organizer

Send at least one of `title`, `description`, `category`, `date`, `location`, `total_seats` or `price`.

```json
{
  "title": "TypeScript Masterclass",
  "total_seats": 60
}
```

Capacity cannot fall below confirmed tickets sold. Price changes apply to future bookings.

**200** — `Event updated successfully`. `data` is the updated event.

**Errors** — `400` invalid input or capacity, `401` authentication required, `403` not the owner, `404` event not found.

### 7. Delete an event

**DELETE /api/v1/events/:id** · Owning organizer

Deletion is blocked when confirmed bookings exist. Cancelled bookings are removed with the event.

**200** — `Event deleted successfully`, with `data: null`.

**Errors** — `400` invalid ID or confirmed bookings exist, `401` authentication required, `403` not the owner, `404` event not found.

### 8. Book tickets

**POST /api/v1/bookings** · Attendee or organizer

```json
{
  "event_id": 1,
  "tickets_booked": 2
}
```

Both fields must be positive integers. The event must be in the future and have enough seats. The server calculates the total price and deducts seats in a transaction.

**201** — `Tickets booked successfully`

```json
{
  "success": true,
  "message": "Tickets booked successfully",
  "data": {
    "id": 1,
    "event_id": 1,
    "attendee_id": 2,
    "tickets_booked": 2,
    "total_price": "3000.00",
    "status": "confirmed",
    "created_at": "2026-11-15T11:15:00.000Z",
    "updated_at": "2026-11-15T11:15:00.000Z"
  }
}
```

**Errors** — `400` invalid input, event started or insufficient seats, `401` authentication required, `403` booking your own event, `404` event not found.

### 9. Get booking history

**GET /api/v1/bookings** · Authenticated user

**200** — `Bookings retrieved successfully`. Returns the caller's confirmed and cancelled bookings, newest first. An empty history returns `[]`.

```json
{
  "success": true,
  "message": "Bookings retrieved successfully",
  "data": [
    {
      "id": 1,
      "event": {
        "id": 1,
        "title": "TypeScript Workshop",
        "date": "2030-12-10T10:00:00.000Z",
        "location": "Dhaka Tech Hub"
      },
      "tickets_booked": 2,
      "total_price": "3000.00",
      "status": "confirmed",
      "created_at": "2026-11-15T11:15:00.000Z"
    }
  ]
}
```

**Errors** — `401` invalid or missing token.

### 10. Cancel a booking

**PATCH /api/v1/bookings/:id/cancel** · Booking owner

No request body is required. Cancellation restores the booked seats before the event starts.

**200** — `Booking cancelled successfully`. `data` is the updated booking with status `cancelled` and a refreshed `updated_at`.

**Errors** — `400` invalid ID or event already started, `401` authentication required, `403` not the owner, `404` booking not found, `409` already cancelled.
