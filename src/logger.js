const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'logs');
fs.mkdirSync(dir, { recursive: true });

// Returns a tiny logger that writes to console AND logs/<name>.log
function createLogger(name) {
  const file = path.join(dir, `${name}.log`);
  const write = (level, msg) => {
    const line = `${new Date().toISOString()} [${level}] ${msg}`;
    console.log(line);
    fs.appendFileSync(file, line + '\n');
  };
  return {
    info: (m) => write('INFO', m),
    error: (m) => write('ERROR', m),
  };
}

module.exports = { createLogger };
