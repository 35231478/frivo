import { APERTOS, MINIMO_QUE_CEDE, MINIMO_ULTIMA } from "@/lib/pdf/folhas";

/**
 * A ÚLTIMA FOLHA na impressão do navegador, com a mesma regra dos PDFs do servidor (lib/pdf/folhas.ts): com menos de um
 * terço de conteúdo, os espaços entre os blocos apertam (nunca a letra) até o documento caber numa folha a menos; se nem
 * assim couber, o bloco que desce leva outro junto.
 *
 * O navegador não diz quantas folhas vai imprimir. Uma cópia do documento, num quadro escondido do tamanho da folha e com
 * as regras de impressão ligadas, é repartida em colunas da altura da folha: cada coluna é uma folha.
 */

/** A área útil da folha A4 com a margem de 1,5 cm (`EstiloFolha`), em px */
export const FOLHA_PX = { largura: (18 / 2.54) * 96, altura: (26.7 / 2.54) * 96 } as const;
/**
 * O orçamento tem a própria folha (components/orcamento/folha-orcamento.tsx): 12 mm dos lados, 22 mm em cima por causa do
 * cabeçalho curto e 15 mm embaixo. A primeira folha do documento começa 12 mm mais alto.
 */
const mm = (v: number) => (v / 25.4) * 96;
interface Folha { largura: number; altura: number; recuo: number }
const FOLHA_COMUM: Folha = { ...FOLHA_PX, recuo: 0 };
export const FOLHA_ORCAMENTO: Folha = { largura: mm(186), altura: mm(260), recuo: mm(12) };
/** A folha inteira: é por ela, e não pela área útil, que a impressão resolve os `sm:` e `md:` */
const PAPEL_PX = { largura: (21 / 2.54) * 96, altura: (29.7 / 2.54) * 96 };
/** O documento medido (`data-folhas`), o aperto dele e o bloco que começa folha nova */
const DOCUMENTO = "[data-folhas]", NOVA = "data-folha-nova", MARCA = "data-folhas-ponto", REPETIDO = "data-folhas-cabecalho";
/** Sem as folhas de estilo ou as fontes até aqui, o documento sai com os espaços normais */
/** As fotos começam em folha própria: a última folha a ajustar é a das condições e da assinatura, antes delas */
const FORA = "data-fora-da-medida";
const ESPERA_MS = 4000, MAX_PONTOS = 40;

const PASSOS: Record<string, readonly string[]> = {
  py: ["padding-top", "padding-bottom"], pt: ["padding-top"], pb: ["padding-bottom"],
  my: ["margin-top", "margin-bottom"], mt: ["margin-top"], mb: ["margin-bottom"],
};
/** Os espaços entre blocos que os documentos usam na impressão (a classe do Tailwind, com o `print:`) */
const CLASSES = ["py-3", "py-3.5", "py-4", "pt-3", "pt-3.5", "pb-3", "pb-3.5", "my-3.5", "mt-3", "mt-3.5", "mt-4", "mb-1", "mb-1.5"];
/** Os que são iguais na tela e no papel */
const COMUNS = ["mt-2", "mt-2.5", "py-3"];
/** Entre os campos de um quadro, nas grades */
const GRADES = [1, 1.5, 2, 3, 4];
const nome = (classe: string) => classe.replace(/[.:]/g, "\\$&");

/** As regras do aperto: só na impressão, só no documento marcado. O lugar de assinar encolhe até 70% */
export const CSS_APERTO = `
@media print {
  [${NOVA}] { break-before: page; }
${[...COMUNS, ...CLASSES.map((c) => `print:${c}`)].map((c) => { const [p, n] = c.replace("print:", "").split("-"); return `  [data-aperto] .${nome(c)} { ${PASSOS[p].map((x) => `${x}: calc(${Number(n) * 0.25}rem * var(--aperto))`).join("; ")}; }`; }).join("\n")}
${GRADES.map((n) => `  [data-aperto] .${nome(`gap-y-${n}`)} { row-gap: calc(${n * 0.25}rem * var(--aperto)); }`).join("\n")}
  [data-aperto] .${nome("print:space-y-4")} > :not([hidden]) ~ :not([hidden]) { margin-top: calc(1rem * var(--aperto)); }
  [data-aperto] .${nome("print:pt-12")} { padding-top: calc(3rem * max(var(--aperto), 0.7)); }
  [data-aperto] .${nome("print:mt-10")} { margin-top: calc(2.5rem * max(var(--aperto), 0.7)); }
}`;

interface Medida { folhas: number; ultima: number; penultima: number }

function apertar(el: HTMLElement, aperto: number | null) {
  if (aperto === null) { el.removeAttribute("data-aperto"); el.style.removeProperty("--aperto"); return; }
  el.setAttribute("data-aperto", String(Math.round(aperto * 100)));
  el.style.setProperty("--aperto", String(aperto));
}

