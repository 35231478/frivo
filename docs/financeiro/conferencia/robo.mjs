// Refaz a conferência do financeiro contra o Conta Azul, na tela e clicando. Como preparar e ler: LEIA-ME.md.
//
//   node docs/financeiro/conferencia/robo.mjs                    tudo
//   node docs/financeiro/conferencia/robo.mjs receber contratos  só essas telas (nome do arquivo ou da tela)
//   node docs/financeiro/conferencia/robo.mjs --linhas 1,2,313   só essas linhas da tabela de diferenças
//   --gravar           aceita o retrato de agora como o certo (depois de olhar contra o print)
//   --resultado <csv>  grava a tabela com a data e o resultado de cada linha
//
// E2E_BASE_URL (padrão http://localhost:3300), E2E_PARALELO (padrão 4), E2E_PRINTS (pasta: um print por tela).
// Sai com 1 se uma linha que estava igual deixou de estar, ou se um retrato mudou.
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Difere, Tela, abrirNavegador } from "./tela.mjs";
import { comparar, tirarRetrato, semMes } from "./retrato.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const tira = (nome, comValor) => { const i = args.indexOf(nome); if (i < 0) return undefined; return args.splice(i, comValor ? 2 : 1)[comValor ? 1 : 0]; };
const soLinhas = tira("--linhas", true)?.split(",").map(Number);
const gravar = !!tira("--gravar");
const saida = tira("--resultado", true);
const PARALELO = Number(process.env.E2E_PARALELO ?? 4);
const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

const telas = [];
for (const f of readdirSync(join(AQUI, "telas")).filter((f) => f.endsWith(".mjs")).sort()) {
  for (const t of (await import(`./telas/${f}`)).default) telas.push({ ...t, arquivo: f.replace(".mjs", "") });
}
const repetidas = telas.flatMap((t) => Object.keys(t.linhas ?? {})).filter((n, i, l) => l.indexOf(n) !== i);
if (repetidas.length) throw new Error(`Linha conferida em duas telas: ${repetidas.join(", ")}`);
const escolhidas = telas.filter((t) => (!args.length || args.some((a) => t.arquivo === a || t.id === a)) && (!soLinhas || soLinhas.some((n) => t.linhas?.[n])));

const linhas = [], retratos = [];
const t0 = Date.now();
const nav = await abrirNavegador();

async function conferirLinha(tela, n, c, quentes) {
  const de = c.largura ?? 1440;
  if (c.decisao && !c.faz) return { r: "decisão", nota: c.decisao };
  if (c.fora) return { r: "fora do robô", nota: c.fora };
  for (let tentativa = 1; ; tentativa++) {
    const t = await Tela.abrir(nav, de, undefined, tentativa === 1 ? quentes[de] : undefined);
    if (tentativa === 1) quentes[de] ??= t;
    try {
      if (c.rota !== null) await t.ir(c.rota ?? tela.rota);
      await c.faz(t);
      return { r: c.decisao ? "decisão" : "igual", nota: c.decisao ?? "" };
    } catch (e) {
      // sem servidor não há conferência: para aqui em vez de marcar tudo como diferente
      if (/ERR_CONNECTION_REFUSED/.test(e.message)) { console.error("O servidor parou de responder. Suba de novo e refaça a rodada."); process.exit(2); }
      await t.foto(`linha-${n}`).catch(() => {});
      const nota = e instanceof Difere ? e.message : `não achou na tela: ${String(e.message).split("\n")[0].slice(0, 160)}`;
      // a tela ainda carregando engana uma vez, não duas
      if (tentativa === 2) return { r: c.aberta ? "aberta" : "diferente", nota: c.aberta ? `${c.aberta} (${nota})` : nota };
    } finally { await (t.ctx === quentes[de]?.ctx ? t.fecharPagina() : t.fechar()); }
  }
}

async function conferirTela(tela) {
  const ini = Date.now(), quentes = {};
  for (const [n, c] of Object.entries(tela.linhas ?? {})) {
    if (soLinhas && !soLinhas.includes(Number(n))) continue;
    const x = await conferirLinha(tela, n, c, quentes);
    linhas.push({ n: Number(n), tela: tela.nome, confere: c.confere, ...x });
    if (x.r === "diferente") console.log(`✗ ${n} ${tela.nome}: ${x.nota}`);
    if (x.r === "igual" && c.aberta) console.log(`✓ ${n} ${tela.nome}: estava aberta e já confere; tire o campo aberta`);
  }
  for (const q of Object.values(quentes)) await q.fechar();
  if (tela.retrato && !soLinhas) for (const largura of tela.retrato.larguras ?? [1440, 390]) {
    const arq = join(AQUI, "retratos", `${tela.id}-${largura}.json`);
    const t = await Tela.abrir(nav, largura);
    try {
      const agora = await tirarRetrato(t, { rota: tela.rota, ...tela.retrato, ...(largura < 500 && tela.retrato.celular) });
      if (t.erros.length) agora.erros = [...new Set(t.erros)];
      if (gravar) { mkdirSync(dirname(arq), { recursive: true }); writeFileSync(arq, JSON.stringify(agora, null, 1) + "\n"); }
      const dif = existsSync(arq) ? comparar(semMes(JSON.parse(readFileSync(arq, "utf8"))), agora) : ["sem retrato guardado: rode com --gravar depois de olhar a tela"];
      retratos.push({ id: tela.id, largura, dif });
      for (const d of dif) console.log(`~ ${tela.id} ${largura}: ${d}`);
    } catch (e) { retratos.push({ id: tela.id, largura, dif: [String(e.message).split("\n")[0]] }); console.log(`~ ${tela.id} ${largura}: ${String(e.message).split("\n")[0]}`); }
    finally { await t.fechar(); }
  }
  if (process.env.E2E_PRINTS) for (const l of [1440, 390]) { const t = await Tela.abrir(nav, l); await t.ir(tela.rota).then(() => t.foto(tela.id)).catch(() => {}); await t.fechar(); }
  console.log(`  ${tela.id}: ${Math.round((Date.now() - ini) / 1000)} s`);
}

const fila = [...escolhidas].sort((a, b) => Object.keys(b.linhas ?? {}).length - Object.keys(a.linhas ?? {}).length);
await Promise.all(Array.from({ length: Math.min(PARALELO, fila.length) }, async () => { while (fila.length) await conferirTela(fila.shift()); }));
await nav.close();

linhas.sort((a, b) => a.n - b.n);
const conta = (r) => linhas.filter((l) => l.r === r).length;
const mudaram = retratos.filter((r) => r.dif.length).length;
console.log(`\n${linhas.length} linhas em ${Math.round((Date.now() - t0) / 1000)} s: ${["igual", "diferente", "aberta", "decisão", "fora do robô"].map((r) => `${conta(r)} ${r}`).join(", ")}. Retratos: ${retratos.length}, ${mudaram} com mudança.`);
if (saida) {
  const c = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  writeFileSync(saida, "\uFEFF" + [["Número", "Tela", "Conferida em", "Resultado", "O que confere", "Nota"], ...linhas.map((l) => [l.n, l.tela, l.r === "fora do robô" ? "" : hoje, l.r, l.confere, l.nota])].map((l) => l.map(c).join(";")).join("\n") + "\n");
}
process.exitCode = conta("diferente") || mudaram ? 1 : 0;
