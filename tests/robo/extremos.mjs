/**
 * Robô de varredura: dados extremos (suíte própria, mesmo relatório, achados ROBO-xx).
 *
 *  - Texto: nome muito longo, com acentos e emoji digitados pelo usuário: salva (ou recusa com mensagem), volta igual
 *    pela API e aparece inteiro na ficha, sem rolagem lateral em 390 e sem "undefined".
 *  - Valores: zero, centavos (0,01 × 3) e muito grande (99.999.999,99) no mesmo orçamento: o total exato na API e na
 *    página pública; valor negativo recusado com mensagem.
 *  - Datas: vencimento em 29/02/2028 (bissexto) salva e volta igual; 29/02/2027 é recusado com mensagem, nunca vira
 *    01/03 calado nem erro 500.
 *  - Registro só com o obrigatório: a ficha abre sem "undefined", "null" nem "Invalid Date".
 *  - Lista com 1.000 linhas (na empresa B, para não pesar na demonstração): importa 1.000 clientes pela importação de
 *    verdade, e confere a paginação (o total, a última página), a busca, o tempo de cada tela (até 3 s) e a exportação.
 * O que o robô cria na empresa de demonstração é excluído no fim.
 *
 * Uso: node tests/robo/extremos.mjs [--sem-servidor] [--modo completo|rapido] [--relatorio dir] [--saida dir]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { carregarPlaywright } from "../e2e/ambiente.mjs";
import { exigirBancoDeTeste, exigirEnderecoDeTeste } from "./seguranca.mjs";
import { subirServidor } from "./servidor.mjs";
import { entrarNaApi, chamar } from "./api.mjs";
import { novoContexto } from "./navegador.mjs";
import { gravarSuite } from "./suites.mjs";
import { brl } from "./fluxos.mjs";
import { cpfValido } from "./formularios.mjs";
import { totalDaFaixa, lerXlsx } from "./pdfs.mjs";
import { SENHA_DEMO } from "./perfis.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../..");
/** Até quanto uma tela pode demorar (o pedido: mais de 3 s é achado). */
export const LIMITE_TELA_MS = 3000;
/** O nome que ninguém digitaria, mas alguém digita: 200 letras com acento, cedilha e emoji. */
export const NOME_EXTREMO = ("Climatização & Refrigeração São João — Ação Ênfase Über ÇÃÕ 🌡️❄️🔧 " .repeat(4)).slice(0, 200).trim();
/** Texto vazado do código na tela. */
/** Um CPF válido que ninguém usou: o cliente excluído continua com o documento (inativo), então cada rodada usa outro. */
const cpfAleatorio = () => cpfValido(100_000_000 + Math.floor(Math.random() * 500_000_000));
const idConta = (j) => j?.id ?? j?.conta?.id ?? j?.contas?.[0]?.id;
const VAZADO = /(^|[\s:(>])(undefined|null|NaN|Invalid Date|\[object Object\])($|[\s.,;)<])/;

/** As linhas do CSV de importação de clientes (só o obrigatório e a cidade). */
export function csvDeClientes(n, prefixo = "Robô Lote") {
  const linhas = ["nome;cnpj_cpf;cidade;estado"];
  for (let i = 0; i < n; i++) linhas.push(`${prefixo} ${String(i).padStart(4, "0")};${cpfValido(700_000_000 + i)};Goiânia;GO`);
  return "\uFEFF" + linhas.join("\n") + "\n";
}

function opcoes(argv) {
  const o = { porta: 3399, saida: path.join(AQUI, "saida"), relatorio: path.join(RAIZ, "docs/varredura/robo"), modo: "completo" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => argv[++i];
    if (a === "--porta") o.porta = Number(v());
    else if (a === "--sem-servidor") o.semServidor = true;
    else if (a === "--modo") o.modo = v();
    else if (a === "--saida") o.saida = path.resolve(v());
    else if (a === "--relatorio") o.relatorio = path.resolve(v());
  }
  return o;
}

