# Real gRPC in Postman – exact steps

Postman cannot import gRPC requests from a normal collection file, so you create ONE gRPC request
and switch the method. Total setup: about 1 minute.

## 0. Before you start
`npm start` must be running (the gRPC server listens on `localhost:50051`).

## 1. Create the request (once)
1. **New** (top-left) -> **gRPC**.
2. Server URL: `localhost:50051`  (no `http://`, TLS off / lock icon open).
3. Next to the URL click **Select a method** -> **Import a .proto file** -> pick `proto/todo.proto` from this project -> **Next/Import as API**.
4. Click **Select a method** and pick a method from `todo.TodoService` (list below).
5. Open the **Message** tab, paste the matching JSON, click **Invoke**.

(You can **Save** the request, then duplicate it for each method.)

## 2. Methods and the exact message for each

| Method (`todo.TodoService/...`) | Message to paste in the **Message** tab |
|---|---|
| `CreateTodo` | `{ "title": "My first gRPC todo", "description": "created from Postman" }` |
| `ListTodos`  | `{}` |
| `GetTodo`    | `{ "id": 5 }` |
| `UpdateTodo` | `{ "id": 5, "title": "Edited", "description": "via gRPC", "done": false }` |
| `ToggleTodo` | `{ "id": 5 }` |
| `DeleteTodo` | `{ "id": 5 }` |

Run `CreateTodo` first and use the `id` it returns in the other messages.
The `id` is inside the message – there is no URL like `/api/todos/5` in real gRPC.

## 3. What to look at
- Postman's response shows the decoded reply and the gRPC status (`0 OK`, or e.g. `5 NOT_FOUND`).
- `logs/grpc-server.log` and `logs/protobuf-conversion.log`: your call appears with **no** `[GATEWAY]` / `HTTP IN` line,
  because the gateway was not involved. Postman itself did the JSON -> Protobuf conversion.
- Try `GetTodo` with `{ "id": 99999 }` to see a real gRPC error: `NOT_FOUND`.
