require('dotenv').config();
const path = require('path');
const express = require('express');
const { grpc, todoPackage } = require('./proto');
const { createLogger } = require('./logger');

const log = createLogger('gateway');
const conv = createLogger('protobuf-conversion'); // dedicated file: logs/protobuf-conversion.log
const { explain } = require('./wire');
const show = (rid, who, title, lines) => {
  conv.info(`#${rid} ${who} ${title}`);
  lines.forEach((l) => conv.info(`#${rid}     ${l}`));
};

// The gRPC CLIENT. This is how any app calls the server like a local function.
const client = new todoPackage.TodoService(
  `localhost:${process.env.GRPC_PORT || 50051}`,
  grpc.credentials.createInsecure()
);

// Browsers can't speak raw gRPC, so this tiny HTTP layer translates
// HTTP/JSON -> gRPC call -> HTTP/JSON, just to power the UI.
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

const httpStatus = {
  [grpc.status.INVALID_ARGUMENT]: 400,
  [grpc.status.NOT_FOUND]: 404,
};

let seq = 0;
const svc = todoPackage.TodoService.service;

function call(method, req, res, payload) {
  const rid = ++seq;
  const started = Date.now();
  const json = JSON.stringify(payload);
  const wire = svc[method].requestSerialize(payload); // what really travels over HTTP/2

  log.info(`#${rid} [1/4] HTTP IN   ${req.method} ${req.originalUrl}  body=${JSON.stringify(req.body || {})}`);
  log.info(`#${rid} [2/4] gRPC OUT  rpc=${method}  message=${json}`);
  log.info(`#${rid}       size: JSON=${Buffer.byteLength(json)}B  vs  Protobuf=${wire.length}B  hex=${wire.toString('hex') || '(empty)'}`);

  show(rid, '[GATEWAY]', `JSON -> PROTOBUF   (${method} request)`, [
    `input  JSON     : ${json}  (${Buffer.byteLength(json)} bytes)`,
    ...explain(method, 'request', wire),
  ]);

  // Metadata = gRPC's version of HTTP headers. The server will see this one.
  const md = new grpc.Metadata();
  md.set('x-request-id', String(rid));
  // Deadline = "give up if no answer in 5s" - built into gRPC, enforced for you.
  const opts = { deadline: Date.now() + 5000 };

  client[method](payload, md, opts, (err, reply) => {
    const ms = Date.now() - started;
    if (err) {
      log.error(`#${rid} [4/4] gRPC ERROR rpc=${method} status=${grpc.status[err.code]}(${err.code}) details="${err.details}" total=${ms}ms`);
      return res.status(httpStatus[err.code] || 500).json({ error: err.details });
    }
    const replyJson = JSON.stringify(reply);
    const replyWire = svc[method].responseSerialize(reply);
    show(rid, '[GATEWAY]', `PROTOBUF -> JSON   (${method} reply)`, [
      ...explain(method, 'response', replyWire),
      `output JSON     : ${replyJson}  (${Buffer.byteLength(replyJson)} bytes)`,
    ]);
    log.info(`#${rid} [4/4] gRPC DONE  rpc=${method} status=OK total=${ms}ms`);
    log.info(`#${rid}       reply size: JSON=${Buffer.byteLength(replyJson)}B  vs  Protobuf=${replyWire.length}B`);
    log.info(`#${rid}       HTTP OUT 200 ${replyJson}`);
    res.json(reply);
  });
}

app.get('/api/todos',         (req, res) => call('ListTodos',  req, res, {}));
app.post('/api/todos',        (req, res) => call('CreateTodo', req, res, { title: req.body.title, description: req.body.description }));
app.get('/api/todos/:id',     (req, res) => call('GetTodo',    req, res, { id: Number(req.params.id) }));
app.put('/api/todos/:id',     (req, res) => call('UpdateTodo', req, res, {
  id: Number(req.params.id),
  title: req.body.title,
  description: req.body.description,
  done: !!req.body.done,
}));
app.post('/api/todos/:id/toggle', (req, res) => call('ToggleTodo', req, res, { id: Number(req.params.id) }));
app.delete('/api/todos/:id',  (req, res) => call('DeleteTodo', req, res, { id: Number(req.params.id) }));

const port = process.env.HTTP_PORT || 3000;
app.listen(port, () => log.info(`UI/HTTP gateway on http://localhost:${port}`));
