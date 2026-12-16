# gRPC Todo – the simplest possible gRPC learning project

A tiny TODO app whose only purpose is to teach you gRPC.
Stack: **Node.js + gRPC + PostgreSQL**. No Docker.

## What is gRPC (30 seconds)

- You describe your API in a **`.proto` file** (services + typed messages).
- The server implements those functions; a client calls them **like local functions**.
- Data travels as compact binary (Protobuf) over HTTP/2 – faster and strictly typed vs. JSON/REST.

## Architecture

```
Browser UI ──HTTP/JSON──► Gateway (:3000) ──gRPC──► gRPC Server (:50051) ──SQL──► PostgreSQL
Postman (gRPC tab) ─────────────────────────gRPC──►
```

The browser cannot speak raw gRPC, so `src/gateway.js` is a thin translator
(and also a nice example of a **gRPC client**).

## Project layout

| Path | Purpose |
|---|---|
| `proto/todo.proto` | **The contract** – start reading here |
| `src/server.js` | gRPC server: implements the 6 RPCs (full CRUD), talks to Postgres |
| `src/gateway.js` | gRPC client + HTTP gateway + serves the UI |
| `src/db.js`, `src/initDb.js`, `sql/init.sql` | Postgres connection and table creation |
| `src/logger.js` | Writes logs to console and `logs/*.log` |
| `public/index.html` | Minimal UI |
| `postman/` | Postman collection |
| `.env` / `.env.example` | Config (`.env` is git-ignored) |

## Setup

1. **Prerequisites:** Node 18+, PostgreSQL running locally, pgAdmin.
2. **Configure:** edit `.env` (copy from `.env.example` if missing) and set your Postgres password.
3. **Install:** `npm install`
4. **Run everything with ONE command:**
   ```bash
   npm start
   ```
   It creates the database + table if missing, then starts the gRPC server and the UI together (Ctrl+C stops both). No manual pgAdmin work needed – `sql/init.sql` is there if you want to run it yourself.

   Or run the parts separately (two terminals):
   ```bash
   npm run server    # gRPC server  :50051
   npm run gateway   # UI           http://localhost:3000
   ```
5. Open http://localhost:3000, add some todos, then refresh the `todos` table in pgAdmin to see them.

## CRUD map

| CRUD | RPC | HTTP (gateway) |
|---|---|---|
| Create | `CreateTodo` | `POST /api/todos` |
| Read | `ListTodos`, `GetTodo` | `GET /api/todos`, `GET /api/todos/:id` |
| Update | `UpdateTodo`, `ToggleTodo` | `PUT /api/todos/:id`, `POST /api/todos/:id/toggle` |
| Delete | `DeleteTodo` | `DELETE /api/todos/:id` |

## Trying real gRPC in Postman

1. *New → gRPC*.
2. Server URL: `localhost:50051` (leave TLS off).
3. *Service definition → Import a .proto file* → choose `proto/todo.proto`.
4. Pick a method, e.g. `TodoService/CreateTodo`, message:
   ```json
   { "title": "Learn gRPC" }
   ```
   then **Invoke**.
5. Other calls: `ListTodos` → `{}`, `GetTodo` / `ToggleTodo` / `DeleteTodo` → `{ "id": 1 }`, `UpdateTodo` → `{ "id": 1, "title": "New", "description": "x", "done": true }`.

Step-by-step with ready-to-paste messages: `postman/GRPC-requests.md`.

Also included: `postman/grpc-todo.postman_collection.json` (plain HTTP requests to the gateway, not real gRPC; set its `todoId` variable first) (import it via *Import*).
It hits the HTTP gateway, so the gateway must be running.

## Logs

Written to the `logs/` folder (git-ignored) and the console:
- `logs/grpc-server.log` – every RPC and DB error
- `logs/gateway.log` – every HTTP request forwarded as gRPC

### `logs/protobuf-conversion.log` - watch the JSON <-> Protobuf conversion

Dedicated log that shows every conversion step, byte by byte (field number, wire type, length, value), for both the gateway and the server:
`JSON -> PROTOBUF` (gateway, request) -> `PROTOBUF -> JS object` (server) -> `JS object -> PROTOBUF` (server, reply) -> `PROTOBUF -> JSON` (gateway). Implemented in `src/wire.js`.

### Reading the logs (follow one request by its `#id`)

```
#1 [1/4] HTTP IN   POST /api/todos  body={...}          <- browser -> gateway (plain JSON)
#1 [2/4] gRPC OUT  rpc=CreateTodo message={...}         <- gateway converts to a Protobuf message
#1       size: JSON=40B vs Protobuf=15B  hex=0a0a...    <- the real bytes on the wire
#1 [3/4] RECEIVED  rpc=CreateTodo ... metadata, deadline <- gRPC server side
#1       SQL INSERT ... in 3ms                           <- Postgres
#1 [3/4] REPLY     status=OK took=5ms
#1 [4/4] gRPC DONE total=8ms                             <- back at the gateway
```

## Why gRPC and not just HTTP/JSON?

In this demo the browser leg is plain HTTP, so you only see gRPC *between gateway and server*. The advantages show up there:
- **Strict contract:** `todo.proto` is the single source of truth; a wrong field type is an error, not a silent bug.
- **Compact binary:** the same message is much smaller than JSON (see the size lines in the logs).
- **Built-ins:** deadlines, metadata, standard status codes (`NOT_FOUND`...), streaming.
- **Generated clients** in any language from the same `.proto`.
Nothing is "manipulated" in the middle: the gateway only converts JSON <-> Protobuf; the data is the same.

## Things to explore next

- Add another field (e.g. `string due_date`) and carry it through DB → proto → server → UI.
- Break things: toggle a non-existent id and watch the `NOT_FOUND` status code.
- Next gRPC concepts: server streaming, client streaming, bidirectional streaming, metadata, deadlines, TLS.

## Troubleshooting

- `password authentication failed` → fix `PGPASSWORD` in `.env`.
- `ECONNREFUSED` → PostgreSQL is not running.
- UI shows `14 UNAVAILABLE` → the gRPC server isn't running (`npm run server`).
