'use strict';

// LAB12: the image contains code; Kubernetes supplies configuration.
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const PORT = Number(process.env.PORT || 8080);

// Edit these defaults in VS Code before the first image build.
// APP_* environment variables from app.yaml / Helm override the defaults.
const OWNER = process.env.APP_OWNER || 'VARDAS_PAVARDE';
const TITLE = process.env.APP_TITLE || 'Mano AKS laboratorija';
const VERSION = process.env.APP_VERSION || 'v1'; // configuration label, NOT the image tag
const IMAGE_MESSAGE = 'IMAGE V1: mano pirmoji konteinerizuota aplikacija.';
const IMAGE_TAG = process.env.LAB_IMAGE_TAG || 'local'; // baked in by Dockerfile
const requestedColor = process.env.APP_COLOR || '#2563eb';
const COLOR = /^#[0-9a-fA-F]{6}$/.test(requestedColor) ? requestedColor : '#2563eb';

// Downward API: values belong to this particular Pod and Node.
const POD_NAME = process.env.POD_NAME || os.hostname();
const POD_IP = process.env.POD_IP || '127.0.0.1';
const NAMESPACE = process.env.POD_NAMESPACE || 'local';
const NODE_NAME = process.env.NODE_NAME || 'Ne Kubernetes';
const NODE_IP = process.env.NODE_IP || '-';
const POD_HASH = process.env.POD_TEMPLATE_HASH || '-';
let requestCount = 0;

// Real Kubernetes versions, not manually entered environment variables.
// The dedicated ServiceAccount can GET /version and GET nodes by name.
// Read the rotating token again on every refresh; never expose credentials.
const API_HOST = process.env.KUBERNETES_SERVICE_HOST;
const API_PORT = Number(process.env.KUBERNETES_SERVICE_PORT_HTTPS || process.env.KUBERNETES_SERVICE_PORT || 443);
const SA_DIR = '/var/run/secrets/kubernetes.io/serviceaccount';
const initialStatus = API_HOST ? 'Tikrinama...' : 'Ne Kubernetes';
let clusterInfo = { apiServerVersion: initialStatus, kubeletVersion: initialStatus };
let refreshing = false;

