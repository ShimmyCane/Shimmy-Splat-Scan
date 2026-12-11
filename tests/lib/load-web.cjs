// Loads a browser script from web/ into a fresh vm context, so Node tests can run
// the same code the page runs. Returns window.MakeScan. Node 18+ only.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WEB = path.resolve(__dirname, '../../web');

function loadWeb(...files) {
  const sandbox = {
    console,
    Blob, Response, DecompressionStream, TextDecoder, TextEncoder, DataView, Uint8Array,
    ArrayBuffer, Map, Math, Number, Array, Object, Error, Promise, JSON, String, Set,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const f of files) {
    vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), sandbox, { filename: f });
  }
  return sandbox.MakeScan;
}

module.exports = { loadWeb, WEB };
