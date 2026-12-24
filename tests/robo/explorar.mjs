// ROBÔ DE VARREDURA — o explorador de cliques (tests/robo/README.md).
// Em cada tela: marca tudo o que é clicável (botões, abas, itens de menu, filtros, ordenação, paginação, ícones, "..."),
// clica um por um e vê se aconteceu ALGUMA coisa: mudou a tela (DOM), mudou o endereço, saiu requisição, abriu janela,
// diálogo, menu, download, seletor de arquivo, copiou, imprimiu, moveu o foco ou a rolagem. Nada disso = "botão que não
// faz nada". Depois de cada clique, desfaz: Esc, "Cancelar"/"Fechar" no diálogo (NUNCA o "Confirmar"), volta à rota.
// Toda escrita está bloqueada nesta fase (navegador.mjs): um "Enviar", "Emitir", "Pagar" só faz a requisição ser abortada.

import { contarGiros } from "./checagens.mjs";
const DEBUG = !!process.env.ROBO_DEBUG;

const CLICAVEIS = [
  "button", "[role=button]", "[role=tab]", "[role=menuitem]", "[role=menuitemradio]", "[role=menuitemcheckbox]",
  "[role=combobox]:not(input):not(textarea)", "[role=switch]", "[role=checkbox]:not(input)", "[role=radio]:not(input)", "summary",
  "th[aria-sort]", "[aria-haspopup]:not(input)", "a[href='#']", "a[role=button]",
].join(", ");

/** Nomes que o robô nunca clica: sair da conta derruba a sessão da varredura inteira. */
export const NUNCA_CLICAR = /^(sair|sair da conta|logout|encerrar sess[aã]o|desconectar)$|\bsair do sistema\b/i;

/**
 * Fora da varredura por regra (o Edione): envio para fora, boleto e nota. A escrita já é cortada na exploração; estes
 * nem são clicados, para nenhum caminho de envio, emissão ou cancelamento começar. Ficam contados no relatório.
 */
export const FORA_DA_VARREDURA = /^(enviar|reenviar|emitir|transmitir|disparar)\b|\benviar (por|pelo|para|no|ao|o |a |agora)|\b(e-?mail|whatsapp)\b.*\benviar|\bemitir (a |o )?(nota|nfs-?e|nf-?e|boleto|cobran)|\bboletos?\b|\bsegunda via\b|\bcancelar (a |o )?(nota|nfs-?e|nf-?e|boleto)|\b(gerar|baixar|imprimir) (a |o )?(nota|nfs-?e|nf-?e|danfe)\b/i;

/** Botões de fechar/cancelar dentro de um diálogo: o caminho de volta (nunca o de confirmar). */
const FECHAR = /^(cancelar|fechar|voltar|não|nao|agora não|depois|×|x)$/i;

/** O que já está ativo (a aba aberta, a opção escolhida): o clique não tem o que mudar. */
export const JA_ATIVO = "[aria-current]:not([aria-current=false]), [aria-selected=true], [aria-pressed=true], [role=radio][aria-checked=true], [role=tab][data-state=active]";

/**
 * Roda no navegador: marca os clicáveis visíveis com data-robo-alvo e devolve a lista. `escopo` = "conteudo" (fora do
 * menu lateral e do cabeçalho) ou "moldura" (só o menu e o cabeçalho, explorados uma vez por perfil e tela).
 */