async function main() {
  const o = opcoes(process.argv.slice(2));
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const dados = JSON.parse(fs.readFileSync(path.join(o.saida, "empresa-b.json"), "utf8"));
  const pw = await carregarPlaywright();
  if (!pw) throw new Error("Playwright não encontrado.");
  let servidor;
  if (o.semServidor) {
    const base = (process.env.ROBO_BASE_URL ?? "").replace(/\/$/, "");
    exigirEnderecoDeTeste(base);
    servidor = { base, parar: () => {} };
  } else servidor = await subirServidor({ porta: o.porta, pastaSaida: o.saida });
  const base = servidor.base;
  const inicio = Date.now();
  const verificacoes = [];
  const log = (m) => console.log(`[extremos] ${m}`);
  const ok = (grupo, etapa, detalhe) => verificacoes.push({ grupo, etapa, ok: true, detalhe });
  const falha = (grupo, etapa, detalhe, severidade = "Média") => { verificacoes.push({ grupo, etapa, ok: false, detalhe, severidade }); log(`${grupo} › ${etapa}: ${detalhe}`); };
  /** A resposta à entrada extrema: aceita (2xx) ou recusa com mensagem (4xx com "erro"); 5xx nunca. */
  const aceitaOuRecusa = (grupo, etapa, r) => {
    if (r.status >= 500 || r.status === 0) { falha(grupo, etapa, `HTTP ${r.status}: erro em vez de aceitar ou recusar`, "Alta"); return false; }
    if (r.status >= 400) {
      const campo = Object.entries(r.json?.campos ?? {})[0];
      if (campo) ok(grupo, etapa, `recusado com a mensagem no campo ${campo[0]}: "${String(campo[1]).slice(0, 100)}"`);
      else if (typeof r.json?.erro === "string" && r.json.erro.length > 5 && r.json.erro !== "Dados inválidos") ok(grupo, etapa, `recusado com mensagem: "${r.json.erro.slice(0, 100)}"`);
      else falha(grupo, etapa, `recusado sem mensagem clara (HTTP ${r.status})`);
      return false;
    }
    return true;
  };

  const admin = await entrarNaApi(pw.request, base, "marina@polarclima.exemplo");
  const criados = [];
  let browser;
  try {
    browser = await pw.chromium.launch();
    const estadoA = await admin.storageState();
    /** Abre a tela no navegador e devolve { ms, texto, rolagem, status }. */
    async function abrir(estado, url, tela = "1440") {
      const ctx = await novoContexto(browser, { tela, storageState: estado, base, controle: { escrita: "bloqueada", foraBloqueadas: new Set() } });
      const page = await ctx.newPage();
      try {
        const t0 = Date.now();
        const resp = await page.goto(base + url, { waitUntil: "load", timeout: 60_000 });
        await page.locator("main").first().waitFor({ timeout: 15_000 }).catch(() => {});
        const ms = Date.now() - t0;
        await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
        const info = await page.evaluate(() => ({
          texto: (document.querySelector("main") ?? document.body).innerText,
          rolagem: document.documentElement.scrollWidth - window.innerWidth,
          faixa: document.querySelector("[data-faixa]")?.textContent ?? null,
          linhas: document.querySelectorAll("main table tbody tr, main [role=row]").length,
        }));
        return { ms, status: resp?.status() ?? 0, ...info };
      } finally { await ctx.close(); }
    }

    // 1) Texto extremo
    const cli = await chamar(admin, "POST", "/api/clientes", { tipoPessoa: "FISICA", nome: NOME_EXTREMO, cpfCnpj: cpfAleatorio(), unidades: [{ nome: `Unidade ${NOME_EXTREMO.slice(0, 60)}` }] });
    if (aceitaOuRecusa("texto extremo", "cliente com 200 letras, acentos e emoji", cli) && cli.json?.id) {
      criados.push(`/api/clientes/${cli.json.id}`);
      const volta = await chamar(admin, "GET", `/api/clientes/${cli.json.id}`);
      if (volta.json?.nome === NOME_EXTREMO) ok("texto extremo", "o nome volta igual pela API", "acentos e emoji intactos");
      else falha("texto extremo", "o nome volta igual pela API", `voltou "${String(volta.json?.nome).slice(0, 80)}…"`, "Alta");
      for (const tela of ["1440", "390"]) {
        const f = await abrir(estadoA, `/clientes/${cli.json.id}`, tela);
        const problemas = [];
        if (f.status >= 400) problemas.push(`HTTP ${f.status}`);
        if (!f.texto.includes("🌡️❄️") && !f.texto.includes("🌡❄")) problemas.push("o emoji sumiu da ficha");
        if (!f.texto.includes("Climatização & Refrigeração São João")) problemas.push("o nome não aparece com os acentos");
        if (tela === "390" && f.rolagem > 1) problemas.push(`rolagem lateral de ${f.rolagem}px em 390`);
        const v = VAZADO.exec(f.texto); if (v) problemas.push(`"${v[2]}" na tela`);
        if (problemas.length) falha("texto extremo", `ficha em ${tela}`, problemas.join("; "));
        else ok("texto extremo", `ficha em ${tela}`, "nome inteiro, sem rolagem lateral");
      }
      const lista = await abrir(estadoA, `/clientes?busca=${encodeURIComponent("Climatização & Refrigeração São João")}`, "390");
      if (lista.rolagem > 1) falha("texto extremo", "lista em 390", `rolagem lateral de ${lista.rolagem}px com o nome longo`);
      else if (!lista.texto.includes("Climatização & Refrigeração")) falha("texto extremo", "lista em 390", "a busca pelo nome com acento não achou o cliente");
      else ok("texto extremo", "lista em 390", "a busca com acento acha, sem rolagem lateral");
    }
    const curto = await chamar(admin, "POST", "/api/clientes", { tipoPessoa: "FISICA", nome: "x".repeat(5000), cpfCnpj: cpfAleatorio() });
    if (aceitaOuRecusa("texto extremo", "nome com 5.000 letras", curto) && curto.json?.id) {
      criados.push(`/api/clientes/${curto.json.id}`);
      falha("texto extremo", "nome com 5.000 letras", "aceito sem limite (devia recusar com mensagem)", "Baixa");
    }

    // 2) Valores: zero, centavos e muito grande no mesmo orçamento
    const orc = await chamar(admin, "POST", "/api/orcamentos", { clienteId: dados.empresaA.ids.cliente, servicos: [
      { descricao: "Robô extremos: zero", quantidade: 1, valorUnitario: 0 },
      { descricao: "Robô extremos: centavos", quantidade: 3, valorUnitario: 0.01 },
      { descricao: "Robô extremos: grande", quantidade: 1, valorUnitario: 99_999_999.99 },
    ] });
    if (aceitaOuRecusa("valores", "orçamento com zero, centavos e 99.999.999,99", orc) && orc.json?.id) {
      criados.push(`/api/orcamentos/${orc.json.id}`);
      const esperado = 100_000_000.02;
      if (Math.abs(Number(orc.json.totalGeral) - esperado) < 0.001) ok("valores", "o total na API", `R$ ${brl(esperado)} exato`);
      else falha("valores", "o total na API", `R$ ${orc.json.totalGeral} (o certo é ${brl(esperado)})`, "Alta");
      const ficha = await abrir(estadoA, `/orcamentos/${orc.json.id}`);
      if (ficha.texto.includes(brl(esperado))) ok("valores", "o total na ficha", `"${brl(esperado)}" na tela`);
      else falha("valores", "o total na ficha", `"${brl(esperado)}" não aparece na ficha do orçamento`, "Alta");
      const v = VAZADO.exec(ficha.texto); if (v) falha("valores", "ficha sem valor vazado", `"${v[2]}" na tela`);
    }
    const negativo = await chamar(admin, "POST", "/api/orcamentos", { clienteId: dados.empresaA.ids.cliente, servicos: [{ descricao: "Robô extremos: negativo", quantidade: 1, valorUnitario: -10 }] });
    if (aceitaOuRecusa("valores", "valor negativo", negativo) && negativo.json?.id) {
      criados.push(`/api/orcamentos/${negativo.json.id}`);
      falha("valores", "valor negativo", `orçamento com valor negativo aceito (total ${negativo.json.totalGeral})`);
    }

    // 3) Datas: 29/02
    const bissexto = await chamar(admin, "POST", "/api/contas-pagar", { descricao: "Robô extremos: vence em 29/02", valorTotal: 10, dataVencimento: "2028-02-29" });
    if (aceitaOuRecusa("datas", "vencimento em 29/02/2028", bissexto) && idConta(bissexto.json)) {
      criados.push(`/api/contas-pagar/${idConta(bissexto.json)}`);
      const volta = await chamar(admin, "GET", `/api/contas-pagar/${idConta(bissexto.json)}`);
      const venc = String(volta.json?.dataVencimento ?? volta.json?.conta?.dataVencimento ?? "");
      if (venc.startsWith("2028-02-29")) ok("datas", "29/02/2028 volta igual", venc.slice(0, 10));
      else falha("datas", "29/02/2028 volta igual", `voltou "${venc.slice(0, 24)}"`, "Alta");
    }
    const invalida = await chamar(admin, "POST", "/api/contas-pagar", { descricao: "Robô extremos: 29/02 de ano comum", valorTotal: 10, dataVencimento: "2027-02-29" });
    if (aceitaOuRecusa("datas", "29/02/2027 (não existe)", invalida) && idConta(invalida.json)) {
      criados.push(`/api/contas-pagar/${idConta(invalida.json)}`);
      const volta = await chamar(admin, "GET", `/api/contas-pagar/${idConta(invalida.json)}`);
      falha("datas", "29/02/2027 (não existe)", `a API aceita calada e grava "${String(volta.json?.dataVencimento ?? "").slice(0, 10)}" (a tela usa o seletor de data, que não deixa digitar)`, "Baixa");
    }

    // 4) Só o obrigatório
    const minimo = await chamar(admin, "POST", "/api/clientes", { tipoPessoa: "FISICA", nome: "Robô extremos: só o obrigatório", cpfCnpj: cpfAleatorio() });
    if (aceitaOuRecusa("só o obrigatório", "cliente só com nome e CPF", minimo) && minimo.json?.id) {
      criados.push(`/api/clientes/${minimo.json.id}`);
      const f = await abrir(estadoA, `/clientes/${minimo.json.id}`);
      const v = VAZADO.exec(f.texto);
      if (f.status >= 400) falha("só o obrigatório", "a ficha abre", `HTTP ${f.status}`, f.status >= 500 ? "Alta" : "Média");
      else if (v) falha("só o obrigatório", "a ficha abre", `"${v[2]}" na tela: "…${f.texto.slice(Math.max(0, v.index - 30), v.index + 20).replace(/\s+/g, " ")}…"`);
      else ok("só o obrigatório", "a ficha abre", "sem valor vazado");
    }

    // 5) Lista com 1.000 linhas (empresa B)
    if (o.modo !== "rapido") {
      const b = await entrarNaApi(pw.request, base, "admin@empresa-b.robo.exemplo", SENHA_DEMO);
      try {
        const t0 = Date.now();
        const r = await b.post("/api/importacao/clientes", { multipart: { etapa: "confirmar", arquivo: { name: "robo-1000-clientes.csv", mimeType: "text/csv", buffer: Buffer.from(csvDeClientes(1000)) } }, failOnStatusCode: false, timeout: 300_000 });
        const j = await r.json().catch(() => null);
        const ms = Date.now() - t0;
        if (r.status() >= 400) falha("1.000 linhas", "importar 1.000 clientes", `HTTP ${r.status()} ${(j?.erro ?? "").slice(0, 160)}`, r.status() >= 500 ? "Alta" : "Média");
        else ok("1.000 linhas", "importar 1.000 clientes", `${j?.criados ?? 0} criados, ${j?.atualizados ?? 0} atualizados, ${j?.comErro ?? 0} com erro, em ${(ms / 1000).toFixed(1)} s`);
        const estadoB = await b.storageState();
        const lista = await abrir(estadoB, "/clientes");
        const total = totalDaFaixa(lista.faixa);
        if (total == null || total < 1000) falha("1.000 linhas", "a lista mostra o total", `"${lista.faixa ?? "sem paginação"}"`);
        else ok("1.000 linhas", "a lista mostra o total", `${total} clientes`);
        if (lista.ms > LIMITE_TELA_MS) falha("1.000 linhas", "tempo da lista", `${(lista.ms / 1000).toFixed(1)} s para abrir /clientes com ${total} clientes (limite ${LIMITE_TELA_MS / 1000} s)`);
        else ok("1.000 linhas", "tempo da lista", `${(lista.ms / 1000).toFixed(1)} s`);
        if (total) {
          const ultima = Math.ceil(total / 50);
          const fim = await abrir(estadoB, `/clientes?pagina=${ultima}`);
          if (fim.status >= 400 || !fim.linhas) falha("1.000 linhas", "a última página", `/clientes?pagina=${ultima}: HTTP ${fim.status}, ${fim.linhas} linha(s)`);
          else ok("1.000 linhas", "a última página", `página ${ultima}: ${fim.linhas} linha(s) em ${(fim.ms / 1000).toFixed(1)} s`);
        }
        const busca = await abrir(estadoB, `/clientes?busca=${encodeURIComponent("Robô Lote 0777")}`);
        if (!busca.texto.includes("Robô Lote 0777")) falha("1.000 linhas", "a busca", "\"Robô Lote 0777\" não foi achado");
        else if (busca.ms > LIMITE_TELA_MS) falha("1.000 linhas", "a busca", `${(busca.ms / 1000).toFixed(1)} s (limite ${LIMITE_TELA_MS / 1000} s)`);
        else ok("1.000 linhas", "a busca", `achou em ${(busca.ms / 1000).toFixed(1)} s`);
        const exp = await chamar(b, "GET", "/api/importacao/clientes/exportar");
        if (exp.status !== 200) falha("1.000 linhas", "a exportação", `HTTP ${exp.status}`, exp.status >= 500 ? "Alta" : "Média");
        else {
          const linhas = Math.max(0, (lerXlsx(exp.bytes)[0] ?? []).filter((l) => l.some((c) => c !== "")).length - 1);
          if (linhas < 1000) falha("1.000 linhas", "a exportação", `${linhas} linha(s): faltam clientes`);
          else ok("1.000 linhas", "a exportação", `${linhas} linha(s)`);
        }
      } finally { await b.dispose(); }
    }
  } finally {
    for (const url of criados.reverse()) await chamar(admin, "DELETE", url).catch(() => {});
    await browser?.close();
    await admin.dispose();
    const descricao = [
      "Entradas que o usuário digita e ninguém testa: nome de 200 letras com acentos e emoji, valor zero, centavos e 99.999.999,99 no mesmo orçamento, valor negativo, 29/02 em ano bissexto e em ano comum, e o registro só com o obrigatório. Cada uma tem de ser aceita e voltar igual (API e tela) ou recusada com mensagem, nunca erro 500.",
      `A lista com 1.000 linhas usa a empresa B: o robô importa 1.000 clientes pela importação de verdade e confere o total, a última página, a busca, a exportação e o tempo de cada tela (até ${LIMITE_TELA_MS / 1000} s). O que o robô cria na empresa de demonstração é excluído no fim.`,
    ].join("\n\n");
    const { json } = gravarSuite([o.relatorio, o.saida], "extremos", { titulo: "dados extremos", descricao, modo: o.modo, inicio, verificacoes });
    log(`fim: ${json.resumo.verificacoes} verificações, ${json.resumo.achados} achados`);
    await servidor.parar();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error("[extremos]", e); process.exit(2); });
}
