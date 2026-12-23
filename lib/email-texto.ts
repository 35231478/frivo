/**
 * O corpo do modelo de e-mail em TEXTO COMUM (22/12/2026, como no Conta Azul): a pessoa escreve texto, e o Frivo guarda
 * o HTML que o envio já usa (lib/email.ts não muda). Puro: serve à tela, ao servidor e aos testes.
 *
 *  - `htmlParaTexto`: o corpo gravado como texto, um parágrafo por bloco (linha em branco entre eles) e cada <br> uma
 *    quebra. O que o texto não mostra (link, imagem, tabela, lista, código) entra em `perdas`: com perda, a tela mantém
 *    o modelo antigo e avisa.
 *  - `textoParaHtml`: o caminho de volta, a partir do corpo de antes (`base`). Texto igual devolve o `base` letra por
 *    letra; o parágrafo que não mudou volta com o HTML dele; o que mudou guarda o estilo do parágrafo (letra pequena,
 *    caixa) e o negrito dos trechos que continuam nele. Assim, trocar uma palavra não desfaz o resto do modelo.
 */
import { VARIAVEIS_HTML, escaparHtml } from "@/lib/email-templates";

export interface TextoDoModelo {
  texto: string;
  /** O que o texto comum não mostra, dito para a tela ("link", "imagem"…). Vazio: conversão sem perda */
  perdas: string[];
}

/** O limite do corpo escrito na tela (o do Conta Azul) */
export const CORPO_EMAIL_MAX = 1000;
/** O modelo que já passava do limite continua podendo ser salvo no tamanho que tinha */
export const limiteDoCorpo = (textoInicial: string) => Math.max(CORPO_EMAIL_MAX, textoInicial.length);

const BLOCOS = new Set(["p", "div", "h1", "h2", "h3", "h4", "h5", "h6"]);
const TRECHOS = new Set(["strong", "b", "em", "i", "u", "span", "small"]);
const PERDA_DA_TAG: Record<string, string> = {
  a: "link", img: "imagem", ul: "lista", ol: "lista", li: "lista", hr: "linha divisória",
  table: "tabela", tbody: "tabela", thead: "tabela", tfoot: "tabela", tr: "tabela", td: "tabela", th: "tabela",
};
const OUTRA_PERDA = "formatação em código";

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", ndash: "–", mdash: "—", middot: "·", rsaquo: "›", hellip: "…", ordm: "º", ordf: "ª" };
/** As entidades viram letra; a que não é conhecida fica como está e conta como perda */
function lerEntidades(s: string, perdas: Set<string>): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (todo, e: string) => {
    if (e[0] === "#") {
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      if (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)) return String.fromCodePoint(n);
    } else if (ENTIDADES[e] !== undefined) return ENTIDADES[e];
    perdas.add(OUTRA_PERDA);
    return todo;
  });
}

/** Um trecho com formatação dentro do parágrafo (negrito…): o texto dele e o HTML como veio */
interface Trecho { texto: string; html: string; vez: number }
interface Bloco { abre: string; fecha: string; html: string; texto: string; trechos: Trecho[] }

const PECA = /<!--[\s\S]*?-->|<\/?([a-z][a-z0-9]*)\b(?:"[^"]*"|'[^']*'|[^"'>])*>|<|[^<]+/gi;
/** Espaços e quebras do código do HTML não aparecem no e-mail: viram um espaço só (o espaço fixo fica) */
const juntarEspacos = (s: string) => s.replace(/[ \t\r\n\f]+/g, " ");
const vezesAntes = (texto: string, trecho: string, ate: number) => {
  let n = 0;
  for (let i = texto.indexOf(trecho); i !== -1 && i < ate; i = texto.indexOf(trecho, i + 1)) n++;
  return n;
};
const limparLinhas = (s: string) => s.replace(/ *\n */g, "\n").replace(/^ +| +$/g, "");