export function marcarClicaveis({ seletor, escopo, inicio, jaAtivo }) {
  const visivel = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0 || s.pointerEvents === "none") return false;
    return !el.closest("[aria-hidden=true], [inert]");
  };
  const nomeDe = (el) => (el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || el.querySelector("svg title")?.textContent || el.querySelector("[class*=sr-only]")?.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60);
  const naMoldura = (el) => !!el.closest("aside, header, nav[aria-label], [data-sidebar], [data-mobile-nav]") && !el.closest("main [role=dialog], main");
  const saida = [];
  const contagem = {};
  let n = inicio;
  // só o que o React já montou (hidratou): marcar antes muda o HTML que o servidor mandou e o React acusa a diferença
  // (#418), um achado que seria do robô e não do sistema. O resto entra na próxima marcação.
  const hidratado = (el) => Object.keys(el).some((k) => k.startsWith("__reactFiber$"));
  for (const el of document.querySelectorAll(seletor)) {
    if (el.matches(":disabled, [aria-disabled=true]") || !visivel(el)) continue;
    if (!hidratado(el)) continue;
    // ícone de ajuda: o efeito é o balão de dica no passar do mouse, não o clique
    const dica = el.getAttribute("aria-describedby");
    if (el.matches("[data-dica]") || (dica && document.getElementById(dica)?.getAttribute("role") === "tooltip")) continue;
    if (el.closest("[data-robo-ignorar]")) continue;
    // o que já está ativo (a aba aberta, o item do menu da tela atual) e as alças de arrastar não têm o que fazer no clique
    // (a opção já escolhida de um grupo: a aba, a vista "Lista", o filtro "Todas", a opção marcada)
    if (el.matches(jaAtivo)) continue;
    if (getComputedStyle(el).cursor === "grab") continue;
    // tabela: só a primeira linha de dados (as outras repetem os mesmos botões, cada um com o nome do registro)
    const linha = el.closest("tbody tr, [role=row]");
    if (linha) {
      let ant = linha.previousElementSibling;
      while (ant && !ant.querySelector("td, [role=cell], [role=gridcell]")) ant = ant.previousElementSibling;
      if (ant) continue;
    }
    const moldura = naMoldura(el);
    // item de um menu aberto (ele vive num portal, fora da moldura e do conteúdo) entra nos dois escopos
    if (!el.closest("[role=menu]") && (escopo === "moldura") !== moldura) continue;
    const papel = el.getAttribute("role") || el.tagName.toLowerCase();
    const nome = nomeDe(el);
    const base = `${papel}|${nome}`;
    contagem[base] = (contagem[base] ?? 0) + 1;
    const chave = `${base}|${contagem[base]}`;
    if (!el.hasAttribute("data-robo-alvo")) el.setAttribute("data-robo-alvo", String(n++));
    saida.push({ alvo: el.getAttribute("data-robo-alvo"), chave, papel, nome, emMenu: !!el.closest("[role=menu]") });
  }
  return { lista: saida, proximo: n };
}

/**
 * Espera o React montar a tela (hidratação): o primeiro elemento do conteúdo ganha a ligação do React. Teto de 10 s;
 * a tela que nunca monta segue assim mesmo (os botões dela ficam de fora da marcação).
 */
export async function esperarHidratacao(page, tetoMs = 10_000) {
  await page.waitForFunction(() => {
    const el = document.querySelector("main") ?? document.body?.firstElementChild;
    return document.readyState === "complete" && !!el && Object.keys(el).some((k) => k.startsWith("__reactFiber$"));
  }, null, { timeout: tetoMs, polling: 100 }).catch(() => {});
}

/**
 * Espera as folhas de estilo da página. Com a internet lenta, a medida saía antes delas: a página sem estilo tem a
 * tabela do computador à vista no celular, e o robô acusava rolagem para o lado que ninguém vê.
 */
export async function esperarEstilos(page, tetoMs = 15_000) {
  await page.waitForFunction(() => {
    const folhas = [...document.querySelectorAll("link[rel=stylesheet]")];
    return folhas.length > 0 && folhas.every((f) => f.sheet);
  }, null, { timeout: tetoMs, polling: 100 }).catch(() => {});
}

/**
 * Tira o mouse de cima da tela que acabou de abrir. A cada navegação o mouse do navegador de teste volta ao canto 0,0, sobre
 * o menu lateral, que abre por cima do título. Por isso o movimento vem depois de abrir, com a espera de o menu fechar.
 */
export async function afastarMouse(page) {
  const janela = page.viewportSize();
  if (!janela) return;
  await page.mouse.move(janela.width - 2, janela.height - 2).catch(() => {});
  await page.waitForFunction(() => !document.querySelector("[data-menu-lateral=hover]"), null, { timeout: 2000, polling: 100 }).catch(() => {});
}

