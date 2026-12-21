/**
 * Robô de varredura: celular de verdade, com o WebKit (o motor do Safari) — suíte própria, mesmo relatório, ROBO-xx.
 *
 * O app do técnico e o portal (contato administrador e contato de um local) são abertos num iPhone emulado (WebKit,
 * 390 px, toque) e, lado a lado, no Chrome em 390. Em cada tela: erro de servidor, tela em branco, 404, erro não
 * tratado, erro no console, requisição com erro, rolagem horizontal e texto cortado no topo. No app do técnico, cada
 * aba e botão de navegação é tocado. O que dá errado SÓ no Safari é achado desta suíte; o que dá errado nos dois já
 * está no relatório da varredura e aparece aqui só como nota.
 *
 * Uso: node tests/robo/webkit.mjs [--sem-servidor] [--modo completo|rapido] [--navegador webkit|chromium]
 *      [--relatorio dir] [--saida dir]
 * (--navegador chromium serve só para testar o robô numa máquina sem o WebKit: compara o Chrome com ele mesmo.)
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { carregarPlaywright } from "../e2e/ambiente.mjs";
import { exigirBancoDeTeste, exigirEnderecoDeTeste } from "./seguranca.mjs";
import { subirServidor } from "./servidor.mjs";
import { novoContexto, entrar } from "./navegador.mjs";
import { gravarSuite } from "./suites.mjs";
import { descobrirRotas, resolverDinamicas } from "./rotas.mjs";
import { monitorar, lerTela, TIPOS } from "./checagens.mjs";
import { PERFIS, SENHA_DEMO } from "./perfis.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../..");
/** Os perfis do pedido: o app do técnico e o portal. */
export const PERFIS_CELULAR = ["tecnico", "portal-admin", "portal-local"];

/** Os problemas da tela lida (lerTela) e do monitor, num formato comparável entre os dois navegadores. */
export function problemasDaTela(tela, doMonitor, status) {
  const p = [];
  if (status >= 500) p.push({ tipo: "erro-servidor", detalhe: `HTTP ${status}` });
  else if (status === 404 || tela?.naoEncontrada) p.push({ tipo: "nao-encontrada", detalhe: `HTTP ${status}` });
  if (tela?.erroNaTela) p.push({ tipo: "erro-servidor", detalhe: `a tela mostra erro: ${String(tela.erroNaTela).slice(0, 120)}` });
  if (tela?.branca) p.push({ tipo: "tela-em-branco", detalhe: "a tela ficou em branco" });
  if (tela?.rolagem) p.push({ tipo: "rolagem-horizontal", detalhe: tela.rolagem });
  if (tela?.cortado) p.push({ tipo: "texto-cortado-topo", detalhe: tela.cortado });
  for (const i of tela?.imagens ?? []) p.push({ tipo: "imagem-quebrada", detalhe: i });
  for (const m of doMonitor) p.push({ tipo: m.tipo, detalhe: m.detalhe });
  return p;
}

/** Chave para comparar o mesmo problema nos dois navegadores (as mensagens de erro mudam de motor para motor). */
export function chaveDoProblema(p) {
  // o texto do erro é outro no WebKit, e a largura da rolagem muda com a fonte: vale o tipo
  if (["erro-console", "erro-nao-tratado", "rolagem-horizontal", "texto-cortado-topo"].includes(p.tipo)) return p.tipo;
  return `${p.tipo}|${String(p.detalhe).replace(/\d+(px)?/g, "n")}`;
}

/** Separa o que dá errado só no WebKit do que dá errado nos dois. */
export function soNoWebkit(webkit, chromium) {
  const doChrome = new Set(chromium.map(chaveDoProblema));
  return { so: webkit.filter((p) => !doChrome.has(chaveDoProblema(p))), comuns: webkit.filter((p) => doChrome.has(chaveDoProblema(p))) };
}

function opcoes(argv) {
  const o = { porta: 3399, saida: path.join(AQUI, "saida"), relatorio: path.join(RAIZ, "docs/varredura/robo"), modo: "completo", navegador: "webkit" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => argv[++i];
    if (a === "--porta") o.porta = Number(v());
    else if (a === "--sem-servidor") o.semServidor = true;
    else if (a === "--modo") o.modo = v();
    else if (a === "--navegador") o.navegador = v();
    else if (a === "--saida") o.saida = path.resolve(v());
    else if (a === "--relatorio") o.relatorio = path.resolve(v());
  }
  return o;
}

