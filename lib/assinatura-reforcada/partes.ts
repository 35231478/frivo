/**
 * O TEXTO POR PARTES da assinatura reforçada: o contrato (ou o documento) é dividido por CLÁUSULA e por ANEXO, e a pessoa dá
 * o visto em cada parte. Puro: a tela, o servidor e o PDF leem daqui.
 *
 * As partes juntas são o texto inteiro, sem perder nem repetir uma letra. O que vem antes da primeira cláusula é a parte
 * "Início". Texto sem cláusula nem anexo é uma parte só.
 */

export interface ParteTexto { ordem: number; titulo: string; texto: string }

export const TITULO_INICIO = "Início";
export const TITULO_UNICO = "Texto do documento";
const TITULO_MAX = 90;

/** O que vem depois da palavra para ela nomear a parte: número, ordinal, romano, letra sozinha ou por extenso; ou traço, dois pontos e fim da linha */
const EXTENSO = String.raw`(?:[ÚU]NIC[AO]|PRIMEIR[AO]|SEGUND[AO]|TERCEIR[AO]|QUART[AO]|QUINT[AO]|SEXT[AO]|S[ÉE]TIM[AO]|OITAV[AO]|NON[AO]|D[ÉE]CIM[AO]|VIG[ÉE]SIM[AO]|TRIG[ÉE]SIM[AO])`;
const NUMERO = String.raw`(?:\d+[ªº°]?|[IVXLC]+\b|[A-Z]\b|${EXTENSO}(?:[\s-]+${EXTENSO})?)`;
const MAIUSCULA = new RegExp(String.raw`^\s*(?:CL[ÁA]USULA|ANEXO)(?:\s+(?:N[º°.]\s*)?${NUMERO}|\s*[-–—:.]|\s*$)`);
const MISTA = new RegExp(String.raw`^\s*(?:cl[áa]usula|anexo)\s+(?:n[º°.]\s*)?${NUMERO}`, "i");

/**
 * A linha abre uma cláusula ou um anexo? Em maiúsculas, sempre. "Cláusula 3ª" só no começo de um parágrafo ou sozinha na
 * linha: no meio do texto corrido, é citação ("cláusula 3ª deste contrato").
 */
export function abreParte(linha: string, anterior: string | undefined): boolean {
  if (MAIUSCULA.test(linha)) return true;
  if (!MISTA.test(linha)) return false;
  if (!/^\s*[CA]/.test(linha)) return false;
  return !anterior?.trim() || (linha.trim().length <= TITULO_MAX && !/[.;,]\s*$/.test(linha));
}

/**
 * Onde termina o rótulo da linha que abre a parte: a linha curta inteira; na que segue com o texto da cláusula, até os dois
 * pontos, o ponto ou, sem eles, o nome e o número.
 */
export function fimDoRotulo(linha: string): number {
  const cheia = linha.trimEnd();
  if (cheia.trim().length <= TITULO_MAX) return cheia.length;
  // O primeiro ":" ou ". " depois do número da cláusula (o ponto de "Nº 1." e o de "1.2" não contam)
  const m = /^.{8,}?(?::|\.(?=\s+\S)|\s[-–—]\s(?=\S+\s+[a-zà-ú]))/.exec(cheia.slice(0, TITULO_MAX + 30));
  if (m) return m[0].trimEnd().length;
  const nome = MISTA.exec(cheia) ?? MAIUSCULA.exec(cheia);
  return nome ? nome[0].trimEnd().length : 0;
}

const semPontas = (t: string) => t.trim().replace(/\s+/g, " ").replace(/[\s:.–—-]+$/, "");
const encurtar = (t: string) => (t.length > TITULO_MAX ? `${t.slice(0, TITULO_MAX - 1).trimEnd()}…` : t);

/** O texto dividido. `inteiro`: o nome da parte única, quando não há cláusula nem anexo */
export function partesDoTexto(texto: string, inteiro = TITULO_UNICO): ParteTexto[] {
  const linhas = String(texto ?? "").split(/(?<=\n)/);
  const blocos: { titulos: string[]; texto: string; corpo: boolean }[] = [];
  let atual: (typeof blocos)[number] | null = null;
  linhas.forEach((linha, i) => {
    const cru = linha.replace(/\r?\n$/, "");
    if (abreParte(cru, i ? linhas[i - 1] : undefined)) {
      const fim = fimDoRotulo(cru), titulo = semPontas(cru.slice(0, fim)), corpo = !!cru.slice(fim).trim();
      // O título sem nada embaixo ("ANEXO I", e logo a cláusula dele) segue com a próxima parte
      if (atual && !atual.corpo && atual.titulos.length) { atual.titulos.push(titulo); atual.texto += linha; atual.corpo = corpo; return; }
      atual = { titulos: [titulo], texto: linha, corpo };
      blocos.push(atual);
      return;
    }
    if (!atual) { atual = { titulos: [], texto: "", corpo: false }; blocos.push(atual); }
    atual.texto += linha;
    if (cru.trim()) atual.corpo = true;
  });
  // O espaço em branco antes da primeira cláusula e os títulos soltos no fim não são partes: vão com a vizinha
  if (blocos.length > 1 && !blocos[0].titulos.length && !blocos[0].corpo) { blocos[1].texto = blocos[0].texto + blocos[1].texto; blocos.shift(); }
  const ultimo = blocos[blocos.length - 1];
  if (blocos.length > 1 && ultimo.titulos.length && !ultimo.corpo) { blocos[blocos.length - 2].texto += ultimo.texto; blocos.pop(); }
  if (blocos.length === 1 && !blocos[0].titulos.length) return [{ ordem: 1, titulo: inteiro, texto: blocos[0].texto }];
  return blocos.map((b, i) => {
    const [primeiro, ...outros] = b.titulos;
    const titulo = !primeiro ? TITULO_INICIO : outros.length === 1 ? `${primeiro} · ${outros[0]}` : b.titulos[b.titulos.length - 1];
    return { ordem: i + 1, titulo: encurtar(titulo), texto: b.texto };
  });
}

/** A linha toda em maiúsculas ("CONTRATO DE TRABALHO", "DAS PARTES"), sem pontuação de frase no fim: um título */
export function ehTituloEmMaiusculas(linha: string): boolean {
  const t = linha.trim();
  if (t.length < 4 || t.length > 120 || /[.;,]$/.test(t)) return false;
  return (t.match(/\p{Lu}/gu)?.length ?? 0) >= 4 && !/\p{Ll}/u.test(t);
}

/** Quantas letras do começo da linha saem em negrito no PDF: a linha inteira do título ou o rótulo da cláusula. 0 = nenhuma */
export function negritoDaLinha(linha: string, anterior: string | undefined): number {
  if (abreParte(linha, anterior)) return fimDoRotulo(linha);
  return ehTituloEmMaiusculas(linha) ? linha.trimEnd().length : 0;
}