/**
 * O clique levou o foco a outro lugar (um campo que abriu, a busca)? O foco sair do botão clicado ANTES não é efeito:
 * acontece em qualquer clique, e escondia todo botão morto que vinha depois de outro botão.
 */
export const focoMudou = (antes, depois) => !!depois && depois !== antes;

/** Roda no navegador: a "foto" do estado, para comparar antes e depois do clique. */
export function estadoDaTela(alvo) {
  const camadas = document.querySelectorAll("[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [role=tooltip], dialog[open], [data-radix-popper-content-wrapper], [data-sonner-toast], [role=status]:not(:empty)").length;
  const el = alvo ? document.querySelector(`[data-robo-alvo="${alvo}"]`) : null;
  const ativo = document.activeElement;
  return {
    mut: window.__robo?.mut ?? 0,
    acoes: window.__robo?.acoes ?? 0,
    url: location.href,
    camadas,
    menuAberto: !!document.querySelector("[role=menu]"),
    dialogoAberto: !!document.querySelector("[role=dialog], [role=alertdialog], dialog[open]"),
    foco: ativo && ativo !== document.body && ativo !== el && !(el && el.contains(ativo)) ? [ativo.tagName, ativo.getAttribute("name"), ativo.id, ativo.getAttribute("data-robo-alvo")].join("|") : "",
    rolagem: Math.round(window.scrollY) + Math.round(document.querySelector("main")?.scrollTop ?? 0),
    validacaoNativa: !!(el && el.form && (el.type === "submit" || el.getAttribute("type") === "submit") && !el.form.checkValidity()),
    // o próprio botão mudou (marcou, desligou, trocou o texto ou sumiu) ou um campo mudou de valor (o valor de um
    // campo controlado não aparece no DOM): efeitos que a contagem de mudanças perde numa tela com ruído de fundo
    alvo: el ? [el.className, el.disabled, ...["aria-pressed", "aria-checked", "aria-expanded", "aria-selected", "data-state"].map((a) => el.getAttribute(a)), el.innerText,
      // a seção que abre e fecha (<details>): o estado fica no elemento de fora, e não no título clicado
      el.closest("summary")?.parentElement?.open].join("|") : "(sumiu)",
    campos: [...document.querySelectorAll("input, textarea, select")].reduce((acc, c) => {
      const v = c.type === "checkbox" || c.type === "radio" ? (c.checked ? "1" : "0") : String(c.value ?? "");
      let h = acc;
      for (let i = 0; i < v.length; i++) h = (h * 31 + v.charCodeAt(i)) | 0;
      return (h * 31 + 7) | 0;
    }, 17),
  };
}

/** Instrumenta copiar e imprimir (efeitos que não mexem na tela) e deixa a impressão sem diálogo. */
const SCRIPT_ACOES = `(() => {
  if (window.__roboAcoes) return; window.__roboAcoes = true;
  window.__robo = window.__robo || { mut: 0 }; window.__robo.acoes = 0;
  const conta = () => { window.__robo.acoes++; };
  window.print = () => conta();
  // o foco que vai para OUTRO lugar (o "E-mail" do resumo de erros leva ao campo) é efeito do clique
  document.addEventListener("focusin", (e) => { if (!e.target.closest?.("[data-robo-clicando]")) conta(); }, true);
  try { const w = navigator.clipboard?.writeText?.bind(navigator.clipboard); if (w) navigator.clipboard.writeText = (t) => { conta(); return w(t).catch(() => {}); }; } catch {}
  // o seletor de data nativo (showPicker) não aparece no DOM: conta como efeito
  try { const sp = HTMLInputElement.prototype.showPicker; if (sp) HTMLInputElement.prototype.showPicker = function () { conta(); try { return sp.call(this); } catch {} }; } catch {}
  try { const ex = document.execCommand.bind(document); document.execCommand = (c, ...r) => { if (c === "copy") conta(); return ex(c, ...r); }; } catch {}
})();`;