/** O corpo em parágrafos, na ordem. O que está fora de <p> é um parágrafo sem abertura */
function lerBlocos(html: string, perdas: Set<string>): Bloco[] {
  const blocos: Bloco[] = [];
  let abre = "", fecha = "", dentro = "", texto = "", tagDoBloco: string | null = null;
  let pilha: string[] = [], inicioTrecho: { html: number; texto: number } | null = null;
  let trechos: { ini: number; texto: string; html: string }[] = [];

  const encerrar = () => {
    if (pilha.length) perdas.add(OUTRA_PERDA);
    // Um parágrafo só com <br> é a linha em branco; o <br> do fim não aparece no e-mail
    const t = limparLinhas(texto).replace(/\n$/, "");
    if (tagDoBloco || t || dentro.trim()) {
      blocos.push({ abre, fecha, html: `${abre}${dentro}${fecha}`, texto: t,
        trechos: trechos.map((x) => ({ texto: limparLinhas(x.texto), html: x.html, vez: vezesAntes(texto, x.texto, x.ini) })).filter((x) => x.texto) });
    }
    abre = fecha = dentro = texto = ""; tagDoBloco = null; pilha = []; inicioTrecho = null; trechos = [];
  };

  for (const m of html.matchAll(PECA)) {
    const peca = m[0], tag = m[1]?.toLowerCase();
    if (!tag) {
      if (peca.startsWith("<")) { perdas.add(OUTRA_PERDA); if (peca === "<") { dentro += peca; texto += peca; } continue; }
      let t = lerEntidades(juntarEspacos(peca), perdas);
      if (!texto || /[ \n]$/.test(texto)) t = t.replace(/^ /, "");
      dentro += peca; texto += t;
      continue;
    }
    const fechando = peca.startsWith("</");
    if (tag === "br") { dentro += peca; texto = `${texto.replace(/ $/, "")}\n`; continue; }
    if (BLOCOS.has(tag)) {
      if (!fechando) {
        // Bloco dentro de bloco: a estrutura não cabe em parágrafos soltos
        if (tagDoBloco) perdas.add(OUTRA_PERDA);
        encerrar();
        abre = peca; fecha = `</${tag}>`; tagDoBloco = tag;
      } else {
        if (tagDoBloco !== tag) perdas.add(OUTRA_PERDA);
        encerrar();
      }
      continue;
    }
    if (TRECHOS.has(tag)) {
      if (!fechando) {
        if (!pilha.length) inicioTrecho = { html: dentro.length, texto: texto.length };
        pilha.push(tag); dentro += peca;
      } else {
        dentro += peca;
        if (pilha.pop() !== tag) perdas.add(OUTRA_PERDA);
        if (!pilha.length && inicioTrecho) {
          trechos.push({ ini: inicioTrecho.texto, texto: texto.slice(inicioTrecho.texto), html: dentro.slice(inicioTrecho.html) });
          inicioTrecho = null;
        }
      }
      continue;
    }
    perdas.add(PERDA_DA_TAG[tag] ?? OUTRA_PERDA);
    dentro += peca;
    // Só para ler (o modelo com perda não é regravado sozinho): cada linha e item em uma linha
    if (["tr", "li", "table", "ul", "ol", "hr"].includes(tag) && texto && !texto.endsWith("\n")) texto += "\n";
    else if ((tag === "td" || tag === "th") && fechando) texto += " ";
  }
  encerrar();
  return blocos;
}

const juntar = (blocos: { texto: string }[]) => blocos.map((b) => b.texto).join("\n\n").replace(/^\n+|\s+$/g, "");

/** O corpo gravado em texto comum, e o que o texto não mostra */
export function htmlParaTexto(html: string): TextoDoModelo {
  const perdas = new Set<string>();
  const texto = juntar(lerBlocos(html, perdas));
  return { texto, perdas: [...perdas] };
}

/* ───────── de volta ───────── */

const comQuebras = (s: string) => escaparHtml(s).replace(/\n/g, "<br>");

/** Um parágrafo em HTML, com o negrito dos trechos do parágrafo de antes que continuam no texto */
function comTrechos(texto: string, trechos: Trecho[]): string {
  let feito = 0, html = "";
  for (const t of trechos) {
    let i = -1;
    // A mesma vez em que o trecho aparecia; se agora aparece menos, a última
    for (let n = 0, de = texto.indexOf(t.texto); de !== -1 && n <= t.vez; n++, de = texto.indexOf(t.texto, de + 1)) i = de;
    if (i < feito) continue;
    html += comQuebras(texto.slice(feito, i)) + t.html;
    feito = i + t.texto.length;
  }
  return html + comQuebras(texto.slice(feito));
}

