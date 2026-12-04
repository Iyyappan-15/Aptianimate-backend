/* Execute exactly one test in a fresh WebAssembly guest. No host files, sockets,
   environment variables or Node callbacks are made available to Python. */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { WASI } from '@antonz/runno';
const require = createRequire(import.meta.url);
const binary = fs.readFileSync(require.resolve('@antonz/python-wasi/dist/python.wasm'));
const module = await WebAssembly.compile(binary);
let payload = '';
for await (const chunk of process.stdin) payload += chunk;
const { source, input } = JSON.parse(payload);
let output = '', diagnostic = '', offset = 0;
function capture(value, error) {
  if (output.length + diagnostic.length + value.length > 8192) throw Error('Output limit');
  if (error) diagnostic += value;
  else output += value;
}
const sandbox = new WASI({
  args: ['python', '-I', '-c', source],
  stdin: size => {
    const chunk = (input + '\n').slice(offset, offset + size);
    offset += chunk.length;
    return chunk || null;
  },
  stdout: value => capture(value, false), stderr: value => capture(value, true),
});
const instance = await WebAssembly.instantiate(module, sandbox.getImportObject());
try {
  const { exitCode } = sandbox.start({module, instance});
  console.log(JSON.stringify({output, diagnostic, status:exitCode===0?'Completed':'Python error'}));
} catch (error) {
  console.log(JSON.stringify({output:'',diagnostic:'',status:error.message==='Output limit'?'Output limit':'Execution limit'}));
}
