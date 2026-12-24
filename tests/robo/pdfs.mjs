/**
 * Robô de varredura: PDFs, exportações e importações (suíte própria, mesmo relatório, achados ROBO-xx).
 *
 *  1. PDFs: cada PDF que o sistema gera (relatório da atividade, PMOC, relatório mensal, cumprimento de prazos,
 *     relação de contas, documento emitido, admissão, DANFE e as telas de impressão) abre como PDF, sem página
 *     vazia, sem texto para fora da página e sem acento quebrado. O texto sai do `pdftotext` (poppler-utils).
 *  2. Exportações: em cada lista, o robô clica no Exportar de verdade (o endereço que a tela monta, com os filtros
 *     dela), baixa o arquivo e confere: abre (CSV ou Excel), acento certo, sem "undefined"/"NaN", colunas iguais
 *     em todas as linhas, e o número de linhas bate com o total da tela ("Mostrando 1–50 de N").
 *  3. Importações: o modelo de cada cadastro volta na prévia sem erro, e um arquivo ruim é recusado com mensagem.
 *     Só a prévia: nada é gravado.
 *
 * Uso: node tests/robo/pdfs.mjs [--sem-servidor] [--modo completo|rapido] [--relatorio dir] [--saida dir]
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { inflateRawSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { carregarPlaywright } from "../e2e/ambiente.mjs";
import { exigirBancoDeTeste, exigirEnderecoDeTeste } from "./seguranca.mjs";
import { subirServidor } from "./servidor.mjs";
import { entrarNaApi, chamar } from "./api.mjs";
import { novoContexto } from "./navegador.mjs";
import { gravarSuite } from "./suites.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../..");

/** Acento quebrado: UTF-8 lido como Latin-1 ("Ã§", "Ã£"), ou o caractere de substituição. */
export const ACENTO_QUEBRADO = /Ã[\u0080-\u00BF]|Â[\u00A0-\u00BF]|\uFFFD/;
/** Valor que vazou do código para o arquivo. */
export const VALOR_VAZADO = /(^|[\s;,"])(undefined|NaN|\[object Object\]|Invalid Date)($|[\s;,"])/;

/** As palavras que saem da página: `pdftotext -bbox` dá a caixa de cada palavra e o tamanho de cada página. */
export function palavrasForaDaPagina(htmlBbox) {
  const fora = [];
  let pagina = 0;
  for (const bloco of htmlBbox.split(/<page /).slice(1)) {
    pagina++;
    const w = Number(/width="([\d.]+)"/.exec(bloco)?.[1]), h = Number(/height="([\d.]+)"/.exec(bloco)?.[1]);
    for (const m of bloco.matchAll(/<word xMin="([-\d.]+)" yMin="([-\d.]+)" xMax="([-\d.]+)" yMax="([-\d.]+)">([^<]*)<\/word>/g)) {
      const [x0, y0, x1, y1] = m.slice(1, 5).map(Number);
      if (x0 < -1 || y0 < -1 || x1 > w + 1 || y1 > h + 1) fora.push({ pagina, palavra: m[5] });
    }
  }
  return fora;
}

/** Lê o texto das abas de um .xlsx (zip): as linhas de cada aba, com os textos compartilhados resolvidos. */
export function lerXlsx(buf) {
  const arquivos = {};
  // diretório central do zip: o fim (EOCD) aponta para ele
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("não é um arquivo zip (xlsx)");
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < total; i++) {
    const metodo = buf.readUInt16LE(p + 10), tam = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    const nome = buf.subarray(p + 46, p + 46 + nl).toString("utf8");
    const local = buf.readUInt32LE(p + 42);
    const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const dados = buf.subarray(ini, ini + tam);
    arquivos[nome] = (metodo === 8 ? inflateRawSync(dados) : dados).toString("utf8");
    p += 46 + nl + el + cl;
  }
  const texto = (x) => x.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  const compartilhados = [...(arquivos["xl/sharedStrings.xml"] ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texto(m[1]));
  const abas = Object.keys(arquivos).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort();
  return abas.map((n) => [...arquivos[n].matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) =>
    [...r[1].matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => {
      const tipo = /t="(\w+)"/.exec(c[1])?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1];
      if (tipo === "s") return compartilhados[Number(v)] ?? "";
      if (tipo === "inlineStr") return texto(c[2] ?? "");
      return v != null ? texto(v) : "";
    })));
}

