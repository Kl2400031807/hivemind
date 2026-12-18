// Runs the backend (port 3000) and the Vite frontend (port 5173) together.
// Open http://localhost:5173; Vite forwards /api requests to the backend.
import { spawn } from 'node:child_process';

const run = (name, args) => {
  const child = spawn('npm', args, { stdio: 'inherit', shell: process.platform === 'win32' });
  child.on('exit', (code) => {
    console.log(`${name} stopped (${code ?? 'signal'}).`);
    process.exit(code ?? 0);
  });
  return child;
};
const children = [
  run('backend', ['run', 'dev', '--prefix', 'backend']),
  run('frontend', ['run', 'dev', '--prefix', 'frontend']),
];
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => children.forEach((c) => c.kill(signal)));
