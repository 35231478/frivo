// O comando único de quem monta o pacote: confere as telas do operacional contra a referência do Field e o que o despacho
// grava, na compilação que está na pasta (`npm run build` antes). Monta a base fictícia, sobe o servidor sem rede externa,
// roda o robô em 1440 e 390, mostra só o que ficou diferente e limpa o que criou. Sai com 1 quando algo voltou atrás.
//
//   npm run regressao
//   npm run regressao -- despacho-remarcar,os-geral     (só estas cenas)
//
// REGRESSAO_POSTGRES: o servidor PostgreSQL deste computador, sem nome de banco (padrão postgresql://frivo:frivo@localhost:5432).
// REGRESSAO_PORTA (padrão 3498). O modo de usar está em regressao-field.md.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exigirBancoDeTeste } from "../../tests/robo/seguranca.mjs";
import { subirServidor } from "../../tests/robo/servidor.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SAIDA = path.join(RAIZ, "tests/robo/saida/regressao");
const POSTGRES = (process.env.REGRESSAO_POSTGRES ?? "postgresql://frivo:frivo@localhost:5432").replace(/\/$/, "");
const PORTA = Number(process.env.REGRESSAO_PORTA ?? 3498);
const SENHA = process.env.E2E_SENHA ?? "demo-prints-polar"; // a senha pública da demonstração (scripts/vendas/demo-dados.ts)
/** Na ordem: cada semente completa a anterior */
const SEMENTES = ["scripts/vendas/seed-demo.ts", "tests/robo/seed-robo.ts", "tests/robo/seed-registros.ts", "tests/robo/seed-tecnico.ts", "tests/robo/seed-dia.ts"];