/** No quadro, o que vale só na impressão passa a valer, e o que vale só na tela deixa de valer */
function ligarImpressao(regras: CSSRuleList) {
  for (const r of Array.from(regras)) {
    const m = (r as CSSMediaRule).media, texto = m?.mediaText ?? "";
    if (/\bnot print\b|\bscreen\b/.test(texto)) m.mediaText = "not all";
    else if (/\bprint\b/.test(texto)) m.mediaText = texto.replace(/\bonly print\b|\bprint\b/g, "all");
    const dentro = (r as CSSGroupingRule).cssRules;
    if (dentro?.length) ligarImpressao(dentro);
  }
}

async function abrirQuadro(): Promise<{ doc: Document; fechar: () => void }> {
  const quadro = document.createElement("iframe");
  quadro.setAttribute("aria-hidden", "true"); quadro.tabIndex = -1; quadro.className = "print-hide";
  quadro.style.cssText = `position:fixed;left:-10000px;top:0;width:${PAPEL_PX.largura}px;height:${PAPEL_PX.altura}px;border:0;visibility:hidden`;
  document.body.appendChild(quadro);
  const fechar = () => quadro.remove();
  try {
    const doc = quadro.contentDocument!;
    doc.open(); doc.write("<!doctype html><html><head></head><body></body></html>"); doc.close();
    for (const de of ["documentElement", "body"] as const) for (const a of Array.from(document[de].attributes)) doc[de].setAttribute(a.name, a.value);
    const espera: Promise<unknown>[] = [];
    for (const el of Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))) {
      const copia = doc.importNode(el, true) as HTMLElement;
      if (el.tagName === "LINK") espera.push(new Promise((ok, erro) => { copia.addEventListener("load", ok, { once: true }); copia.addEventListener("error", erro, { once: true }); }));
      doc.head.appendChild(copia);
    }
    const limite = new Promise((_, erro) => setTimeout(() => erro(new Error("tempo")), ESPERA_MS));
    await Promise.race([Promise.all(espera), limite]);
    for (const folha of Array.from(doc.styleSheets)) { try { ligarImpressao(folha.cssRules); } catch { /* folha de outro endereço: não é do documento */ } }
    const extra = doc.createElement("style");
    extra.textContent = `html,body{margin:0!important;padding:0!important;height:auto!important;overflow:visible!important}
      #folhas{width:var(--folha-l);height:var(--folha-a);columns:auto var(--folha-l);column-gap:0;column-fill:auto}
      #folhas>*{margin:0!important} #folhas>[data-recuo]{margin-top:var(--folha-recuo)!important} [${FORA}]{display:none!important} [${NOVA}],[${REPETIDO}]{break-before:column!important} [${REPETIDO}]+[${NOVA}]{break-before:auto!important}`;
    doc.head.appendChild(extra);
    return { doc, fechar };
  } catch (e) { fechar(); throw e; }
}

const partes = (el: Element) => Array.from(el.getClientRects()).filter((r) => r.width > 0);
const folhaDe = (r: DOMRect, f: Folha) => Math.round(r.left / f.largura);

/** Na impressão, o cabeçalho da tabela se repete em cada folha; nas colunas, não: entra uma cópia dele onde a folha vira */
function repetirCabecalhos(copia: HTMLElement, f: Folha) {
  copia.querySelectorAll(`[${REPETIDO}]`).forEach((x) => x.remove());
  copia.querySelectorAll("table").forEach((tabela) => {
    const cabecalho = tabela.tHead?.rows[0];
    if (!cabecalho) return;
    let anterior: number | null = null;
    for (const linha of Array.from(tabela.tBodies).flatMap((b) => Array.from(b.rows))) {
      const rs = partes(linha);
      if (!rs.length) continue;
      if (anterior !== null && folhaDe(rs[0], f) > anterior) {
        const de = cabecalho.cloneNode(true) as HTMLElement; de.setAttribute(REPETIDO, "");
        linha.before(de);
      }
      anterior = folhaDe(partes(linha).at(-1)!, f);
    }
  });
}

/** Até onde vai o que está escrito em cada folha: o fim do último texto ou imagem */
function medir(copia: HTMLElement, f: Folha): Medida {
  repetirCabecalhos(copia, f);
  const fins: number[] = [], altura = f.altura;
  const marcar = (rs: Iterable<DOMRect>) => { for (const r of rs) if (r.width && r.height) { const i = Math.floor((r.left + r.width / 2) / f.largura); fins[i] = Math.max(fins[i] ?? 0, r.bottom); } };
  const doc = copia.ownerDocument, faixa = doc.createRange(), textos = doc.createTreeWalker(copia, 4 /* SHOW_TEXT */);
  while (textos.nextNode()) if (textos.currentNode.nodeValue?.trim()) { faixa.selectNodeContents(textos.currentNode); marcar(Array.from(faixa.getClientRects())); }
  copia.querySelectorAll("img, svg").forEach((i) => marcar(partes(i)));
  const n = fins.length;
  return { folhas: n, ultima: (fins[n - 1] ?? 0) / altura, penultima: n > 1 ? (fins[n - 2] ?? 0) / altura : 0 };
}