/** O total que a lista mostra ("Mostrando 1–50 de 1.234 …"); null quando a tela não pagina. */
export function totalDaFaixa(texto) {
  const m = /de\s+([\d.]+)/.exec(texto ?? "");
  return m ? Number(m[1].replace(/\./g, "")) : null;
}

/** "Relatório da OS (impressão)" → "relatorio-da-os-impressao" */
const arquivoDe = (nome) => nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase();

const temPoppler = (() => { try { execFileSync("pdftotext", ["-v"], { stdio: "ignore" }); return true; } catch { return false; } })();

/** Confere um PDF: abre, sem página vazia, sem texto fora da página, acento certo. Devolve a lista de problemas. */
function problemasDoPdf(bytes, arquivo) {
  const problemas = [];
  if (!bytes.subarray(0, 5).toString("latin1").startsWith("%PDF")) return ["não é um PDF (não começa com %PDF)"];
  fs.writeFileSync(arquivo, bytes);
  if (!temPoppler) return problemas;
  let texto;
  try { texto = execFileSync("pdftotext", ["-layout", "-enc", "UTF-8", arquivo, "-"], { encoding: "utf8", maxBuffer: 64 << 20 }); }
  catch (e) { return [`o leitor de PDF não abriu: ${String(e.message).split("\n")[0]}`]; }
  const paginas = texto.split("\f").slice(0, -1);
  // página sem texto pode ser só foto: vale como vazia só se também não tem imagem
  const comImagem = new Set();
  try {
    const lista = execFileSync("pdfimages", ["-list", arquivo], { encoding: "utf8" });
    for (const l of lista.split("\n").slice(2)) { const n = Number(l.trim().split(/\s+/)[0]); if (n) comImagem.add(n); }
  } catch { /* sem pdfimages: só o texto */ }
  const vazias = paginas.map((t, i) => (t.trim().length < 3 && !comImagem.has(i + 1) ? i + 1 : null)).filter(Boolean);
  if (!paginas.length) problemas.push("sem nenhuma página");
  if (vazias.length) problemas.push(`página vazia: ${vazias.join(", ")} de ${paginas.length}`);
  const quebrado = ACENTO_QUEBRADO.exec(texto);
  if (quebrado) problemas.push(`acento quebrado: "…${texto.slice(Math.max(0, quebrado.index - 20), quebrado.index + 20).replace(/\s+/g, " ")}…"`);
  const vazado = VALOR_VAZADO.exec(texto);
  if (vazado) problemas.push(`valor vazado no texto: ${vazado[2]}`);
  try {
    const bbox = execFileSync("pdftotext", ["-bbox", "-enc", "UTF-8", arquivo, "-"], { encoding: "utf8", maxBuffer: 64 << 20 });
    const fora = palavrasForaDaPagina(bbox);
    if (fora.length) problemas.push(`texto para fora da página: ${fora.slice(0, 4).map((f) => `"${f.palavra}" (p. ${f.pagina})`).join(", ")}${fora.length > 4 ? ` e mais ${fora.length - 4}` : ""}`);
  } catch { /* sem -bbox */ }
  return problemas;
}

