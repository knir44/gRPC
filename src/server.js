require('dotenv').config();
const { grpc, todoPackage } = require('./proto');
const pool = require('./db');
const { createLogger } = require('./logger');

const log = createLogger('grpc-server');
const conv = createLogger('protobuf-conversion'); // dedicated file: logs/protobuf-conversion.log
const { explain } = require('./wire');
const show = (rid, title, lines) => {
  conv.info(`#${rid} [SERVER ] ${title}`);
  lines.forEach((l) => conv.info(`#${rid}     ${l}`));
};
const svc = todoPackage.TodoService.service; // method definitions, incl. (de)serializers

// Every SQL statement is logged with its duration.
async function query(sql, params) {
  const t = Date.now();
  const r = await pool.query(sql, params);
  log.info(`      SQL  ${sql.replace(/\s+/g, ' ')}  params=${JSON.stringify(params || [])}  -> ${r.rowCount} row(s) in ${Date.now() - t}ms`);
  return r;
}

// Wraps every RPC handler to log what gRPC actually received and sent.
function traced(name, fn) {
  return (call, cb) => {
    const started = Date.now();
    const rid = (call.metadata.get('x-request-id')[0]) || '-';
    const wire = svc[name].requestSerialize(call.request); // the exact bytes that crossed the network
    const deadline = call.getDeadline();
    show(rid, `PROTOBUF -> JS object   (${name} request)`, [
      ...explain(name, 'request', wire),
      `output object   : ${JSON.stringify(call.request)}`,
    ]);
    log.info(`#${rid} [3/4] RECEIVED rpc=${name} from=${call.getPeer()}`);
    log.info(`#${rid}       decoded message : ${JSON.stringify(call.request)}`);
    log.info(`#${rid}       protobuf bytes  : ${wire.length}B  hex=${wire.toString('hex') || '(empty)'}`);
    log.info(`#${rid}       metadata        : ${JSON.stringify(call.metadata.getMap())}`);
    log.info(`#${rid}       deadline        : ${deadline === Infinity ? 'none' : `in ${deadline - Date.now()}ms`}`);
    fn(call, (err, reply) => {
      const ms = Date.now() - started;
      if (err) {
        log.error(`#${rid} [3/4] REPLY    rpc=${name} status=${grpc.status[err.code]}(${err.code}) message="${err.message}" took=${ms}ms`);
      } else {
        const out = svc[name].responseSerialize(reply);
        show(rid, `JS object -> PROTOBUF   (${name} reply)`, [
          `input object    : ${JSON.stringify(reply)}`,
          ...explain(name, 'response', out),
        ]);
        log.info(`#${rid} [3/4] REPLY    rpc=${name} status=OK(0) took=${ms}ms`);
        log.info(`#${rid}       reply message   : ${JSON.stringify(reply)}`);
        log.info(`#${rid}       protobuf bytes  : ${out.length}B  hex=${out.toString('hex') || '(empty)'}`);
      }
      cb(err, reply);
    });
  };
}

// Every handler has the shape (call, callback):
//   call.request  = the incoming message
//   callback(err, response) = send the reply
const handlers = {
  async CreateTodo(call, cb) {
    try {
      const title = (call.request.title || '').trim();
      if (!title) {
        return cb({ code: grpc.status.INVALID_ARGUMENT, message: 'title is required' });
      }
      const { rows } = await query(
        'INSERT INTO todos (title, description) VALUES ($1, $2) RETURNING *',
        [title, (call.request.description || '').trim()]);
      log.info(`CreateTodo id=${rows[0].id} title="${title}"`);
      cb(null, rows[0]);
    } catch (e) { fail(cb, 'CreateTodo', e); }
  },

  async ListTodos(_call, cb) {
    try {
      const { rows } = await query('SELECT * FROM todos ORDER BY id');
      log.info(`ListTodos count=${rows.length}`);
      cb(null, { todos: rows });
    } catch (e) { fail(cb, 'ListTodos', e); }
  },

  async GetTodo(call, cb) {
    try {
      const { rows } = await query('SELECT * FROM todos WHERE id = $1', [call.request.id]);
      if (!rows.length) {
        return cb({ code: grpc.status.NOT_FOUND, message: 'todo not found' });
      }
      log.info(`GetTodo id=${rows[0].id}`);
      cb(null, rows[0]);
    } catch (e) { fail(cb, 'GetTodo', e); }
  },

  async UpdateTodo(call, cb) {
    try {
      const { id, description, done } = call.request;
      const title = (call.request.title || '').trim();
      if (!title) {
        return cb({ code: grpc.status.INVALID_ARGUMENT, message: 'title is required' });
      }
      const { rows } = await query(
        'UPDATE todos SET title=$2, description=$3, done=$4 WHERE id=$1 RETURNING *',
        [id, title, (description || '').trim(), done]);
      if (!rows.length) {
        return cb({ code: grpc.status.NOT_FOUND, message: 'todo not found' });
      }
      log.info(`UpdateTodo id=${id} title="${title}"`);
      cb(null, rows[0]);
    } catch (e) { fail(cb, 'UpdateTodo', e); }
  },

  async ToggleTodo(call, cb) {
    try {
      const { rows } = await query(
        'UPDATE todos SET done = NOT done WHERE id = $1 RETURNING *', [call.request.id]);
      if (!rows.length) {
        return cb({ code: grpc.status.NOT_FOUND, message: 'todo not found' });
      }
      log.info(`ToggleTodo id=${rows[0].id} done=${rows[0].done}`);
      cb(null, rows[0]);
    } catch (e) { fail(cb, 'ToggleTodo', e); }
  },

  async DeleteTodo(call, cb) {
    try {
      const r = await query('DELETE FROM todos WHERE id = $1', [call.request.id]);
      if (!r.rowCount) {
        return cb({ code: grpc.status.NOT_FOUND, message: 'todo not found' });
      }
      log.info(`DeleteTodo id=${call.request.id}`);
      cb(null, {});
    } catch (e) { fail(cb, 'DeleteTodo', e); }
  },
};

function fail(cb, name, e) {
  log.error(`${name} failed: ${e.message}`);
  cb({ code: grpc.status.INTERNAL, message: e.message });
}

const server = new grpc.Server();
server.addService(svc, Object.fromEntries(
  Object.entries(handlers).map(([name, fn]) => [name, traced(name, fn)])));

const addr = `0.0.0.0:${process.env.GRPC_PORT || 50051}`;
server.bindAsync(addr, grpc.ServerCredentials.createInsecure(), (err) => {
  if (err) { log.error(`bind failed: ${err.message}`); process.exit(1); }
  log.info(`gRPC server listening on ${addr}`);
});