/** Ruído de fundo da tela (relógios, animações): mudanças do DOM em 700 ms sem ninguém mexer. */
async function medirRuido(page) {
  const a = await page.evaluate(() => window.__robo?.mut ?? 0);
  await page.waitForTimeout(700);
  const b = await page.evaluate(() => window.__robo?.mut ?? 0);
  return b - a;
}

/** Desfaz o que o clique abriu: Esc, depois Cancelar/Fechar, e por fim recarrega a rota. */
async function desfazer(page, urlDaRota) {
  for (let i = 0; i < 2; i++) {
    const e = await page.evaluate(estadoDaTela, null).catch(() => null);
    if (!e) break;
    if (!e.dialogoAberto && !e.menuAberto) break;
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(250);
  }
  const ainda = await page.evaluate(estadoDaTela, null).catch(() => null);
  if (ainda?.dialogoAberto) {
    const dialogo = page.locator("[role=dialog], [role=alertdialog], dialog[open]").last();
    const botoes = dialogo.locator("button");
    const n = await botoes.count().catch(() => 0);
    for (let i = 0; i < n; i++) {
      const t = ((await botoes.nth(i).innerText({ timeout: 500 }).catch(() => "")) || (await botoes.nth(i).getAttribute("aria-label", { timeout: 500 }).catch(() => "")) || "").trim();
      if (FECHAR.test(t) || /^fechar/i.test(t)) { await botoes.nth(i).click({ timeout: 1500 }).catch(() => {}); break; }
    }
    await page.waitForTimeout(250);
  }
  const fim = await page.evaluate(estadoDaTela, null).catch(() => null);
  if (!fim || fim.dialogoAberto || new URL(fim.url).pathname + new URL(fim.url).search !== new URL(urlDaRota).pathname + new URL(urlDaRota).search) {
    await page.goto(urlDaRota, { waitUntil: "load", timeout: 45_000 }).catch(() => {});
    await esperarHidratacao(page);
    await page.waitForTimeout(200);
    return "recarregou";
  }
  return "ok";
}

/** Roda no navegador: quantas janelas (diálogos) estão abertas e visíveis agora. */
function janelasAbertas() {
  return [...document.querySelectorAll("[role=dialog], [role=alertdialog], dialog[open]")].filter((d) => {
    const r = d.getBoundingClientRect();
    const st = getComputedStyle(d);
    return r.width > 2 && r.height > 2 && st.visibility !== "hidden" && st.display !== "none";
  }).length;
}

/**
 * A janela que o clique abriu fecha? 1) Esc; 2) se o Esc não fechou, o botão de fechar (X, Fechar, Cancelar, Voltar).
 * Devolve o problema (texto) ou null. Só o "sem Esc e sem botão que feche" é achado: a janela que pede confirmação
 * antes de perder o que foi digitado fecha pelo botão, e isso basta.
 */
export async function conferirFechamento(page) {
  const n0 = await page.evaluate(janelasAbertas).catch(() => 0);
  if (!n0) return null;
  await page.keyboard.press("Escape").catch(() => {});
  await page.waitForTimeout(350);
  const n1 = await page.evaluate(janelasAbertas).catch(() => 0);
  if (n1 < n0) return null;
  const dialogo = page.locator("[role=dialog], [role=alertdialog], dialog[open]").last();
  const botoes = dialogo.locator("button");
  const total = await botoes.count().catch(() => 0);
  let achouFechar = false;
  for (let i = 0; i < total; i++) {
    const b = botoes.nth(i);
    const t = ((await b.innerText({ timeout: 500 }).catch(() => "")) || (await b.getAttribute("aria-label", { timeout: 500 }).catch(() => "")) || "").trim();
    if (!(FECHAR.test(t) || /^(fechar|close)/i.test(t))) continue;
    achouFechar = true;
    await b.click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(350);
    if ((await page.evaluate(janelasAbertas).catch(() => 0)) < n0) return null;
    return `o Esc não fecha e o botão "${t}" também não`;
  }
  return achouFechar ? null : "o Esc não fecha e não há botão de fechar (X, Fechar ou Cancelar)";
}

