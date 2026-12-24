// ROBÔ — VERSÃO NOVA COM OS EM ANDAMENTO: duas versões do app, trocadas com o técnico no meio do serviço.
//   DATABASE_URL=… node tests/robo/dia/servidor-versoes.mjs AAAA-MM-DD <hora> <pasta da versão antiga> [pasta da nova]
// A pasta tem o que muda entre versões: .next, sw.js e workbox-*.js. SIGUSR2 publica a nova (sem pasta: a desta árvore).
// Na frente do `next start` fica uma porta que serve os arquivos da versão no ar (como na publicação de verdade: os da
// antiga passam a dar 404) e aceita o nome codificado (%5Bid%5D), sem o qual o service worker não instala aqui.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { ambienteDoServidor } from "../servidor.mjs";
import { exigirBancoDeTeste } from "../seguranca.mjs";
import { acertar, ambienteFaketime, hora } from "./relogio.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const [dia, h, antiga, nova = RAIZ] = process.argv.slice(2);
exigirBancoDeTeste(process.env.DATABASE_URL);
acertar(hora(dia, Math.floor(Number(h)), Math.round((Number(h) % 1) * 60)));
const next = createRequire(import.meta.url).resolve("next/dist/bin/next", { paths: [RAIZ] });
const TIPOS = { ".js": "application/javascript", ".css": "text/css", ".woff2": "font/woff2" };
let noAr, filho, vez = 0;
const rodar = async (pasta) => { // cada versão numa porta: a antiga só sai depois de a nova responder
  const porta = 3390 + vez++, velho = filho;
  const env = { ...ambienteDoServidor(process.env, { base: "http://localhost:3399", databaseUrl: process.env.DATABASE_URL, logRede: "/dev/null" }), ...ambienteFaketime() };
  filho = spawn(process.execPath, [next, "start", "-p", String(porta)], { cwd: pasta, env, stdio: "ignore", detached: true });
  for (;;) { try { await fetch(`http://localhost:${porta}/login`, { redirect: "manual" }); break; } catch { await new Promise((r) => setTimeout(r, 300)); } }
  noAr = { porta, pasta }; if (velho) process.kill(-velho.pid, "SIGKILL");
};
http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split("?")[0]);
  const arq = u.startsWith("/_next/static/") ? path.join(noAr.pasta, ".next/static", u.slice(14)) : /^\/(sw|workbox-[^/]+)\.js$/.test(u) ? path.join(noAr.pasta, "public", u) : null;
  if (arq) {
    if (!fs.existsSync(arq)) { r.sendDate = false; r.writeHead(404); return r.end(); }
    r.sendDate = false; // a hora do dia simulado é só do servidor
    r.writeHead(200, { "content-type": TIPOS[path.extname(arq)] ?? "application/octet-stream", "cache-control": u.startsWith("/_next") ? "public, max-age=31536000, immutable" : "no-cache" });
    return fs.createReadStream(arq).pipe(r);
  }
  q.pipe(http.request({ port: noAr.porta, path: q.url, method: q.method, headers: q.headers }, (x) => { r.writeHead(x.statusCode, x.headers); x.pipe(r); }).on("error", () => { r.sendDate = false; r.writeHead(502); r.end(); }));
}).listen(3399);
await rodar(antiga); console.log("[robô] versão antiga no ar");
process.on("SIGUSR2", () => void rodar(nova).then(() => console.log("[robô] versão nova no ar")));
process.on("SIGTERM", () => { process.kill(-filho.pid, "SIGKILL"); process.exit(0); });
