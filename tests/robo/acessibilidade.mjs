/**
 * Robô de varredura: acessibilidade básica (suíte própria, mesmo relatório, achados ROBO-xx).
 *
 * Em cada tela de cada perfil (as de detalhe com um registro de cada tipo do seed), com o axe-core:
 *  - botão ou link só com ícone e sem nome (button-name, link-name);
 *  - campo sem rótulo (label, select-name);
 *  - contraste ruim (color-contrast).
 * E o foco em modal: em cada tela, os botões que abrem um diálogo (aria-haspopup="dialog" e os "Novo…"/"Filtros") são
 * clicados; o foco tem de entrar no diálogo, ficar preso nele com Tab, e voltar ao botão quando o Esc fecha.
 * O mesmo problema em várias telas (o mesmo componente) é um achado só, com as telas onde aparece.
 *
 * Uso: node tests/robo/acessibilidade.mjs [--sem-servidor] [--modo completo|rapido] [--relatorio dir] [--saida dir]
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { carregarPlaywright } from "../e2e/ambiente.mjs";
import { exigirBancoDeTeste, exigirEnderecoDeTeste } from "./seguranca.mjs";
import { subirServidor } from "./servidor.mjs";
import { novoContexto, entrar } from "./navegador.mjs";
import { gravarSuite } from "./suites.mjs";
import { descobrirRotas } from "./rotas.mjs";
import { telasDoPerfil } from "./desempenho.mjs";
import { PERFIS, SENHA_DEMO } from "./perfis.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../..");
const require = createRequire(import.meta.url);

/** As regras do axe que o pedido cobre, com o nome em português e a severidade. */
export const REGRAS = {
  "button-name": { nome: "botão sem nome (só ícone)", severidade: "Média" },
  "link-name": { nome: "link sem nome (só ícone)", severidade: "Média" },
  label: { nome: "campo sem rótulo", severidade: "Média" },
  "select-name": { nome: "lista de opções sem rótulo", severidade: "Média" },
  "color-contrast": { nome: "contraste ruim", severidade: "Baixa" },
};
/** Botões que costumam abrir diálogo, além dos que dizem (aria-haspopup="dialog"). */
export const ABRE_DIALOGO = /^\s*(\+\s*)?(nov[oa]|adicionar|filtros?|incluir)\b/i;

/**
 * Um nome estável para o elemento (o mesmo componente em telas diferentes dá o mesmo nome): a tag, os atributos data-*
 * e aria que dizem o que é, o ícone (lucide-…) e o começo do texto. Sem ids, classes de estilo nem números.
 */
/** @param {{ tag: string, dados?: string[], icone?: string, texto?: string, tipo?: string, href?: string }} el */
export function descreverElemento({ tag, dados = [], icone = "", texto = "", tipo = "", href = "" }) {
  const partes = [tag + (tipo ? `[type=${tipo}]` : "")];
  if (href) partes.push(`para ${hrefGenerico(href)}`);
  for (const d of dados.slice(0, 2)) partes.push(`[${d}]`);
  if (icone) partes.push(`ícone ${icone.replace(/^lucide-/, "")}`);
  const t = String(texto).replace(/\s+/g, " ").trim().replace(/\d+/g, "n").slice(0, 40);
  if (t) partes.push(`"${t}"`);
  return partes.join(" ");
}

/** O destino do link sem ids nem consulta: /clientes/cmx…/editar → /clientes/:id/editar */
export function hrefGenerico(href) {
  let p = String(href);
  try { p = new URL(p, "http://x").pathname; } catch { /* fica como veio */ }
  return p.split("/").map((s) => (/^c[a-z0-9]{20,}$|^\d+$|^[0-9a-f-]{32,}$/i.test(s) ? ":id" : s)).join("/");
}

