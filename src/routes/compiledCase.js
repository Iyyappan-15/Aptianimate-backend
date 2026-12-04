const { spawn, execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { promisify } = require('node:util');
const exec = promisify(execFile);

const runtimes = {
  java: { image: 'eclipse-temurin:21-jdk', file: 'Main.java', command: 'java -XX:-UsePerfData -Xmx192m -XX:ActiveProcessorCount=1 Main.java' },
  cpp: { image: 'gcc:14', file: 'main.cpp', command: 'g++ -std=c++17 -O1 main.cpp -o solution && ./solution' }
};

async function availableLanguages() {
  const available = await Promise.all(Object.entries(runtimes).map(async ([language, { image }]) => {
    try {
      await exec('docker', ['image', 'inspect', image], { timeout: 2500, windowsHide: true });
      return language;
    } catch { return null; }
  }));
  return ['python', ...available.filter(Boolean)];
}

function runCompiled(language, source, input) {
  const { image, file, command } = runtimes[language];
  const name = 'apti-grade-' + randomUUID();
  // Source and test input travel over stdin. Only fixed runner commands reach the shell.
  const script = 'read -r src && printf %s "$src" | base64 -d > ' + file + ' && (' + command + ')';
  const args = ['run', '--rm', '-i', '--name', name, '--pull=never', '--network=none',
    '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--user=65534:65534',
    '--pids-limit=96', '--cpus=1', '--memory=512m', '--memory-swap=512m', '--ulimit', 'fsize=16777216:16777216',
    '--tmpfs', '/tmp:rw,exec,nosuid,nodev,size=96m,mode=1777', '-w', '/tmp', image, 'sh', '-c', script];
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, { windowsHide: true, stdio: ['pipe','pipe','pipe'] });
    let output = '', diagnostic = '', limit = '';
    const stop = reason => {
      if (limit) return;
      limit = reason;
      exec('docker', ['rm','-f',name], {timeout:5000, windowsHide:true}).catch(() => {});
      child.kill();
    };
    const timer = setTimeout(() => stop('Time limit'), 14000);
    child.stdout.on('data', chunk => { if (!limit) output += chunk; if (output.length > 16000) stop('Output limit'); });
    child.stderr.on('data', chunk => { if (!limit) diagnostic += chunk; if (diagnostic.length > 16000) stop('Output limit'); });
    child.stdin.on('error', () => {});
    child.on('error', error => {clearTimeout(timer); reject(error);});
    child.on('close', code => {
      clearTimeout(timer);
      if (!limit && (code === 125 || code === null)) return reject(Error('Local compiler unavailable'));
      resolve({status: limit || (code === 0 ? 'Completed' : 'Compiler or runtime error'), output:output.slice(0,16000), diagnostic:diagnostic.slice(0,3000)});
    });
    child.stdin.end(Buffer.from(source).toString('base64') + '\n' + input + '\n');
  });
}
module.exports = { availableLanguages, runCompiled };