const inicio = Date.now(); let ultimo = inicio;
const passo = (texto) => { const agora = Date.now(); console.log(`${texto} (${Math.round((agora - ultimo) / 1000)} s)`); ultimo = agora; };
const servidor = (q) => execFileSync("psql", [`${POSTGRES}/postgres`, "-w", "-At", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" }).trim();

/** A compilação tem de ser deste ramo: a de antes da última troca ou junção de ramo confere a versão errada */
function conferirCompilacao() {
  const feita = path.join(RAIZ, ".next/BUILD_ID");
  if (!existsSync(feita)) throw new Error("Falta a compilação. Rode npm run build antes.");
  const mudou = Number(/\{(\d+)\}/.exec(execFileSync("git", ["log", "-g", "-1", "--format=%gd", "--date=unix", "HEAD"], { cwd: RAIZ, encoding: "utf8" }))?.[1] ?? 0);
  if (statSync(feita).mtimeMs / 1000 < mudou) throw new Error("A compilação é de antes da última mudança do ramo. Rode npm run build de novo.");
}

/** A base-modelo do dia: as datas das sementes contam a partir de hoje, e as colunas são as do prisma/schema.prisma deste ramo */
function modeloDoDia() {
  const dia = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10).replaceAll("-", "");
  const versao = createHash("sha256");
  for (const f of ["prisma/schema.prisma", ...SEMENTES]) versao.update(readFileSync(path.join(RAIZ, f)));
  const nome = `frivo_regressao_modelo_qa_${dia}_${versao.digest("hex").slice(0, 8)}`;
  const url = `${POSTGRES}/${nome}`;
  exigirBancoDeTeste(url);
  if (servidor(`select 1 from pg_database where datname = '${nome}'`)) return nome;
  // Os modelos de outro dia são deste comando e não servem mais
  for (const velho of servidor("select datname from pg_database where datname ~ '^frivo_regressao_modelo_qa_[0-9]{8}_[0-9a-f]{8}$'").split("\n").filter((n) => n && !n.includes(`_${dia}_`))) servidor(`drop database if exists ${velho}`);
  servidor(`create database ${nome}`);
  const env = { ...process.env, DATABASE_URL: url, DIRECT_URL: url };
  const roda = (args) => {
    const r = spawnSync("npx", args, { cwd: RAIZ, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    if (r.status === 0) return;
    writeFileSync(path.join(SAIDA, "base.log"), `${r.stdout}\n${r.stderr}`);
    servidor(`drop database if exists ${nome}`);
    throw new Error(`A base não ficou pronta em ${args.at(-1)}. Detalhe em ${path.join(SAIDA, "base.log")}.`);
  };
  roda(["prisma", "db", "push", "--skip-generate"]);
  for (const s of SEMENTES) roda(["vite-node", "--config", "vitest.config.ts", s]);
  return nome;
}

const roda = (arquivo, args, env) => new Promise((ok) => {
  const filho = spawn(process.execPath, [path.join(RAIZ, "docs/os-field", arquivo), ...args], { cwd: RAIZ, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "inherit"] });
  let texto = ""; filho.stdout.on("data", (d) => { texto += d; });
  filho.on("exit", (codigo) => ok({ codigo, texto }));
});

/** Uma linha por conferência diferente, com as larguras juntas */
function resumo(res) {
  const juntas = new Map();
  for (const r of res.filter((x) => !x.ok)) {
    const chave = `${r.cena}|${r.oque}`; const x = juntas.get(chave) ?? { ...r, larguras: [] };
    x.larguras.push(r.w); juntas.set(chave, x);
  }
  for (const x of juntas.values()) console.log(`\n${x.tela} [${x.linhas.join(" ") || "-"}] ${x.larguras.join(" e ")}\n  ${x.oque}\n  ${x.motivo}\n  print: ${path.join(SAIDA, "prints", `${x.cena}-${x.larguras[0]}.png`)}`);
  console.log(`\n${res.length} conferências, ${res.length - res.filter((x) => x.ok).length} diferentes. Tempo total: ${Math.round((Date.now() - inicio) / 1000)} s.`);
}

async function main() {
  conferirCompilacao();
  rmSync(SAIDA, { recursive: true, force: true }); mkdirSync(SAIDA, { recursive: true });
  const modelo = modeloDoDia(); passo("Base-modelo pronta");
  const nome = `frivo_regressao_qa_${process.pid}`; const banco = `${POSTGRES}/${nome}`;
  exigirBancoDeTeste(banco);
  let no;
  try {
    servidor(`create database ${nome} template ${modelo}`);
    const base = await roda("regressao-base.mjs", [], { E2E_BANCO: banco });
    if (base.codigo) throw new Error("Os registros da conferência não entraram na base.");
    // Sem chave de cobrança, o plano com limite não aparece. Ela é de mentira e aponta para lugar nenhum: a rede já é bloqueada
    Object.assign(process.env, { DATABASE_URL: banco, DIRECT_URL: banco, ASAAS_API_KEY: "chave-de-mentira", ASAAS_API_URL: "http://127.0.0.1:9" });
    no = await subirServidor({ porta: PORTA, pastaSaida: SAIDA, iaDeMentira: true }); passo("Servidor no ar");
    const conferir = async (vez, cenas) => {
      const json = path.join(SAIDA, `resultado-${vez}.json`);
      const r = await roda("regressao-robo.mjs", [json, ...(cenas ? [cenas] : [])], { E2E_BASE_URL: no.base, E2E_BANCO: banco, E2E_SENHA: SENHA, E2E_PRINTS: path.join(SAIDA, "prints") });
      writeFileSync(path.join(SAIDA, `robo-${vez}.log`), r.texto);
      if (!existsSync(json)) throw new Error(`O robô parou antes do fim. Detalhe em ${path.join(SAIDA, `robo-${vez}.log`)}.`);
      return JSON.parse(readFileSync(json, "utf8"));
    };
    const primeira = await conferir(1, process.argv[2]); passo("Conferência feita");
    // A diferença de verdade aparece de novo; a de máquina lenta, não. Só as cenas diferentes rodam outra vez, com os registros refeitos
    const cenas = [...new Set(primeira.filter((x) => !x.ok).map((x) => x.cena))];
    let res = primeira;
    if (cenas.length) {
      await roda("regressao-base.mjs", [], { E2E_BANCO: banco });
      const segunda = await conferir(2, cenas.join(",")); passo(`Repetidas as cenas com diferença: ${cenas.join(", ")}`);
      const chave = (x) => `${x.cena}|${x.w}|${x.oque}`; const falhou = new Set(segunda.filter((x) => !x.ok).map(chave));
      const instaveis = primeira.filter((x) => !x.ok && !falhou.has(chave(x)));
      if (instaveis.length) console.log(`\nSó na primeira vez (${instaveis.length}): ${[...new Set(instaveis.map((x) => `${x.cena} ${x.w}`))].join(", ")}. Detalhe em ${path.join(SAIDA, "robo-1.log")}.`);
      res = [...primeira.filter((x) => !cenas.includes(x.cena)), ...segunda];
    }
    resumo(res); process.exitCode = res.some((x) => !x.ok) ? 1 : 0;
  } finally {
    await no?.parar();
    servidor(`drop database if exists ${nome} with (force)`);
  }
}

try { await main(); } catch (e) { console.error(e.message); process.exitCode = 2; }