/**
 * Explora a tela aberta em `page` (já na rota `urlDaRota`). Devolve { cliques, semAcao: [{nome, papel, seletor}],
 * navegou: [urls], naoClicaveis }. `jaVistos` (Set de chaves) evita repetir a moldura entre as telas.
 */
export async function explorarTela(page, { urlDaRota, monitor, limite, escopo = "conteudo", jaVistos = new Set(), aoSemAcao, aoNaoFecha, aoGirando, tetoMs = 90_000, esperaMs = 1200, giroMs = 12_000 }) {
  const inicio = Date.now();
  const dentroDoTeto = () => Date.now() - inicio < tetoMs; // uma tela pesada não segura a trilha inteira
  const sinais = { janela: 0, dialogoNativo: 0, download: 0, arquivo: 0 };
  const aoPopup = (p) => { sinais.janela++; p.close().catch(() => {}); };
  const aoDialogo = (d) => { sinais.dialogoNativo++; d.dismiss().catch(() => {}); }; // confirm()/alert(): sempre "Cancelar"
  const aoDownload = (d) => { sinais.download++; d.cancel().catch(() => {}); };
  const aoArquivo = () => { sinais.arquivo++; };
  page.context().on("page", aoPopup);
  page.on("dialog", aoDialogo);
  page.on("download", aoDownload);
  page.on("filechooser", aoArquivo);
  const resultado = { cliques: 0, semAcao: [], naoFecha: [], girando: [], navegou: new Set(), naoClicaveis: 0, foraPorRegra: 0 };
  try {
    await esperarHidratacao(page);
    await page.evaluate(SCRIPT_ACOES);
    const ruido = await medirRuido(page);
    let proximo = 1;
    const marcar = async () => {
      const r = await page.evaluate(marcarClicaveis, { seletor: CLICAVEIS, escopo, inicio: proximo, jaAtivo: JA_ATIVO });
      proximo = r.proximo;
      return r.lista;
    };
    const fila = [];
    const naFila = new Set();
    // o que um clique revela (o conteúdo da aba ou da seção do formulário) entra na FRENTE da fila: é explorado antes
    // da próxima aba, enquanto ainda está à vista
    const encher = async (naFrente = false) => {
      const novos = [];
      for (const c of await marcar()) {
        if (naFila.has(c.chave) || jaVistos.has(c.chave) || NUNCA_CLICAR.test(c.nome)) continue;
        if (FORA_DA_VARREDURA.test(c.nome)) { naFila.add(c.chave); resultado.foraPorRegra++; continue; }
        naFila.add(c.chave);
        novos.push(c);
      }
      if (naFrente) fila.unshift(...novos); else fila.push(...novos);
    };
    await encher();
    while (fila.length && resultado.cliques < limite && dentroDoTeto()) {
      const c = fila.shift();
      jaVistos.add(c.chave);
      // o elemento ainda está lá? (a tela pode ter sido recarregada: procura de novo pela chave)
      let alvo = c.alvo;
      if (!(await page.locator(`[data-robo-alvo="${alvo}"]`).count().catch(() => 0))) {
        const achado = (await marcar()).find((x) => x.chave === c.chave);
        if (!achado) continue;
        alvo = achado.alvo;
      }
      const loc = page.locator(`[data-robo-alvo="${alvo}"]`).first();
      // ficou oculto (outra aba ou seção do formulário): volta a poder entrar na fila quando reaparecer
      if (!(await loc.isVisible().catch(() => false))) { naFila.delete(c.chave); jaVistos.delete(c.chave); continue; }
      // ficou ativo depois de entrar na fila (o "Salvar" com erro abre a aba do campo): clicar de novo não muda nada
      if (await loc.evaluate((el, ativo) => el.matches(ativo), JA_ATIVO, { timeout: 500 }).catch(() => false)) { naFila.delete(c.chave); jaVistos.delete(c.chave); continue; }
      const tClique = Date.now();
      // a página pode ter recarregado sozinha: sem isto, o "Imprimir" abria a impressão de verdade e parecia não fazer nada
      await page.evaluate(SCRIPT_ACOES).catch(() => {});
      let antes = await page.evaluate(estadoDaTela, alvo).catch(() => null);
      if (!antes) continue;
      const giros0 = await page.evaluate(contarGiros).catch(() => 0);
      const req0 = monitor.estado.requisicoes;
      const ab0 = monitor.estado.abortadas;
      const s0 = { ...sinais };
      let clicou = true;
      await loc.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
      await loc.evaluate((el) => el.setAttribute("data-robo-clicando", ""), null, { timeout: 500 }).catch(() => {});
      await loc.click({ timeout: 1500 }).catch(async () => {
        // algo por cima (um toast, uma camada esquecida): Esc e tenta de novo uma vez
        await page.keyboard.press("Escape").catch(() => {});
        // o Esc pode ter fechado a ficha que cobria o botão: a foto é de novo daqui, senão a janela que fechou esconde a que abriu
        await page.waitForTimeout(300);
        antes = (await page.evaluate(estadoDaTela, alvo).catch(() => null)) ?? antes;
        await loc.click({ timeout: 1000 }).catch(() => { clicou = false; });
      });
      if (DEBUG) console.log(`  [clique] ${c.papel} "${c.nome}" ${clicou ? "ok" : "não clicável"} ${Date.now() - tClique} ms`);
      if (!clicou) { resultado.naoClicaveis++; continue; }
      resultado.cliques++;
      await page.waitForTimeout(450);
      await page.waitForLoadState("load", { timeout: 8000 }).catch(() => {});
      let depois = await page.evaluate(estadoDaTela, alvo).catch(() => null);
      const teveEfeito = (d) =>
        !d || d.url !== antes.url || d.mut - antes.mut > (ruido > 0 ? ruido * 3 + 5 : 0) || antes.validacaoNativa ||
        monitor.estado.requisicoes > req0 || monitor.estado.abortadas > ab0 ||
        d.camadas !== antes.camadas || d.acoes > antes.acoes || focoMudou(antes.foco, d.foco) || d.rolagem !== antes.rolagem ||
        d.alvo !== antes.alvo || d.campos !== antes.campos ||
        sinais.janela > s0.janela || sinais.dialogoNativo > s0.dialogoNativo || sinais.download > s0.download || sinais.arquivo > s0.arquivo;
      let efeito = teveEfeito(depois);
      // a resposta pode demorar (internet lenta, a tela que troca só quando os dados chegam): espera mais um pouco
      for (let espera = 0; !efeito && espera < esperaMs; espera += 300) {
        await page.waitForTimeout(300);
        depois = await page.evaluate(estadoDaTela, alvo).catch(() => null);
        efeito = teveEfeito(depois);
      }
      await page.evaluate(() => document.querySelectorAll("[data-robo-clicando]").forEach((e) => e.removeAttribute("data-robo-clicando"))).catch(() => {});
      const urlMudou = !depois || depois.url !== antes.url;
      // o clique deixou algo girando: espera terminar; se passa do prazo, o botão "fica girando"
      if (!urlMudou && (await page.evaluate(contarGiros).catch(() => 0)) > giros0) {
        const t0 = Date.now();
        let gira = true;
        while (gira && Date.now() - t0 < giroMs) {
          await page.waitForTimeout(500);
          gira = (await page.evaluate(contarGiros).catch(() => 0)) > giros0;
        }
        if (gira) {
          const item = { nome: c.nome || "(sem nome)", papel: c.papel, alvo, segundos: Math.round((Date.now() - tClique) / 1000) };
          resultado.girando.push(item);
          await aoGirando?.(item, loc);
        }
      }
      if (!efeito) {
        const item = { nome: c.nome || "(sem nome)", papel: c.papel, alvo };
        resultado.semAcao.push(item);
        await aoSemAcao?.(item, loc);
      }
      if (urlMudou && depois) resultado.navegou.add(depois.url);
      // abriu um menu ("..."): clica em cada item dele, reabrindo o menu a cada vez
      if (depois?.menuAberto && !antes.menuAberto && !c.emMenu) {
        const itens = (await marcar()).filter((x) => x.emMenu && !jaVistos.has(x.chave) && !NUNCA_CLICAR.test(x.nome) && !FORA_DA_VARREDURA.test(x.nome)).slice(0, 12);
        for (const it of itens) {
          if (resultado.cliques >= limite || !dentroDoTeto()) break;
          jaVistos.add(it.chave);
          if (!(await page.locator("[role=menu]").count().catch(() => 0))) {
            await loc.click({ timeout: 2000 }).catch(() => {});
            await page.waitForTimeout(250);
          }
          const doMenu = (await marcar()).find((x) => x.chave === it.chave);
          if (!doMenu) continue;
          const l2 = page.locator(`[data-robo-alvo="${doMenu.alvo}"]`).first();
          const a2 = await page.evaluate(estadoDaTela, doMenu.alvo).catch(() => null);
          const r2 = monitor.estado.requisicoes, b2 = monitor.estado.abortadas, t2 = { ...sinais };
          if (!a2 || !(await l2.click({ timeout: 2000 }).then(() => true).catch(() => false))) { resultado.naoClicaveis++; continue; }
          resultado.cliques++;
          await page.waitForTimeout(450);
          const d2 = await page.evaluate(estadoDaTela, doMenu.alvo).catch(() => null);
          // fechar o menu é o mínimo que um item faz: conta como efeito só se aconteceu mais alguma coisa
          // (o menu que continua aberto e mudou — uma caixa marcada — também é efeito)
          const ef2 = !d2 || d2.url !== a2.url || monitor.estado.requisicoes > r2 || monitor.estado.abortadas > b2 ||
            d2.dialogoAberto || d2.acoes > a2.acoes || d2.rolagem !== a2.rolagem || d2.campos !== a2.campos ||
            sinais.janela > t2.janela || sinais.dialogoNativo > t2.dialogoNativo || sinais.download > t2.download || sinais.arquivo > t2.arquivo ||
            (d2.menuAberto && d2.mut - a2.mut > (ruido > 0 ? ruido * 3 + 5 : 0)) ||
            (d2.mut - a2.mut > (ruido > 0 ? ruido * 3 + 5 : 0) + 40);
          if (!ef2) {
            const item = { nome: `${c.nome || "menu"} › ${it.nome || "(sem nome)"}`, papel: it.papel, alvo: doMenu.alvo };
            resultado.semAcao.push(item);
            await aoSemAcao?.(item, null);
          }
          if (d2 && d2.url !== a2.url) resultado.navegou.add(d2.url);
          await desfazer(page, urlDaRota);
        }
      }
      // abriu uma janela (diálogo): ela tem de fechar com Esc ou com o botão de fechar, sem recarregar a tela
      if (depois?.dialogoAberto && !antes.dialogoAberto && !urlMudou) {
        const problema = await conferirFechamento(page);
        if (problema) {
          const item = { nome: c.nome || "(sem nome)", papel: c.papel, alvo, problema };
          resultado.naoFecha.push(item);
          await aoNaoFecha?.(item);
        }
      }
      const tVolta = Date.now();
      const volta = await desfazer(page, urlDaRota);
      if (DEBUG) console.log(`  [volta] ${volta} ${Date.now() - tVolta} ms (clique inteiro ${Date.now() - tClique} ms)`);
      if (volta === "recarregou") await page.evaluate(SCRIPT_ACOES).catch(() => {});
      await encher(true); // abas e filtros mostram botões novos: entram na frente da fila
    }
  } finally {
    page.context().off("page", aoPopup);
    page.off("dialog", aoDialogo);
    page.off("download", aoDownload);
    page.off("filechooser", aoArquivo);
  }
  return { ...resultado, navegou: [...resultado.navegou] };
}