async function main() {
  const o = opcoes(process.argv.slice(2));
  const rapido = o.modo === "rapido";
  exigirBancoDeTeste(process.env.DATABASE_URL);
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
  const log = (m) => console.log(`[webkit] ${m}`);
  const ok = (grupo, etapa, detalhe) => verificacoes.push({ grupo, etapa, ok: true, detalhe });
  const falha = (grupo, etapa, detalhe, severidade = "Média") => { verificacoes.push({ grupo, etapa, ok: false, detalhe, severidade }); log(`${grupo} › ${etapa}: ${detalhe}`); };

  const rotas = descobrirRotas(path.join(RAIZ, "app"));
  let safari, chrome;
  try {
    safari = await pw[o.navegador].launch();
  } catch (e) {
    throw new Error(`o ${o.navegador} não está instalado (npx playwright install --with-deps webkit): ${String(e.message).split("\n")[0]}`);
  }
  chrome = await pw.chromium.launch();
  let telasVistas = 0, toques = 0;
  try {
    for (const perfil of PERFIS.filter((p) => PERFIS_CELULAR.includes(p.id))) {
      const grupo = perfil.nome;
      // Uma passada por navegador, uma depois da outra: o técnico só tem uma sessão por vez (entrar no segundo
      // aparelho derruba o primeiro, de propósito). A passada do Safari decide o que tocar; a do Chrome repete igual.
      /** @type {{ rotulo: string, tipo: "tela" | "toque", url: string, alvo?: string }[]} */
      let roteiro = [];
      const passada = async (navegador, ehSafari) => {
        const { storageState } = await entrar(navegador, base, perfil, SENHA_DEMO);
        const controle = { escrita: "bloqueada", foraBloqueadas: new Set() };
        const ctx = await novoContexto(navegador, { tela: "390", storageState, base, controle });
        const page = await ctx.newPage();
        const mon = monitorar(page, base);
        controle.aoAbortar = (d) => mon.marcarAborto(d);
        const resultado = new Map();
        const medir = async (rotulo, acao) => {
          mon.colher();
          let status = 200;
          try { status = (await acao()) ?? 200; }
          catch (e) { resultado.set(rotulo, [{ tipo: "erro-servidor", detalhe: `não abriu: ${String(e.message).split("\n")[0].slice(0, 120)}` }]); return; }
          await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
          await page.waitForTimeout(300);
          const final = new URL(page.url()).pathname;
          if (/\/login$/.test(final)) { resultado.set(rotulo, [{ tipo: "erro-servidor", detalhe: "a sessão caiu: voltou para o login" }]); return; }
          const tela = await page.evaluate(lerTela).catch(() => null);
          resultado.set(rotulo, problemasDaTela(tela, mon.colher().filter((m) => m.tipo !== "erro-hidratacao"), status));
        };
        const abrir = async (url) => (await page.goto(base + url, { waitUntil: "load", timeout: 45_000 }))?.status();
        const tocar = async (alvo) => {
          if (alvo === "Detalhes da OS") await page.locator("nav button").filter({ hasText: "Meu dia" }).first().click({ timeout: 5000 }).catch(() => {});
          const el = page.locator(alvo === "Detalhes da OS" ? "button" : "nav button, nav a[href^='/tecnico'], [role=tab]").filter({ hasText: alvo }).first();
          await el.tap({ timeout: 5000 }).catch(() => el.click({ timeout: 5000 }));
          return 200;
        };
        if (ehSafari) {
          const estaticas = rotas.filter((r) => perfil.areas.includes(r.area) && !r.dinamica).map((r) => r.padrao);
          const hrefs = new Set();
          for (const url of rapido ? perfil.principais.slice() : estaticas) {
            roteiro.push({ rotulo: url, tipo: "tela", url });
            await medir(url, () => abrir(url));
            for (const h of await page.evaluate(() => [...document.querySelectorAll("a[href^='/']")].map((a) => a.getAttribute("href"))).catch(() => [])) hrefs.add(h);
            // no app do técnico, toca cada aba e botão de navegação (a tela é uma só: o resto é toque)
            if (perfil.id === "tecnico") {
              await page.locator("nav button").first().waitFor({ timeout: 10_000 }).catch(() => {});
              const alvos = await page.evaluate((max) => {
                const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
                const nav = [...document.querySelectorAll("nav button, nav a[href^='/tecnico'], [role=tab]")].filter(vis)
                  .map((e) => (e.innerText || e.getAttribute("aria-label") || "").trim()).filter(Boolean);
                // e a primeira OS do dia (os detalhes abrem por cima)
                const os = [...document.querySelectorAll("button")].find((b) => vis(b) && /^Detalhes da OS$/.test(b.innerText.trim()));
                return [...nav.slice(0, max), ...(os ? ["Detalhes da OS"] : [])];
              }, rapido ? 3 : 12).catch(() => []);
              for (const alvo of [...new Set(alvos)]) {
                const rotulo = `${url} › tocar em "${alvo}"`;
                roteiro.push({ rotulo, tipo: "toque", url, alvo });
                await medir(rotulo, () => tocar(alvo));
              }
            }
          }
          // as telas de detalhe: o primeiro registro de cada tipo que as listas mostram
          if (!rapido) {
            for (const [padrao, caminho] of resolverDinamicas(rotas.filter((r) => perfil.areas.includes(r.area)), hrefs)) {
              roteiro.push({ rotulo: padrao, tipo: "tela", url: caminho });
              await medir(padrao, () => abrir(caminho));
            }
          }
        } else {
          for (const r of roteiro) await medir(r.rotulo, () => (r.tipo === "tela" ? abrir(r.url) : tocar(/** @type {string} */ (r.alvo))));
        }
        await ctx.close();
        return resultado;
      };
      let doSafari;
      try { doSafari = await passada(safari, true); ok(grupo, "entrar no Safari", "o login funciona no WebKit"); }
      catch (e) { falha(grupo, "entrar no Safari", `o login não funciona no WebKit: ${String(e.message).split("\n")[0].slice(0, 160)}`, "Alta"); continue; }
      const doChrome = await passada(chrome, false).catch(() => new Map());
      for (const r of roteiro) {
        if (r.tipo === "tela") telasVistas++; else toques++;
        const { so, comuns } = soNoWebkit(doSafari.get(r.rotulo) ?? [], doChrome.get(r.rotulo) ?? []);
        for (const p of so) falha(grupo, r.rotulo, `só no Safari: ${TIPOS[p.tipo]?.titulo ?? p.tipo} — ${p.detalhe}`, ["erro-servidor", "tela-em-branco", "erro-nao-tratado"].includes(p.tipo) ? "Alta" : "Média");
        if (!so.length) ok(grupo, r.rotulo, comuns.length ? `igual ao Chrome (${comuns.map((p) => TIPOS[p.tipo]?.titulo ?? p.tipo).join(", ")}: nos dois navegadores, fica para a varredura)` : "sem problema no Safari");
      }
    }
  } finally {
    await safari?.close();
    await chrome?.close();
    const descricao = [
      `O app do técnico e o portal (contato administrador e contato de um local) abertos num celular emulado com o ${o.navegador === "webkit" ? "WebKit, o motor do Safari" : "Chrome (rodada de teste do robô, sem o WebKit)"} (390 px, toque), lado a lado com o Chrome em 390. Em cada tela: erro de servidor, tela em branco, 404, erro não tratado, erro no console, requisição com erro, rolagem horizontal e texto cortado no topo; no app do técnico, cada aba e botão de navegação é tocado.`,
      "O que dá errado só no Safari é achado desta suíte. O que dá errado nos dois já está no relatório da varredura e aparece aqui só como nota. A diferença de hidratação (#418) fica de fora: é do fuso do servidor do robô e já está na varredura.",
    ].join("\n\n");
    const { json } = gravarSuite([o.relatorio, o.saida], "webkit", { titulo: "celular de verdade (WebKit/Safari)", descricao, modo: o.modo, inicio, verificacoes });
    log(`fim: ${telasVistas} telas, ${toques} toques; ${json.resumo.verificacoes} verificações, ${json.resumo.achados} achados`);
    await servidor.parar();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error("[webkit]", e); process.exit(2); });
}