/** O bloco que o sistema monta (o Pix, a lista de pendências) sai sozinho, fora do parágrafo */
const CAMPO_BLOCO = new RegExp(`(\\{\\{\\s*(?:${[...VARIAVEIS_HTML].join("|")})\\s*\\}\\})`, "i");

function montarParagrafo(texto: string, antes: Bloco | null): string {
  const partes = texto.split(CAMPO_BLOCO);
  const abre = antes?.abre || "<p>", fecha = antes?.fecha || "</p>";
  if (partes.length === 1) return texto ? `${abre}${comTrechos(texto, antes?.trechos ?? [])}${fecha}` : "<p><br></p>";
  return partes.map((parte, i) => {
    if (i % 2) return parte;
    const t = parte.trim();
    return t ? `${abre}${comTrechos(t, antes?.trechos ?? [])}${fecha}` : "";
  }).join("");
}

const palavras = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? []);
/** Quanto dois parágrafos têm em comum (0 a 1) */
function semelhanca(a: string, b: string): number {
  const x = palavras(a), y = palavras(b);
  if (!x.size || !y.size) return 0;
  let n = 0;
  for (const p of x) if (y.has(p)) n++;
  return (2 * n) / (x.size + y.size);
}
/** Abaixo disso, o parágrafo é outro: não herda o estilo */
const MESMO_PARAGRAFO = 0.4;

/** Os parágrafos iguais, na ordem (a maior sequência em comum): pares [novo, antigo] */
function iguais(novos: string[], antigos: string[]): [number, number][] {
  const c = Array.from({ length: novos.length + 1 }, () => new Array<number>(antigos.length + 1).fill(0));
  for (let i = novos.length - 1; i >= 0; i--) for (let j = antigos.length - 1; j >= 0; j--) {
    c[i][j] = novos[i] === antigos[j] ? c[i + 1][j + 1] + 1 : Math.max(c[i + 1][j], c[i][j + 1]);
  }
  const pares: [number, number][] = [];
  for (let i = 0, j = 0; i < novos.length && j < antigos.length;) {
    if (novos[i] === antigos[j]) pares.push([i++, j++]);
    else if (c[i + 1][j] >= c[i][j + 1]) i++;
    else j++;
  }
  return pares;
}

/** O texto da tela em HTML para gravar. `base`: o corpo de onde o texto saiu (o do modelo ou o padrão) */
export function textoParaHtml(texto: string, base = ""): string {
  const limpo = texto.replace(/\r\n?/g, "\n").replace(/^\n+|\s+$/g, "");
  if (base && limpo === htmlParaTexto(base).texto) return base;
  const antigos = lerBlocos(base, new Set());
  const novos = limpo.split("\n\n");
  const igual = new Map(iguais(novos, antigos.map((b) => b.texto)));
  const livres = new Set(antigos.map((_, i) => i).filter((i) => ![...igual.values()].includes(i)));
  return novos.map((t, i) => {
    const j = igual.get(i);
    if (j !== undefined) return antigos[j].html;
    let melhor: number | null = null, nota = MESMO_PARAGRAFO;
    for (const l of livres) { const s = semelhanca(t, antigos[l].texto); if (s > nota) { nota = s; melhor = l; } }
    if (melhor !== null) livres.delete(melhor);
    return montarParagrafo(t, melhor === null ? null : antigos[melhor]);
  }).join("");
}

/** Dá para editar este corpo como texto, sem perder nada? */
export const conversaoSemPerda = (html: string) => htmlParaTexto(html).perdas.length === 0;

/** "link", "link e tabela", "link, tabela e imagem" */
export const listarPerdas = (perdas: string[]) => (perdas.length < 2 ? perdas.join("") : `${perdas.slice(0, -1).join(", ")} e ${perdas[perdas.length - 1]}`);