/** CSV de verdade (";", aspas e quebra de linha dentro das aspas) em linhas de campos. */
export function lerCsvBruto(texto) {
  const linhas = [];
  let campo = "", linha = [], aspas = false;
  const t = texto.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ";") { linha.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      linha.push(campo); campo = "";
      if (linha.some((x) => x !== "") || linha.length > 1) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  if (campo !== "" || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

/** Confere um arquivo exportado e devolve { problemas, linhas } (linhas de dados, sem o cabeçalho). */
export function conferirArquivo(buf, tipo) {
  const problemas = [];
  let linhas = 0, celulas = "";
  if (/sheet|xlsx|excel/.test(tipo)) {
    const abas = lerXlsx(buf);
    if (!abas.length) return { problemas: ["Excel sem nenhuma aba"], linhas: 0 };
    linhas = Math.max(0, abas[0].filter((l) => l.some((c) => c !== "")).length - 1);
    celulas = abas.flat(2).join("\n");
  } else {
    const texto = buf.toString("utf8");
    if (!texto.startsWith("\uFEFF")) problemas.push("CSV sem BOM: o Excel abre os acentos errados");
    const linhasCsv = lerCsvBruto(texto);
    // a largura que mais aparece: o relatório pode abrir com uma linha de título (Análise por categorias; mês; conta)
    const contagem = {};
    for (const l of linhasCsv) contagem[l.length] = (contagem[l.length] ?? 0) + 1;
    const largura = Number(Object.entries(contagem).sort((x, y) => y[1] - x[1])[0]?.[0] ?? 0);
    const tortas = linhasCsv.slice(1).filter((l) => l.length !== largura).length;
    if (tortas) problemas.push(`${tortas} linha(s) com número de colunas diferente do cabeçalho`);
    linhas = Math.max(0, linhasCsv.length - 1);
    celulas = texto;
  }
  const quebrado = ACENTO_QUEBRADO.exec(celulas);
  if (quebrado) problemas.push(`acento quebrado: "…${celulas.slice(Math.max(0, quebrado.index - 20), quebrado.index + 20).replace(/\s+/g, " ")}…"`);
  const vazado = VALOR_VAZADO.exec(celulas);
  if (vazado) problemas.push(`valor vazado: ${vazado[2]}`);
  return { problemas, linhas };
}

/** As listas com Exportar. `rapido` marca as que entram no PR. */
const EXPORTACOES = [
  { tela: "/ordens", rapido: true },
  { tela: "/atividades" },
  { tela: "/orcamentos", rapido: true },
  { tela: "/clientes" },
  { tela: "/equipamentos" },
  { tela: "/colaboradores" },
  { tela: "/financeiro/contas-receber", rapido: true },
  { tela: "/financeiro/contas-pagar" },
  { tela: "/financeiro/extrato" },
  { tela: "/financeiro/competencia" },
  { tela: "/financeiro/fluxo-caixa" },
  { tela: "/financeiro/fluxo-caixa/categorias" },
];

const ENTIDADES_IMPORTACAO = ["clientes", "unidades", "contatos", "equipamentos", "fornecedores", "servicos", "produtos", "estoque", "colaboradores", "veiculos", "contratos", "pmocs", "receitas", "despesas"];

function opcoes(argv) {
  const o = { porta: 3399, saida: path.join(AQUI, "saida"), relatorio: path.join(RAIZ, "docs/varredura/robo"), modo: "completo" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => argv[++i];
    if (a === "--porta") o.porta = Number(v());
    else if (a === "--sem-servidor") o.semServidor = true;
    else if (a === "--modo") o.modo = v();
    else if (a === "--saida") o.saida = path.resolve(v());
    else if (a === "--relatorio") o.relatorio = path.resolve(v());
    else if (a === "--partes") o.partes = v().split(","); // pdfs,impressao,exportacoes,importacoes
  }
  return o;
}

async function main() {
  const o = opcoes(process.argv.slice(2));
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const dados = JSON.parse(fs.readFileSync(path.join(o.saida, "empresa-b.json"), "utf8"));
  const A = dados.empresaA.ids;
  const D = dados.empresaA.documentos ?? {};
  const pw = await carregarPlaywright();
  if (!pw) throw new Error("Playwright não encontrado.");
  let servidor;
  if (o.semServidor) {
    const base = (process.env.ROBO_BASE_URL ?? "").replace(/\/$/, "");
    exigirEnderecoDeTeste(base);
    servidor = { base, parar: () => {} };
  } else servidor = await subirServidor({ porta: o.porta, pastaSaida: o.saida });
  const base = servidor.base;
  const rapido = o.modo === "rapido";
  const parte = (p) => !o.partes || o.partes.includes(p);
  const inicio = Date.now();
  const verificacoes = [];
  const log = (m) => console.log(`[pdfs] ${m}`);
  const ok = (grupo, etapa, detalhe) => verificacoes.push({ grupo, etapa, ok: true, detalhe });
  const falha = (grupo, etapa, detalhe, severidade = "Média") => { verificacoes.push({ grupo, etapa, ok: false, detalhe, severidade }); log(`${grupo} › ${etapa}: ${detalhe}`); };
  const pastaPdf = path.join(o.saida, "pdfs");
  fs.mkdirSync(pastaPdf, { recursive: true });
  if (!temPoppler) log("pdftotext não está instalado: só confiro que cada PDF abre (instale poppler-utils)");

  const admin = await entrarNaApi(pw.request, base, "marina@polarclima.exemplo");
  let browser;
  try {
    // 1) PDFs pela API e pelos links públicos
    const pdfs = [
      ["Relatório da atividade (link público)", D.atividade && `/relatorio/atividade/${D.atividade.id}/pdf?t=${encodeURIComponent(D.atividade.tokenRelatorio)}`, true],
      ["Documento do PMOC", D.pmoc && `/api/pmocs/${D.pmoc.id}/documento`, true],
      ["Relatório mensal do PMOC", D.pmoc && `/api/pmocs/${D.pmoc.id}/relatorio-mensal?mes=${D.pmoc.mes}`],
      ["Documento do PMOC (link público)", D.pmocLink && `/relatorio/pmoc/${D.pmocLink}`],
      ["Cumprimento de prazos", "/api/relatorios/cumprimento-prazos", true],
      ["Relação de contas", "/api/financeiro/relatorios/relacao-contas", true],
      ["Documento emitido (colaborador)", D.documentoEmitido && `/api/documentos-gerados/${D.documentoEmitido}/pdf`],
      ["Ficha da admissão", D.admissao && `/api/admissoes/${D.admissao}/ficha`],
      ["Contrato da admissão", D.admissao && `/api/admissoes/${D.admissao}/contrato`],
      ["DANFE da nota de compra", D.notaCompra && `/api/compras/notas/${D.notaCompra}/danfe`],
    ].filter(([, , r]) => !rapido || r).filter(() => parte("pdfs"));
    for (const [nome, url] of pdfs) {
      if (!url) { ok("PDFs", nome, "pulado: o seed não tem esse registro"); continue; }
      const res = await chamar(admin, "GET", url);
      const tipo = String(res.headers?.["content-type"] ?? "");
      if (res.status !== 200) { falha("PDFs", nome, `GET ${url.replace(/t=[^&]+/, "t=…")} → HTTP ${res.status} ${(res.json?.erro ?? "").slice(0, 160)}`, res.status >= 500 ? "Alta" : "Média"); continue; }
      const bytes = res.bytes;
      if (!/pdf/.test(tipo)) { falha("PDFs", nome, `não veio PDF (Content-Type ${tipo || "vazio"})`); continue; }
      const problemas = problemasDoPdf(bytes, path.join(pastaPdf, `${arquivoDe(nome)}.pdf`));
      if (problemas.length) falha("PDFs", nome, problemas.join("; "));
      else ok("PDFs", nome, `abre, ${bytes.length.toLocaleString("pt-BR")} bytes${temPoppler ? ", sem página vazia, sem texto cortado, acentos certos" : ""}`);
    }

    // 2) Telas de impressão (o "Imprimir" do navegador): viram PDF pelo Chromium e passam pela mesma conferência
    browser = await pw.chromium.launch();
    const estado = await admin.storageState();
    const impressoes = [
      ["Relatório da OS (impressão)", D.atividade?.ordemServicoId && `/ordens/${D.atividade.ordemServicoId}/relatorio`],
      ["Recibo da conta recebida (impressão)", D.contaRecebida && `/financeiro/contas-receber/${D.contaRecebida}/recibo`],
    ].filter(() => parte("impressao"));
    for (const [nome, url] of impressoes) {
      if (!url) { ok("PDFs", nome, "pulado: o seed não tem esse registro"); continue; }
      const ctx = await novoContexto(browser, { tela: "1440", storageState: estado, base, controle: { escrita: "bloqueada", foraBloqueadas: new Set() } });
      const page = await ctx.newPage();
      try {
        const resp = await page.goto(`${base}${url}`, { waitUntil: "load", timeout: 60_000 });
        if (!resp || resp.status() >= 400) { falha("PDFs", nome, `a tela de impressão → HTTP ${resp?.status()}`, (resp?.status() ?? 0) >= 500 ? "Alta" : "Média"); continue; }
        await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
        await page.emulateMedia({ media: "print" });
        const bytes = await page.pdf({ format: "A4", printBackground: true });
        const problemas = problemasDoPdf(bytes, path.join(pastaPdf, `${arquivoDe(nome)}.pdf`));
        if (problemas.length) falha("PDFs", nome, problemas.join("; "));
        else ok("PDFs", nome, "imprime sem página vazia nem texto cortado");
      } catch (e) { falha("PDFs", nome, `erro do robô: ${String(e.message).split("\n")[0]}`); }
      finally { await ctx.close(); }
    }

    // 3) Exportações: o Exportar da própria tela
    for (const ex of EXPORTACOES.filter((e) => (!rapido || e.rapido) && parte("exportacoes"))) {
      const ctx = await novoContexto(browser, { tela: "1440", storageState: estado, base, controle: { escrita: "bloqueada", foraBloqueadas: new Set() } });
      const page = await ctx.newPage();
      let pedido = null;
      // o download não sai daqui: o robô guarda o endereço e baixa ele mesmo, com a sessão da API
      const EXPORT = /\/api\/.*export/;
      await page.route(EXPORT, (r) => { pedido ??= r.request().url(); r.abort(); });
      // o link com `download` vai direto para o gerenciador de downloads do navegador: o pedido aparece aqui
      page.on("request", (r) => { if (EXPORT.test(r.url())) pedido ??= r.url(); });
      page.on("download", (d) => { pedido ??= d.url(); d.cancel().catch(() => {}); });
      try {
        const resp = await page.goto(`${base}${ex.tela}`, { waitUntil: "load", timeout: 60_000 });
        if (!resp || resp.status() >= 400) { falha("exportações", ex.tela, `a tela → HTTP ${resp?.status()}`); continue; }
        await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
        const faixa = await page.locator("[data-faixa]").first().textContent({ timeout: 1500 }).catch(() => null);
        const totalTela = totalDaFaixa(faixa);
        const vazia = !faixa && await page.locator("main").getByText(/nenhum|nenhuma|sem registro|ainda n[ãa]o/i).first().isVisible().catch(() => false);
        // "Exportar" antes de "Planilha" (o "Importar planilha" mora no mesmo menu e não é ele). `noMenu`: só os itens
        // de um menu aberto (Exportar › Planilha), para não clicar de novo no botão que abriu o menu
        const clicarExportar = async (noMenu) => {
          const sel = noMenu ? "[role=menu] a, [role=menu] button, [role=menuitem], [data-menu-acoes] a, [data-menu-acoes] button"
            : "main a, main button, [role=menu] a, [role=menu] button, [role=menuitem], [data-menu-acoes] a, [data-menu-acoes] button";
          const itens = page.locator(sel).filter({ visible: true }).filter({ hasNotText: /importar/i });
          for (const texto of [/export/i, /excel|csv/i, /planilha/i]) {
            const alvo = itens.filter({ hasText: texto }).first();
            if (await alvo.count()) { await alvo.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(800); return true; }
          }
          return false;
        };
        if (await clicarExportar(false) && !pedido) await clicarExportar(true);
        if (!pedido) {
          await page.keyboard.press("Escape");
          // o "Mais opções" do cabeçalho da lista; o menu do topo (usuário, avisos) fica de fora: só dentro do main
          const mais = page.locator("[data-mais-acoes], main button[aria-label*='Mais opções' i], main button[aria-label*='mais opções' i], main button[aria-haspopup=menu]").filter({ visible: true });
          for (let i = 0; i < Math.min(await mais.count(), 3) && !pedido; i++) {
            await mais.nth(i).click({ timeout: 3000 }).catch(() => {});
            await page.waitForTimeout(300);
            if (await clicarExportar(true) && !pedido) await clicarExportar(true); // submenu (Exportar › Planilha)
            if (!pedido) await page.keyboard.press("Escape");
          }
        }
        if (!pedido) { falha("exportações", ex.tela, "não achei o Exportar na tela (botão ou menu)", "Baixa"); continue; }
        const caminho = pedido.replace(base, "");
        const res = await chamar(admin, "GET", caminho);
        const tipo = String(res.headers?.["content-type"] ?? "");
        if (res.status !== 200) { falha("exportações", ex.tela, `GET ${caminho} → HTTP ${res.status} ${(res.json?.erro ?? "").slice(0, 160)}`, res.status >= 500 ? "Alta" : "Média"); continue; }
        const buf = res.bytes;
        const { problemas, linhas } = conferirArquivo(buf, tipo);
        if (totalTela != null && linhas !== totalTela) problemas.push(`o arquivo tem ${linhas} linha(s) e a tela mostra ${totalTela}`);
        if (totalTela == null && vazia && linhas > 0) problemas.push(`a tela está vazia e o arquivo tem ${linhas} linha(s)`);
        if (problemas.length) falha("exportações", ex.tela, `${caminho}: ${problemas.join("; ")}`);
        else ok("exportações", ex.tela, `${/sheet/.test(tipo) ? "Excel" : "CSV"} com ${linhas} linha(s)${totalTela != null ? ", igual ao total da tela" : ""}`);
      } catch (e) { falha("exportações", ex.tela, `erro do robô: ${String(e.message).split("\n")[0]}`); }
      finally { await ctx.close(); }
    }

    // 4) Importações: o modelo passa na prévia; o arquivo ruim volta com mensagem clara (nada é gravado)
    for (const ent of (rapido ? ["clientes", "equipamentos"] : ENTIDADES_IMPORTACAO).filter(() => parte("importacoes"))) {
      const modelo = await chamar(admin, "GET", `/api/importacao/${ent}/modelo`);
      if (modelo.status !== 200) { falha("importações", ent, `o modelo → HTTP ${modelo.status}`, modelo.status >= 500 ? "Alta" : "Média"); continue; }
      const xlsx = modelo.bytes;
      const enviar = (nome, conteudo, mime) => admin.post(`/api/importacao/${ent}`, { multipart: { etapa: "previa", arquivo: { name: nome, mimeType: mime, buffer: conteudo } }, failOnStatusCode: false, maxRedirects: 0 });
      const problemas = [];
      const r1 = await enviar(`modelo-${ent}.xlsx`, xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      const j1 = await r1.json().catch(() => null);
      if (r1.status() !== 200) problemas.push(`o próprio modelo é recusado: HTTP ${r1.status()} ${(j1?.erro ?? "").slice(0, 160)}`);
      const ruins = [
        ["texto com nome de planilha", "nao-e-planilha.xlsx", Buffer.from("isto não é uma planilha"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
        ["CSV com colunas que não existem", "colunas-erradas.csv", Buffer.from("\uFEFFcoluna que não existe;outra\nx;y\n"), "text/csv"],
      ];
      for (const [qual, nome, conteudo, mime] of ruins) {
        const r = await enviar(nome, conteudo, mime);
        const j = await r.json().catch(() => null);
        const linhasErro = j?.analise?.resumo ? (j.analise.resumo.erros ?? j.analise.resumo.comErro ?? 0) : 0;
        if (r.status() >= 500) problemas.push(`${qual}: HTTP ${r.status()} (devia recusar com mensagem)`);
        else if (r.status() === 200 && !linhasErro && !(j?.analise?.linhas ?? []).some((l) => l.erros?.length || l.status === "erro")) problemas.push(`${qual}: aceito sem aviso`);
        else if (r.status() >= 400 && !(typeof j?.erro === "string" && j.erro.length >= 10 && !/Error:|at \w+ \(|prisma/i.test(j.erro))) problemas.push(`${qual}: recusado sem mensagem clara (${JSON.stringify(j).slice(0, 120)})`);
      }
      if (problemas.length) falha("importações", ent, problemas.join("; "), problemas.some((p) => /HTTP 5/.test(p)) ? "Alta" : "Média");
      else ok("importações", ent, "o modelo passa na prévia; o arquivo ruim volta com mensagem");
    }
  } finally {
    await browser?.close();
    await admin.dispose();
    const descricao = [
      "Cada PDF que o sistema gera abre, sem página vazia, sem texto para fora da página e sem acento quebrado (texto lido pelo `pdftotext`). As telas de impressão viram PDF pelo Chromium.",
      "Cada lista com Exportar: o robô clica no Exportar da tela, baixa o arquivo e confere que abre, que os acentos estão certos, que nenhum valor vazou (`undefined`, `NaN`) e que o número de linhas bate com o total da tela.",
      "Cada importação: o modelo baixado passa na prévia, e um arquivo ruim é recusado com mensagem. Só a prévia: nada é gravado.",
    ].join("\n\n");
    const { json } = gravarSuite([o.relatorio, o.saida], "pdfs", { titulo: "PDFs, exportações e importações", descricao, modo: o.modo, inicio, verificacoes });
    log(`fim: ${json.resumo.verificacoes} verificações, ${json.resumo.achados} achados`);
    await servidor.parar();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error("[pdfs]", e); process.exit(2); });
}
