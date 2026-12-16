const path = require('path');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');

// Loads todo.proto at runtime (no code generation step needed).
const def = protoLoader.loadSync(path.join(__dirname, '..', 'proto', 'todo.proto'), {
  keepCase: true,
  defaults: true, // so done=false / empty fields are always present
});

module.exports = { grpc, todoPackage: grpc.loadPackageDefinition(def).todo };