/** Junta as ocorrências por regra + elemento: um achado por componente, com as telas onde aparece. */
export function agruparOcorrencias(ocorrencias) {
  const grupos = new Map();
  for (const o of ocorrencias) {
    const chave = `${o.regra}|${o.elemento}`;
    const g = grupos.get(chave) ?? { regra: o.regra, elemento: o.elemento, extra: o.extra, telas: [] };
    if (!g.telas.includes(o.tela)) g.telas.push(o.tela);
    grupos.set(chave, g);
  }
  return [...grupos.values()].sort((a, b) => b.telas.length - a.telas.length || a.regra.localeCompare(b.regra));
}

/** A cor do texto de uma ocorrência de contraste ("texto #8a94a6 sobre #ffffff: 3.05:1 …"). */
export const corDoTexto = (o) => o.cor ?? /texto (#[0-9a-f]{3,8})/i.exec(o.extra ?? "")?.[1] ?? "?";

/**
 * O contraste ruim, por cor do texto: a correção é na cor (um token do tema), não em cada texto. Devolve, por cor, as
 * razões (pior e melhor), os fundos, as telas e alguns exemplos de elemento.
 */
export function agruparContraste(ocorrencias) {
  const porCor = new Map();
  for (const o of ocorrencias.filter((x) => x.regra === "color-contrast")) {
    const cor = corDoTexto(o);
    const g = porCor.get(cor) ?? { cor, razoes: [], fundos: new Set(), telas: new Set(), exemplos: new Set(), total: 0 };
    const m = /sobre (#[0-9a-f]{3,8}): ([\d.]+):1/i.exec(o.extra ?? "");
    if (m) { g.fundos.add(m[1]); g.razoes.push(Number(m[2])); }
    g.telas.add(o.tela);
    if (g.exemplos.size < 4) g.exemplos.add(o.elemento);
    g.total++;
    porCor.set(cor, g);
  }
  return [...porCor.values()].sort((a, b) => b.total - a.total).map((g) => ({
    cor: g.cor, total: g.total, pior: Math.min(...g.razoes), melhor: Math.max(...g.razoes),
    fundos: [...g.fundos], telas: [...g.telas], exemplos: [...g.exemplos],
  }));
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
    else if (a === "--so-relatorio") o.soRelatorio = true; // refaz o relatório das ocorrências da última rodada
  }
  return o;
}

/** Roda o axe na página e devolve as ocorrências já descritas. */
async function examinar(page, caminhoAxe) {
  if (!(await page.evaluate(() => !!window.axe).catch(() => false))) await page.addScriptTag({ path: caminhoAxe });
  return page.evaluate(async (regras) => {
    const r = await window.axe.run(document, { runOnly: { type: "rule", values: regras }, resultTypes: ["violations"] });
    const saida = [];
    for (const v of r.violations) for (const n of v.nodes) {
      let el = null;
      try { el = document.querySelector(n.target[0]); } catch { /* seletor de shadow DOM */ }
      const dados = el ? [...el.attributes].filter((a) => /^(data-(?!state|orientation|side|align|radix|slot)|aria-(haspopup|controls)|name$|role$)/.test(a.name)).map((a) => (a.name === "aria-controls" ? a.name : `${a.name}${a.value && a.value.length < 30 && !/\d{3}|^c[a-z0-9]{20,}$/.test(a.value) ? `=${a.value}` : ""}`)) : [];
      const icone = el ? ([...(el.querySelector("svg[class*=lucide-]")?.classList ?? [])].find((c) => c.startsWith("lucide-") && c !== "lucide") ?? "") : "";
      const rotulo = el?.closest("label")?.innerText || el?.getAttribute("placeholder") || el?.innerText || "";
      const c = v.id === "color-contrast" ? n.any?.[0]?.data : null;
      saida.push({
        regra: v.id, tag: el?.tagName.toLowerCase() ?? String(n.target[0]).slice(0, 30), tipo: el?.getAttribute("type") ?? "",
        dados, icone, texto: rotulo, href: el?.tagName === "A" ? el.getAttribute("href") ?? "" : "",
        extra: c ? `texto ${c.fgColor} sobre ${c.bgColor}: ${c.contrastRatio}:1 (mínimo ${c.expectedContrastRatio})` : "",
      });
    }
    return saida;
  }, Object.keys(REGRAS));
}

/** Abre os diálogos da tela e confere o foco: entra, fica preso com Tab e volta ao botão com Esc. */
async function conferirFoco(page, url, base, limite) {
  const problemas = [];
  const candidatos = await page.evaluate((re) => {
    const abre = new RegExp(re, "i");
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
    const lista = [...document.querySelectorAll("main button, main [role=button]")].filter((b) => vis(b) && !b.disabled &&
      (b.getAttribute("aria-haspopup") === "dialog" || abre.test(b.innerText || b.getAttribute("aria-label") || "")));
    return lista.slice(0, 40).map((b, i) => { b.setAttribute("data-robo-foco", String(i)); return { i, texto: (b.innerText || b.getAttribute("aria-label") || "").trim().slice(0, 40) }; });
  }, ABRE_DIALOGO.source).catch(() => []);
  let feitos = 0, tentativas = 0;
  for (const c of candidatos) {
    // cada botão que não abre nada custa a espera do diálogo: no máximo o dobro do limite de tentativas por tela
    if (feitos >= limite || tentativas >= limite * 2) break;
    tentativas++;
    const botao = page.locator(`[data-robo-foco="${c.i}"]`);
    if (!(await botao.isVisible().catch(() => false))) continue;
    await botao.focus().catch(() => {});
    await botao.click({ timeout: 3000 }).catch(() => {});
    const dialogo = page.locator("[role=dialog]:visible, [role=alertdialog]:visible").last();
    const abriu = await dialogo.waitFor({ timeout: 1000 }).then(() => true).catch(() => false);
    if (new URL(page.url()).pathname !== url.split("?")[0]) { await page.goto(base + url, { waitUntil: "load" }).catch(() => {}); break; }
    if (!abriu) continue;
    feitos++;
    await page.waitForTimeout(350);
    const dentro = () => page.evaluate(() => { const d = [...document.querySelectorAll("[role=dialog],[role=alertdialog]")].pop(); return !!d && d.contains(document.activeElement); });
    if (!(await dentro())) problemas.push({ botao: c.texto, detalhe: "ao abrir, o foco não entra no diálogo" });
    else {
      let escapou = false;
      for (let k = 0; k < 12 && !escapou; k++) { await page.keyboard.press("Tab"); escapou = !(await dentro()); }
      if (escapou) problemas.push({ botao: c.texto, detalhe: "com Tab, o foco sai do diálogo aberto (não fica preso)" });
    }
    await page.keyboard.press("Escape");
    const fechou = await dialogo.waitFor({ state: "hidden", timeout: 1500 }).then(() => true).catch(() => false);
    if (!fechou) { problemas.push({ botao: c.texto, detalhe: "o Esc não fecha o diálogo" }); await page.goto(base + url, { waitUntil: "load" }).catch(() => {}); break; }
    await page.waitForTimeout(200);
    const voltou = await page.evaluate((i) => document.activeElement?.getAttribute("data-robo-foco") === String(i) || !!document.activeElement?.closest(`[data-robo-foco="${i}"]`), c.i);
    if (!voltou) {
      const onde = await page.evaluate(() => (document.activeElement === document.body || !document.activeElement ? "o início da página" : document.activeElement.tagName.toLowerCase()));
      problemas.push({ botao: c.texto, detalhe: `ao fechar com Esc, o foco vai para ${onde} e não volta ao botão` });
    }
  }
  return { problemas, dialogos: feitos };
}

async function main() {
  const o = opcoes(process.argv.slice(2));
  const rapido = o.modo === "rapido";
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const dados = JSON.parse(fs.readFileSync(path.join(o.saida, "empresa-b.json"), "utf8"));
  let caminhoAxe;
  try { caminhoAxe = require.resolve("axe-core/axe.min.js"); } catch { throw new Error("axe-core não encontrado (vem com o eslint-plugin-jsx-a11y: rode npm ci)."); }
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
  const ocorrencias = [];
  const focos = [];
  const log = (m) => console.log(`[acessibilidade] ${m}`);
  const ok = (grupo, etapa, detalhe) => verificacoes.push({ grupo, etapa, ok: true, detalhe });
  const falha = (grupo, etapa, detalhe, severidade = "Média") => { verificacoes.push({ grupo, etapa, ok: false, detalhe, severidade }); log(`${grupo} › ${etapa}: ${detalhe}`); };

  const rotas = descobrirRotas(path.join(RAIZ, "app"));
  let browser = await pw.chromium.launch();
  let telasVistas = 0, dialogos = 0, quedas = 0;
  try {
    if (o.soRelatorio) {
      const j = JSON.parse(fs.readFileSync(path.join(o.saida, "acessibilidade", "ocorrencias.json"), "utf8"));
      ocorrencias.push(...j.ocorrencias);
      focos.push(...j.focos);
      telasVistas = j.telasVistas ?? 0;
      dialogos = j.dialogos ?? 0;
    }
    const perfis = PERFIS.filter((p) => !o.soRelatorio && ["admin", "tecnico", "portal-admin", "publico"].includes(p.id));
    for (const perfil of perfis) {
      let estado;
      if (perfil.login) {
        try { ({ storageState: estado } = await entrar(browser, base, perfil, SENHA_DEMO)); }
        catch (e) { falha("entrada", perfil.nome, String(e.message).slice(0, 160), "Alta"); continue; }
      }
      const telasDe = perfil.id === "tecnico" ? ["390"] : ["1440"];
      let telas = telasDoPerfil(rotas, perfil, perfil.areas.includes("interno") || perfil.areas.includes("tecnico") ? dados.empresaA.ids : null, rapido);
      if (perfil.id === "publico") telas = rotas.filter((r) => perfil.areas.includes(r.area) && !r.dinamica).map((r) => ({ padrao: r.padrao, url: r.padrao }));
      if (rapido && perfil.id === "publico") telas = telas.slice(0, 3);
      for (const tela of telasDe) {
        const abrirAba = async () => {
          if (!browser.isConnected()) browser = await pw.chromium.launch();
          const c = await novoContexto(browser, { tela, storageState: estado, base, controle: { escrita: "bloqueada", foraBloqueadas: new Set() } });
          return { ctx: c, page: await c.newPage() };
        };
        let { ctx, page } = await abrirAba();
        let anterior = "";
        for (const t of telas) {
          try {
            if (page.isClosed() || !browser.isConnected()) {
              // a aba (ou o navegador) caiu na tela anterior: anota e segue numa aba nova
              quedas++;
              log(`a aba caiu depois de ${anterior}: abrindo outra`);
              await ctx.close().catch(() => {});
              ({ ctx, page } = await abrirAba());
            }
            anterior = t.url;
            await page.goto(base + t.url, { waitUntil: "load", timeout: 30_000 }).catch(async (e) => {
              if (!/interrupted by another navigation|net::ERR_ABORTED/.test(String(e.message))) throw e;
              await page.waitForLoadState("load").catch(() => {});
            });
            await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
            const final = new URL(page.url()).pathname;
            if (final !== t.url.split("?")[0] && /login|sem-permissao/.test(final)) continue;
            if (++telasVistas % 25 === 0) log(`${telasVistas} telas (${perfil.nome})…`);
            for (const oc of await examinar(page, caminhoAxe)) ocorrencias.push({ ...oc, elemento: descreverElemento(oc), tela: t.padrao });
            if (!rapido || perfil.principais.includes(t.url)) {
              const f = await conferirFoco(page, t.url, base, rapido ? 1 : 3);
              dialogos += f.dialogos;
              for (const p of f.problemas) focos.push({ ...p, tela: t.padrao });
            }
          } catch (e) {
            log(`${t.url}: ${String(e.message).split("\n")[0].slice(0, 120)}`);
          }
        }
        await ctx.close().catch(() => {});
      }
    }
    if (quedas) falha("o próprio robô", "aba caiu", `${quedas} vez(es) a aba do navegador caiu no meio da suíte (ver o log): as telas seguintes foram vistas numa aba nova`, "Baixa");
    // um achado por componente (regra + elemento), com as telas onde aparece
    const grupos = agruparOcorrencias(ocorrencias);
    for (const regra of Object.keys(REGRAS).filter((r) => r !== "color-contrast")) {
      const daRegra = grupos.filter((g) => g.regra === regra);
      if (!daRegra.length) { ok(REGRAS[regra].nome, "todas as telas", `nenhum em ${telasVistas} telas`); continue; }
      for (const g of daRegra) {
        const telas = g.telas.length > 3 ? `${g.telas.slice(0, 3).join(", ")} e mais ${g.telas.length - 3}` : g.telas.join(", ");
        falha(REGRAS[regra].nome, g.elemento, `${g.extra ? `${g.extra}; ` : ""}em ${g.telas.length} tela(s): ${telas}`, REGRAS[regra].severidade);
      }
    }
    ok("resumo", "telas e diálogos", `${telasVistas} telas examinadas e ${dialogos} diálogos abertos`);
    const contraste = agruparContraste(ocorrencias);
    if (!contraste.length) ok(REGRAS["color-contrast"].nome, "todas as telas", `nenhum em ${telasVistas} telas`);
    const virgula = (n) => String(n).replace(".", ",");
    for (const g of contraste) {
      const razao = g.pior === g.melhor ? `${virgula(g.pior)}:1` : `${virgula(g.pior)}:1 a ${virgula(g.melhor)}:1`;
      const telas = g.telas.length > 4 ? `${g.telas.slice(0, 4).join(", ")} e mais ${g.telas.length - 4}` : g.telas.join(", ");
      falha(REGRAS["color-contrast"].nome, `texto na cor ${g.cor}`, `${razao} (mínimo 4,5:1) sobre ${g.fundos.join(", ")}: ${g.total} texto(s) em ${g.telas.length} tela(s) (${telas}); por exemplo ${g.exemplos.join("; ")}`, REGRAS["color-contrast"].severidade);
    }
    const porFoco = new Map();
    for (const f of focos) {
      const chave = `${f.botao}|${f.detalhe}`;
      const g = porFoco.get(chave) ?? { ...f, telas: [] };
      if (!g.telas.includes(f.tela)) g.telas.push(f.tela);
      porFoco.set(chave, g);
    }
    if (!porFoco.size) ok("foco em modal", "diálogos abertos", `${dialogos} diálogo(s): o foco entra, fica preso e volta ao botão`);
    for (const g of porFoco.values()) falha("foco em modal", `"${g.botao.replace(/\d+/g, "n")}"`, `${g.detalhe}; em ${g.telas.length} tela(s): ${g.telas.slice(0, 3).join(", ")}${g.telas.length > 3 ? ` e mais ${g.telas.length - 3}` : ""}`);
  } finally {
    await browser.close().catch(() => {});
    fs.mkdirSync(path.join(o.saida, "acessibilidade"), { recursive: true });
    fs.writeFileSync(path.join(o.saida, "acessibilidade", "ocorrencias.json"), JSON.stringify({ telasVistas, dialogos, ocorrencias, focos }, null, 2));
    const descricao = [
      "Em cada tela do administrador, do app do técnico (390), do portal e das telas públicas, o axe-core procura botão ou link só com ícone e sem nome, campo sem rótulo e contraste ruim (abaixo de 4,5:1, ou 3:1 em texto grande). Nas telas, os botões que abrem diálogo são clicados: o foco tem de entrar no diálogo, ficar preso com Tab e voltar ao botão quando o Esc fecha.",
      "O mesmo problema em várias telas (o mesmo componente) é um achado só, com as telas onde aparece. Cada ocorrência fica no artefato, em `acessibilidade/ocorrencias.json`.",
    ].join("\n\n");
    const { json } = gravarSuite([o.relatorio, o.saida], "acessibilidade", { titulo: "acessibilidade básica", descricao, modo: o.modo, inicio, verificacoes });
    log(`fim: ${telasVistas} telas, ${dialogos} diálogos; ${json.resumo.verificacoes} verificações, ${json.resumo.achados} achados`);
    await servidor.parar();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error("[acessibilidade]", e); process.exit(2); });
}
