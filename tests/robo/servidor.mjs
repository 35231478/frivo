// ROBÔ DE VARREDURA — o servidor que o robô sobe e derruba (tests/robo/README.md).
// Sempre o próprio: `next start` (o build de produção) ou `next dev` (--dev), com o bloqueio de rede carregado antes de
// tudo (bloquear-rede.cjs), as variáveis de serviços de fora vazias e sem proxy. Assim nenhum clique do robô sai deste
// computador, mesmo que o código tente.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { VARIAVEIS_EXTERNAS, exigirBancoDeTeste, exigirEnderecoDeTeste } from "./seguranca.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../..");
const PROXIES = ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy", "NODE_USE_ENV_PROXY", "GLOBAL_AGENT_HTTP_PROXY"];
// Segredo só deste servidor local (assina a sessão do navegador do robô): não é senha de ninguém
const SEGREDO_LOCAL = "robo-varredura-segredo-local-nao-e-de-producao";

/** O ambiente do servidor do robô, a partir do ambiente atual (função pura: testada em tests/unit/robo-varredura.test.ts). */
export function ambienteDoServidor(env, { base, databaseUrl, logRede }) {
  const novo = { ...env };
  for (const k of PROXIES) delete novo[k];
  for (const k of VARIAVEIS_EXTERNAS) novo[k] = "";
  const preload = `--require ${path.join(AQUI, "bloquear-rede.cjs")}`;
  Object.assign(novo, {
    DATABASE_URL: databaseUrl,
    AUTH_SECRET: env.AUTH_SECRET || SEGREDO_LOCAL,
    NEXTAUTH_SECRET: env.NEXTAUTH_SECRET || env.AUTH_SECRET || SEGREDO_LOCAL,
    AUTH_TRUST_HOST: "true",
    NEXTAUTH_URL: base,
    APP_URL: base,
    NEXT_PUBLIC_SITE_URL: base,
    NEXT_TELEMETRY_DISABLED: "1",
    ROBO_REDE_LOG: logRede,
    NODE_OPTIONS: `${(env.NODE_OPTIONS ?? "").replace(/--require\s+\S*bloquear-rede\.cjs/g, "").trim()} ${preload}`.trim(),
  });
  return novo;
}

async function esperarNoAr(base, ms) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    try {
      const r = await fetch(base + "/login", { signal: AbortSignal.timeout(15_000), redirect: "manual" });
      if (r.status < 500) return;
    } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`O servidor do robô não respondeu em ${Math.round(ms / 1000)} s (${base}).`);
}

/** Sobe o servidor; devolve { base, parar, logServidor, logRede }. */
export async function subirServidor({ porta = 3399, dev = false, pastaSaida }) {
  const base = `http://localhost:${porta}`;
  exigirEnderecoDeTeste(base);
  const databaseUrl = process.env.DATABASE_URL;
  exigirBancoDeTeste(databaseUrl);
  if (!dev && !fs.existsSync(path.join(RAIZ, ".next/BUILD_ID"))) {
    throw new Error("Falta o build de produção (.next/BUILD_ID). Rode `npm run build` antes, ou use --dev.");
  }
  fs.mkdirSync(pastaSaida, { recursive: true });
  const logServidor = path.join(pastaSaida, "servidor.log");
  const logRede = path.join(pastaSaida, "rede-bloqueada.jsonl");
  fs.writeFileSync(logRede, "");
  const saida = fs.openSync(logServidor, "w");
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next", { paths: [RAIZ] });
  const filho = spawn(process.execPath, [next, dev ? "dev" : "start", "-p", String(porta)], {
    cwd: RAIZ,
    env: ambienteDoServidor(process.env, { base, databaseUrl, logRede }),
    stdio: ["ignore", saida, saida],
    detached: true,
  });
  let saiu = null;
  filho.on("exit", (c) => { saiu = c; });
  const parar = () => { try { process.kill(-filho.pid, "SIGTERM"); } catch { /* já parou */ } };
  try {
    await Promise.race([
      esperarNoAr(base, dev ? 300_000 : 120_000),
      new Promise((_, rej) => { const t = setInterval(() => { if (saiu !== null) { clearInterval(t); rej(new Error(`O servidor do robô saiu (código ${saiu}). Veja ${logServidor}.`)); } }, 500); t.unref(); }),
    ]);
  } catch (e) {
    parar();
    throw e;
  }
  return { base, parar, logServidor, logRede };
}

// `npm run robo:servidor`: sobe só o servidor do robô (com o bloqueio de rede) e fica no ar, para rodar a varredura
// com --sem-servidor (ROBO_BASE_URL=http://localhost:3399) ou abrir as telas à mão.
if (import.meta.url === `file://${process.argv[1]}`) {
  const porta = Number(process.env.ROBO_PORTA ?? 3399);
  const s = await subirServidor({ porta, dev: process.argv.includes("--dev"), pastaSaida: path.join(RAIZ, "tests/robo/saida") });
  console.log(`[robô] servidor no ar em ${s.base} (log: ${s.logServidor}; rede bloqueada: ${s.logRede}). Ctrl+C para parar.`);
  const sair = () => { s.parar(); process.exit(0); };
  process.on("SIGINT", sair);
  process.on("SIGTERM", sair);
  setInterval(() => {}, 1 << 30);
}
