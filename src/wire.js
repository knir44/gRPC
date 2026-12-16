// Explains, byte by byte, how a Protobuf message looks on the wire.
// Used only for learning: it decodes the REAL bytes and labels every part.
const path = require('path');
const protobuf = require('protobufjs');

const root = protobuf.loadSync(path.join(__dirname, '..', 'proto', 'todo.proto'));
const service = root.lookupService('todo.TodoService');
const WIRE = { 0: 'varint', 1: '64-bit', 2: 'length-delimited', 5: '32-bit' };

// which message type does this RPC take / return?
function typeOf(method, direction) {
  const m = service.methods[method];
  return root.lookupType(direction === 'request' ? m.requestType : m.responseType);
}

function readVarint(buf, pos) {
  let result = 0, shift = 0, b;
  do { b = buf[pos++]; result += (b & 0x7f) * 2 ** shift; shift += 7; } while (b & 0x80);
  return [result, pos];
}

const hex = (b) => b.toString('hex').replace(/(..)/g, '$1 ').trim();

function explainBytes(type, buf, indent, lines) {
  const pad = '    '.repeat(indent);
  const seen = new Set();
  let pos = 0;
  while (pos < buf.length) {
    const tagStart = pos;
    let tag; [tag, pos] = readVarint(buf, pos);
    const no = tag >>> 3, wt = tag & 7;
    const f = type.fieldsById[no];
    const name = f ? f.name : '?';
    seen.add(no);
    const tagHex = hex(buf.subarray(tagStart, pos));
    const head = `${pad}field ${no} "${name}"  tag=[${tagHex}] = (field ${no} << 3) | wiretype ${wt} (${WIRE[wt]})`;
    if (wt === 0) {
      const start = pos; let v; [v, pos] = readVarint(buf, pos);
      lines.push(`${head}`, `${pad}    value bytes=[${hex(buf.subarray(start, pos))}] -> ${f && f.type === 'bool' ? Boolean(v) : v}`);
    } else if (wt === 2) {
      const lenStart = pos; let len; [len, pos] = readVarint(buf, pos);
      const data = buf.subarray(pos, pos + len); pos += len;
      lines.push(head, `${pad}    length=[${hex(buf.subarray(lenStart, pos - len))}] -> ${len} bytes, data=[${hex(data)}]`);
      if (f && f.resolvedType && f.resolvedType.fieldsById) {
        lines.push(`${pad}    (nested message "${f.resolvedType.name}"):`);
        explainBytes(f.resolvedType, data, indent + 2, lines);
      } else {
        lines.push(`${pad}    -> "${data.toString('utf8')}"`);
      }
    } else {
      lines.push(head, `${pad}    (unsupported wire type in this demo)`); break;
    }
  }
  // proto3 does not send default values at all - worth seeing!
  Object.values(type.fieldsById).forEach((f) => {
    if (!seen.has(f.id) && !f.repeated) {
      lines.push(`${pad}field ${f.id} "${f.name}"  NOT SENT (field absent on the wire -> receiver assumes its default value)`);
    }
  });
}

// Returns an array of log lines describing the conversion.
function explain(method, direction, bytes) {
  const type = typeOf(method, direction);
  const lines = [`message type: ${type.name}  |  ${bytes.length} bytes on the wire: [${hex(bytes) || 'empty'}]`];
  explainBytes(type, bytes, 1, lines);
  // gRPC adds a 5-byte header in front of every message on the HTTP/2 stream
  const hdr = Buffer.alloc(5); hdr.writeUInt32BE(bytes.length, 1);
  lines.push(`    + gRPC frame header added on the network: [${hex(hdr)}] = compressed-flag(0) + length(${bytes.length}) -> total ${bytes.length + 5} bytes`);
  return lines;
}

module.exports = { explain };
