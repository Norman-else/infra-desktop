// Stand-in for `python -m vault_mcp.web_ui` in tests: same flags, ready line, /api/health and /api/login.
// FAKE_VAULT_STATE sets the health ("authenticated" / "unauthenticated" / "error");
// FAKE_VAULT_STATE_FILE, if set, overrides state dynamically from disk;
// FAKE_VAULT_LOGIN_FIXES=1 makes POST /api/login switch it to "authenticated";
// FAKE_VAULT_LOGIN_FAILS=N fails the first N POST /api/login calls with { success: false, message };
// FAKE_VAULT_LOGIN_ERROR sets the error message returned when login fails;
// requests are appended to FAKE_VAULT_LOG;
// FAKE_VAULT_EXIT_DELAY_MS keeps the port for that long after SIGTERM, like a slow shutdown.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const port = Number(arg('--port'));
const env = arg('--env');
const stateFile = process.env.FAKE_VAULT_STATE_FILE;
let state = process.env.FAKE_VAULT_STATE ?? 'authenticated';
let failLeft = Number(process.env.FAKE_VAULT_LOGIN_FAILS ?? '0');
const loginError = process.env.FAKE_VAULT_LOGIN_ERROR ?? 'login failed';
const readState = () => (stateFile && existsSync(stateFile) ? readFileSync(stateFile, 'utf8').trim() : state);
const writeState = (s) => {
  state = s;
  if (stateFile) writeFileSync(stateFile, s);
};
const log = (line) => process.env.FAKE_VAULT_LOG && appendFileSync(process.env.FAKE_VAULT_LOG, line + '\n');

const server = createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d));
  req.on('end', () => {
    log(`${req.method} ${req.url} ${body}`.trim());
    if (req.url === '/api/health') {
      const cur = readState();
      const out = { environment: env, vault: cur, ...(cur === 'error' ? { message: 'boom' } : {}) };
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(out));
    } else if (req.url === '/api/login' && req.method === 'POST') {
      if (failLeft > 0) {
        failLeft--;
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ success: false, message: loginError }));
        return;
      }
      if (process.env.FAKE_VAULT_LOGIN_FIXES === '1') writeState('authenticated');
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"success":true}');
    } else res.writeHead(200, { 'content-type': 'text/html' }).end('<html>fake vault</html>');
  });
});
server.on('error', () => {
  console.error(`Port ${port} is already in use`);
  process.exit(2);
});
if (process.env.FAKE_VAULT_EXIT_DELAY_MS)
  process.on('SIGTERM', () => setTimeout(() => process.exit(0), Number(process.env.FAKE_VAULT_EXIT_DELAY_MS)));
if (process.env.FAKE_VAULT_READY_EARLY === '1') {
  // Like vault-mcp: the ready line can come just before the server accepts connections.
  console.log(`VAULT_WEB_UI_READY http://127.0.0.1:${port}`);
  setTimeout(() => server.listen(port, '127.0.0.1'), 1500);
} else server.listen(port, '127.0.0.1', () => console.log(`VAULT_WEB_UI_READY http://127.0.0.1:${port}`));
