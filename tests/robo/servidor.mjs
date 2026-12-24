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

/**
 * O ambiente do servidor do robô, a partir do ambiente atual (função pura: testada em tests/unit/robo-varredura.test.ts).
 * @param {Record<string, string | undefined>} env
 * @param {{ base: string, databaseUrl: string | undefined, logRede: string, relogio?: string, cronSecret?: string, resendLocal?: string, iaDeMentira?: boolean }} op
 * @returns {Record<string, any>}
 */
export function ambienteDoServidor(env, { base, databaseUrl, logRede, relogio, cronSecret, resendLocal, iaDeMentira }) {
  const novo = { ...env };
  for (const k of PROXIES) delete novo[k];
  for (const k of VARIAVEIS_EXTERNAS) novo[k] = "";
  // relógio simulado (só a suíte de rotinas): o Date do servidor começa no instante pedido
  const preload = [`--require ${path.join(AQUI, "bloquear-rede.cjs")}`, ...(relogio ? [`--require ${path.join(AQUI, "relogio.cjs")}`] : [])].join(" ");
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
    NODE_OPTIONS: `${(env.NODE_OPTIONS ?? "").replace(/--require\s+\S*(bloquear-rede|relogio)\.cjs/g, "").trim()} ${preload}`.trim(),
  });
  // só para as telas da IA aparecerem (a regressão contra o Field): a chave é falsa, e a rede já é bloqueada
  if (iaDeMentira) novo.ANTHROPIC_API_KEY = "chave-de-mentira";
  if (relogio) novo.ROBO_RELOGIO = relogio;
  else delete novo.ROBO_RELOGIO;
  // as rotas de cron só abrem com o segredo: a suíte de rotinas passa um segredo local, que não é o de produção
  if (cronSecret) novo.CRON_SECRET = cronSecret;
  // o simulador de e-mail da suíte de e-mails: o SDK do Resend fala com ele (só localhost; senão, recusa)
  if (resendLocal) {
    exigirEnderecoDeTeste(resendLocal);
    novo.RESEND_BASE_URL = resendLocal;
  } else delete novo.RESEND_BASE_URL;
  return novo;
}

/** Alguém responde nesse endereço? */
async function respondeu(base) {
  try { await fetch(base + "/login", { signal: AbortSignal.timeout(3000), redirect: "manual" }); return true; } catch { return false; }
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

/**
 * Sobe o servidor; devolve { base, parar, logServidor, logRede }.
 * @param {{ porta?: number, dev?: boolean, pastaSaida: string, relogio?: string, cronSecret?: string, resendLocal?: string, iaDeMentira?: boolean }} op
 */
export async function subirServidor({ porta = 3399, dev = false, pastaSaida, relogio, cronSecret, resendLocal, iaDeMentira }) {
  const base = `http://localhost:${porta}`;
  exigirEnderecoDeTeste(base);
  const databaseUrl = process.env.DATABASE_URL;
  exigirBancoDeTeste(databaseUrl);
  if (!dev && !fs.existsSync(path.join(RAIZ, ".next/BUILD_ID"))) {
    throw new Error("Falta o build de produção (.next/BUILD_ID). Rode `npm run build` antes, ou use --dev.");
  }
  // a porta tem de estar livre: um servidor velho (outro relógio, outro segredo) responderia no lugar deste
  if (await respondeu(base)) throw new Error(`A porta ${porta} já tem um servidor no ar (${base}): pare ele antes.`);
  fs.mkdirSync(pastaSaida, { recursive: true });
  const logServidor = path.join(pastaSaida, "servidor.log");
  const logRede = path.join(pastaSaida, "rede-bloqueada.jsonl");
  fs.writeFileSync(logRede, "");
  const saida = fs.openSync(logServidor, "w");
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next", { paths: [RAIZ] });
  const filho = spawn(process.execPath, [next, dev ? "dev" : "start", "-p", String(porta)], {
    cwd: RAIZ,
    env: ambienteDoServidor(process.env, { base, databaseUrl, logRede, relogio, cronSecret, resendLocal, iaDeMentira }),
    stdio: ["ignore", saida, saida],
    detached: true,
  });
  let saiu = null;
  filho.on("exit", (c) => { saiu = c; });
  // SIGTERM no grupo; o `next-server` às vezes fica de pé: espera a porta soltar e, se não soltar, SIGKILL
  const parar = async () => {
    try { process.kill(-filho.pid, "SIGTERM"); } catch { /* já parou */ }
    for (let i = 0; i < 20; i++) {
      if (!(await respondeu(base))) return;
      await new Promise((r) => setTimeout(r, 500));
    }
    try { process.kill(-filho.pid, "SIGKILL"); } catch { /* já parou */ }
  };
  try {
    await Promise.race([
      esperarNoAr(base, dev ? 300_000 : 120_000),
      new Promise((_, rej) => { const t = setInterval(() => { if (saiu !== null) { clearInterval(t); rej(new Error(`O servidor do robô saiu (código ${saiu}). Veja ${logServidor}.`)); } }, 500); t.unref(); }),
    ]);
  } catch (e) {
    await parar();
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