function kubeGet(apiPath, token, ca) {
  return new Promise((resolve, reject) => {
    const req = https.get({
      hostname: API_HOST,
      port: API_PORT,
      path: apiPath,
      ca,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(4000)
    }, res => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {
        body += chunk;
        if (body.length > 1024 * 1024) req.destroy(new Error('Response too large'));
      });
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (error) { reject(error); }
      });
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

async function refreshClusterInfo() {
  if (!API_HOST || refreshing) return;
  refreshing = true;
  try {
    const [token, ca] = await Promise.all([
      fs.readFile(path.join(SA_DIR, 'token'), 'utf8'),
      fs.readFile(path.join(SA_DIR, 'ca.crt'))
    ]);
    // Fixed API paths: no public API proxy and no browser-controlled API calls.
    const results = await Promise.allSettled([
      kubeGet('/version', token.trim(), ca),
      kubeGet(`/api/v1/nodes/${encodeURIComponent(NODE_NAME)}`, token.trim(), ca)
    ]);
    const unavailable = result => result.status === 'rejected' && /^HTTP [0-9]{3}$/.test(result.reason?.message)
      ? `Nepasiekiama (${result.reason.message})` : 'Nepasiekiama';
    clusterInfo = {
      apiServerVersion: results[0].status === 'fulfilled' ? (results[0].value.gitVersion || 'Nežinoma') : unavailable(results[0]),
      kubeletVersion: results[1].status === 'fulfilled' ? (results[1].value.status?.nodeInfo?.kubeletVersion || 'Nežinoma') : unavailable(results[1])
    };
  } catch {
    clusterInfo = { apiServerVersion: 'Nepasiekiama', kubeletVersion: 'Nepasiekiama' };
  } finally {
    refreshing = false;
  }
}

// A slow or unavailable API server must not break probes or application traffic.
// Versions refresh independently of HTTP requests to this demo application.
if (API_HOST) {
  void refreshClusterInfo();
  setInterval(refreshClusterInfo, 15000).unref();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

function info() {
  // Preserve the original /api/info keys used by Check-Lab12.ps1.
  return {
    owner: OWNER, title: TITLE, version: VERSION, color: COLOR,
    imageTag: IMAGE_TAG, imageMessage: IMAGE_MESSAGE,
    namespace: NAMESPACE, podName: POD_NAME, podIp: POD_IP, podTemplateHash: POD_HASH,
    nodeName: NODE_NAME, nodeIp: NODE_IP,
    apiServerVersion: clusterInfo.apiServerVersion, kubeletVersion: clusterInfo.kubeletVersion,
    requests: requestCount, serverTime: new Date().toISOString()
  };
}

function page() {
  const data = info();
  const text = key => escapeHtml(data[key]);
  const field = (label, key) => `<dt>${label}</dt><dd id="${key}">${text(key)}</dd>`;
  return `<!doctype html>
<html lang="lt">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${text('title')} | LAB12</title>
  <style>
    :root { --accent: ${COLOR}; --ink: #172338; --muted: #546174; --line: #e2e8f0; }
    * { box-sizing: border-box; }
    body { margin: 0; background: #f5f7fa; color: var(--ink); font: 14px/1.45 system-ui, sans-serif; }
    main { max-width: 1040px; margin: 24px auto; padding: 18px 24px 12px; border: 1px solid var(--line); border-top: 5px solid var(--accent); background: white; border-radius: 6px; }
    header { display: flex; align-items: baseline; justify-content: space-between; gap: 8px 20px; flex-wrap: wrap; }
    h1 { font-size: clamp(22px, 3vw, 29px); line-height: 1.2; margin: 0; overflow-wrap: anywhere; }
    p { margin: 0; }
    .owner { color: var(--muted); overflow-wrap: anywhere; }
    .owner strong { color: var(--ink); }
    .message { color: var(--muted); margin: 8px 0 16px; overflow-wrap: anywhere; }
    .columns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px; }
    .column { min-width: 0; }
    h2 { font-size: 13px; font-weight: 700; color: var(--ink); margin: 12px 0 4px; }
    .column h2:first-child { margin-top: 0; }
    dl { display: grid; grid-template-columns: minmax(110px, .7fr) minmax(0, 1.3fr); margin: 0; border-top: 1px solid var(--line); }
    dt, dd { margin: 0; padding: 6px 0; border-bottom: 1px solid var(--line); min-width: 0; }
    dt { color: var(--muted); font-size: 13px; padding-right: 10px; }
    dd { font: 600 13px/1.45 ui-monospace, Consolas, monospace; overflow-wrap: anywhere; }
    .version { color: var(--accent); }
    .hint { margin: 12px 0 0; color: var(--muted); font-size: 12px; }
    .footer { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px 16px; }
    .metrics { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 16px; color: var(--muted); font-size: 12px; }
    .metrics strong { color: var(--ink); font: 600 13px/1.45 ui-monospace, Consolas, monospace; overflow-wrap: anywhere; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    button { font: 600 13px system-ui, sans-serif; padding: 8px 12px; border: 0; border-radius: 4px; background: var(--accent); color: white; cursor: pointer; }
    button.secondary { background: #26384d; }
    button:disabled { opacity: .6; cursor: wait; }
    #status { font-size: 12px; color: var(--muted); margin-top: 8px; overflow-wrap: anywhere; }
    #status:empty { display: none; }
    @media (max-width: 1088px) { main { margin: 16px; } }
    @media (max-width: 720px) { main { margin: 10px; padding: 14px; } .columns { grid-template-columns: 1fr; gap: 14px; } }
  </style>
</head>
<body>
<main>
  <header>
    <h1 id="title">${text('title')}</h1>
    <p class="owner">Savininkas: <strong id="owner">${text('owner')}</strong></p>
  </header>
  <p id="imageMessage" class="message">${text('imageMessage')}</p>
  <div class="columns">
    <section class="column" aria-label="Aplikacija ir Kubernetes versijos">
      <h2>Aplikacija</h2>
      <dl>
        <dt>Docker image (build tag)</dt><dd id="imageTag" class="version">${text('imageTag')}</dd>
        <dt>Konfigūracijos žyma</dt><dd id="version" class="version">${text('version')}</dd>
        ${field('Namespace', 'namespace')}
      </dl>
      <h2>Kubernetes versijos</h2>
      <dl>
        ${field('Control Plane (API Server)', 'apiServerVersion')}
        ${field('Node (kubelet)', 'kubeletVersion')}
      </dl>
    </section>
    <section class="column" aria-label="Pod ir Node informacija">
      <h2>Pod</h2>
      <dl>
        ${field('Pod vardas', 'podName')}
        ${field('Pod IP', 'podIp')}
        ${field('Pod šablono hash', 'podTemplateHash')}
      </dl>
      <h2>Node</h2>
      <dl>
        ${field('Node vardas', 'nodeName')}
        ${field('Node IP', 'nodeIp')}
      </dl>
    </section>
  </div>
  <p class="hint">Pod neturi atskiros Kubernetes versijos. Kubernetes versijų duomenys atnaujinami kas 15 s.</p>
  <div class="footer">
    <div class="metrics">
      <span>Užklausos šiame Pod (ir probes): <strong id="requests">${text('requests')}</strong></span>
      <span>UTC: <strong id="serverTime">${text('serverTime')}</strong></span>
    </div>
    <div class="actions">
      <button id="infoBtn" onclick="refreshPod()">Siųsti naują užklausą</button>
      <button id="loadBtn" class="secondary" onclick="cpuTest()">CPU testas (1 s)</button>
    </div>
  </div>
  <p id="status" role="status" aria-live="polite"></p>
</main>
<script>
async function refreshPod() {
  const status = document.getElementById('status');
  try {
    const r = await fetch('/api/info', {cache: 'no-store'});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    for (const key of ['owner','title','version','imageTag','imageMessage','namespace','podName','podIp','podTemplateHash','nodeName','nodeIp','apiServerVersion','kubeletVersion','requests','serverTime']) {
      document.getElementById(key).textContent = d[key];
    }
    if (/^#[0-9a-fA-F]{6}$/.test(d.color)) document.documentElement.style.setProperty('--accent', d.color);
    document.title = d.title + ' | LAB12';
    status.textContent = 'Užklausą aptarnavo: ' + d.podName;
  } catch (error) { status.textContent = 'Klaida: ' + error.message; }
}
async function cpuTest() {
  const button = document.getElementById('loadBtn');
  const status = document.getElementById('status');
  button.disabled = true;
  status.textContent = 'Generuojama CPU apkrova...';
  try {
    const r = await fetch('/api/load?ms=1000', {cache: 'no-store'});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    status.textContent = 'CPU testą atliko: ' + d.podName + ' (' + d.ms + ' ms)';
  } catch (error) { status.textContent = 'Klaida: ' + error.message; }
  finally { button.disabled = false; }
}
</script>
</body>
</html>`;
}

const server = http.createServer((req, res) => {
  requestCount += 1;
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Connection', 'close');
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET') { res.writeHead(405).end('Method not allowed'); return; }
  if (url.pathname === '/healthz') { res.writeHead(200, {'Content-Type':'text/plain'}).end('ok'); return; }
  if (url.pathname === '/api/info') {
    res.writeHead(200, {'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(info()));
    return;
  }
  if (url.pathname === '/api/load') {
    // LAB ONLY: CPU workload is bounded to 300..1500 milliseconds per request.
    const raw = Number(url.searchParams.get('ms') || '1000');
    const ms = Number.isFinite(raw) ? Math.min(1500, Math.max(300, raw)) : 1000;
    const until = Date.now() + ms;
    let calculation = 0;
    while (Date.now() < until) calculation += Math.sqrt(Math.random());
    res.writeHead(200, {'Content-Type':'application/json; charset=utf-8'})
      .end(JSON.stringify({podName:POD_NAME,ms,calculation:Math.round(calculation)}));
    return;
  }
  if (url.pathname === '/') {
    res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}).end(page());
    return;
  }
  res.writeHead(404, {'Content-Type':'text/plain'}).end('Not found');
});
server.listen(PORT, '0.0.0.0', () => console.log(`LAB12 listening on port ${PORT}; Pod=${POD_NAME}; image=${IMAGE_TAG}; config=${VERSION}`));
