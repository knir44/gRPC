// Run:  node src/manual-encode.js
// Converts a JSON object to Protobuf bytes BY HAND (no library), to show what the library does.
// Message: CreateTodoRequest { string title = 1; string description = 2; }  (see proto/todo.proto)

function encodeString(fieldNumber, text) {
  const data = Buffer.from(text, 'utf8');                 // 1) the string -> UTF-8 bytes
  const tag = (fieldNumber << 3) | 2;                     // 2) tag = field number + wire type 2 (length-delimited)
  return Buffer.concat([Buffer.from([tag]), Buffer.from([data.length]), data]); // 3) tag + length + data
  // (length is a single byte here, fine for strings < 128 bytes; real Protobuf uses a "varint")
}

function encodeCreateTodoRequest(obj) {
  return Buffer.concat([
    encodeString(1, obj.title),
    encodeString(2, obj.description),
  ]);
}

const json = { title: 'tmp', description: 'hello' };
const bytes = encodeCreateTodoRequest(json);
console.log('JSON      :', JSON.stringify(json), `(${JSON.stringify(json).length} bytes)`);
console.log('Protobuf  :', bytes.toString('hex').replace(/(..)/g, '$1 ').trim(), `(${bytes.length} bytes)`);

// Compare with what the real library produces for the same object:
const { todoPackage } = require('./proto');
const lib = todoPackage.TodoService.service.CreateTodo.requestSerialize(json);
console.log('Library   :', lib.toString('hex').replace(/(..)/g, '$1 ').trim());
console.log('Identical?', bytes.equals(lib));