/** Os lugares da penúltima folha em que o documento pode quebrar antes: começo de seção ou de linha de tabela */
function pontos(copia: HTMLElement, m: Medida, f: Folha): Element[] {
  const visao = copia.ownerDocument.defaultView!;
  const evita = (el: Element | null, qual: "breakBefore" | "breakAfter" | "breakInside") => !!el && visao.getComputedStyle(el)[qual].startsWith("avoid");
  return Array.from(copia.querySelectorAll("section, article, table, tbody > tr, p, dl, ul, li, .orc-condicoes > dt, [data-bloco]")).filter((el) => {
    const r = partes(el)[0];
    // Entre uma condição e outra pode quebrar; no meio dela (duas parcelas, duas normas), não
    if (!r || el.closest(".orc-condicoes > dd") || el.hasAttribute(REPETIDO) || folhaDe(r, f) !== m.folhas - 2) return false;
    const y = r.top / f.altura;
    if (y < MINIMO_QUE_CEDE) return false;
    for (let p: Element | null = el; p && p !== copia; p = p.parentElement) {
      if (evita(p, "breakBefore") || evita(p.previousElementSibling, "breakAfter")) return false;
      if (p.parentElement !== copia && evita(p.parentElement, "breakInside")) return false;
      // Quem é o primeiro da seção (ou da tabela) desce com ela, e não sozinho; o fecho da tabela fica com a última linha
      if (p.previousElementSibling && !/^(THEAD|COLGROUP|CAPTION)$/.test(p.previousElementSibling.tagName)) return !el.hasAttribute("data-fecho-tabela");
      if (p.parentElement !== copia) return false;
    }
    return false;
  }).slice(-MAX_PONTOS).reverse();
}

async function ajustar(original: HTMLElement, doc: Document, primeiro: boolean) {
  const f = original.getAttribute("data-folhas") === "orcamento" ? FOLHA_ORCAMENTO : FOLHA_COMUM;
  // Os pontos da cópia são achados no original pela ordem
  const todos = Array.from(original.querySelectorAll("*"));
  const copia = doc.importNode(original, true);
  copia.querySelectorAll("*").forEach((el, i) => el.setAttribute(MARCA, String(i)));
  copia.querySelectorAll("img").forEach((i) => { i.loading = "eager"; });
  copia.querySelectorAll("script, iframe").forEach((x) => x.replaceWith(doc.createElement("i")));
  const folhas = doc.createElement("div"); folhas.id = "folhas"; folhas.appendChild(copia);
  folhas.style.cssText = `--folha-l:${f.largura}px;--folha-a:${f.altura}px;--folha-recuo:-${f.recuo}px`;
  // Na impressão de vários, só o primeiro documento tem a primeira folha mais alta (o ":first" do navegador)
  if (f.recuo && primeiro) copia.setAttribute("data-recuo", "");
  doc.body.replaceChildren(folhas);
  // O texto já disposto: é o que faz o quadro pedir as fontes; sem isso, a espera acaba antes de elas chegarem
  copia.getBoundingClientRect();
  await Promise.race([
    Promise.all([doc.fonts?.ready, ...Array.from(copia.querySelectorAll("img")).map((i) => i.decode().catch(() => undefined))]),
    new Promise((ok) => setTimeout(ok, ESPERA_MS)),
  ]);

  const normal = medir(copia, f);
  if (normal.folhas < 2 || normal.ultima >= MINIMO_ULTIMA) return;
  const cabe = (a: number) => { apertar(copia, a); return medir(copia, f).folhas < normal.folhas; };
  if (cabe(APERTOS[APERTOS.length - 1])) { apertar(original, APERTOS.find(cabe) ?? null); return; }
  apertar(copia, null);
  // Do que leva menos conteúdo ao que leva mais: para no primeiro que chega ao terço; sem nenhum, fica o que mais aproxima
  let melhor: { el: Element; ultima: number } | null = null;
  for (const el of pontos(copia, normal, f)) {
    el.setAttribute(NOVA, "");
    const m = medir(copia, f);
    if (m.folhas === normal.folhas && m.ultima > (melhor?.ultima ?? normal.ultima)) melhor = { el, ultima: m.ultima };
    el.removeAttribute(NOVA);
    if (melhor && melhor.ultima >= MINIMO_ULTIMA) break;
  }
  if (melhor) todos[Number(melhor.el.getAttribute(MARCA))]?.setAttribute(NOVA, "");
}

let andamento: Promise<void> | null = null;

/** Ajusta todos os documentos da página, uma vez. Sem conseguir medir, eles saem com os espaços normais */
export function ajustarFolhas(): Promise<void> {
  andamento ??= (async () => {
    const documentos = Array.from(document.querySelectorAll<HTMLElement>(DOCUMENTO));
    if (!documentos.length) return;
    try {
      const { doc, fechar } = await abrirQuadro();
      try { for (const [i, d] of documentos.entries()) await ajustar(d, doc, i === 0); } finally { fechar(); }
    } catch { /* espaços normais */ }
  })();
  return andamento;
}
