/**
 * O que sobrou da antiga Relação de contas a receber em PDF (a lista filtrada): a Relação agora é a do CA, uma tela só
 * das duas listas (lib/financeiro/relacao-contas.ts). Ficam:
 *  - o FILTRO em texto (período e cada filtro ligado, com os nomes, não os ids): vai na impressão da lista (Imprimir);
 *  - o TEXTO que a fonte padrão do PDF escreve (WinAnsi) e o corte do que não cabe na coluna: o PDF da Relação usa.
 */
import { DIAS_SEM_AVISO, AVISO_PENDENTE } from "@/lib/financeiro-status";
import { BOLETO_PROBLEMA } from "@/lib/financeiro/boleto-problema";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";
import { ROTULO_CARD_RECEBER, ROTULO_ORIGEM_FILTRO, ROTULO_SITUACAO_FILTRO, contasDoFiltro, type OrigemFiltro } from "@/lib/financeiro/lista-receber";
import { ROTULO_PREVISTO_DO_FLUXO } from "@/lib/financeiro/fluxo-mensal";
import { nomesDeCategorias, nomesDeCentros } from "@/lib/financeiro/categoria";
import { formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";

type SP = Record<string, string | undefined>;

/* ───────── O filtro em texto ───────── */

export interface NomesDoFiltro {
  clientes?: readonly { id: string; nome: string }[];
  categorias?: readonly { id: string; nome: string }[];
  centros?: readonly { id: string; nome: string; codigo?: string | null }[];
  contas?: readonly { id: string; nome: string }[];
}

/** "2026-11-05" → "05/11/2026" (sem fuso: é o texto da URL) */
export const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
export function faixaDatas(de?: string, ate?: string): string | null {
  if (de && ate) return `${dataBr(de)} a ${dataBr(ate)}`;
  if (de) return `a partir de ${dataBr(de)}`;
  if (ate) return `até ${dataBr(ate)}`;
  return null;
}
export const nomeDe = (lista: readonly { id: string; nome: string }[] | undefined, id: string, faltando: string) => lista?.find((x) => x.id === id)?.nome ?? faltando;

/**
 * O filtro aplicado, uma linha por filtro, na ordem da tela: período (vencimento), a parte da faixa escolhida, a
 * pesquisa, a Conta e os de "Mais filtros". Os nomes vêm do cadastro (o id que não é da empresa não mostra nada dela).
 */
export function textoDoFiltroReceber(sp: SP, periodoRotulo: string, nomes: NomesDoFiltro = {}): string[] {
  const out = [`Vencimento: ${periodoRotulo}`];
  const card = ROTULO_CARD_RECEBER[sp.card ?? ""];
  if (card) out.push(`Resumo: ${card}`);
  const q = (sp.q ?? "").trim();
  if (q) out.push(`Pesquisa: "${q}"`);
  const contas = contasDoFiltro(sp.contas);
  if (contas) {
    out.push(`Conta: ${contas.length ? contas.map((id) => (id === CONTA_EM_BRANCO ? "(Em branco)" : nomeDe(nomes.contas, id, "(conta não encontrada)"))).join(", ") : "nenhuma"}`);
  }
  if (sp.clienteId) out.push(`Cliente: ${nomeDe(nomes.clientes, sp.clienteId, "(cliente não encontrado)")}`);
  if (sp.categoria) out.push(`Categoria: ${nomesDeCategorias(sp.categoria, nomes.categorias ?? []) ?? "(categoria não encontrada)"}`);
  if (sp.centro) out.push(`Centro de custo: ${nomesDeCentros(sp.centro, nomes.centros ?? []) ?? "(centro não encontrado)"}`);
  const lanc = faixaDatas(sp.lancDe, sp.lancAte);
  if (lanc) out.push(`Data do lançamento: ${lanc}`);
  if (sp.forma) out.push(`Forma de recebimento: ${LABELS_FORMA_PAGAMENTO[sp.forma] ?? sp.forma}`);
  if (sp.fatura === "1") out.push("Só faturas");
  const origem = ROTULO_ORIGEM_FILTRO[sp.origem as OrigemFiltro];
  if (origem) out.push(`Origem do lançamento: ${origem}`);
  if (sp.previsto === "1") out.push(ROTULO_PREVISTO_DO_FLUXO);
  const prev = faixaDatas(sp.prevDe, sp.prevAte);
  if (prev) out.push(`Previsão de recebimento: ${prev}`);
  const rec = faixaDatas(sp.recDe, sp.recAte);
  if (rec) out.push(`Recebimento: ${rec}`);
  if (sp.recorrencia === "SIM" || sp.recorrencia === "NAO") out.push(`Recorrência: ${sp.recorrencia === "SIM" ? "Sim" : "Não"}`);
  const situacoes = (sp.status ?? "").split(",").filter((s) => ROTULO_SITUACAO_FILTRO[s]);
  if (situacoes.length) out.push(`Situação: ${situacoes.map((s) => ROTULO_SITUACAO_FILTRO[s]).join(", ")}`);
  const valorMin = sp.valorMin ? Number(sp.valorMin) : NaN, valorMax = sp.valorMax ? Number(sp.valorMax) : NaN;
  if (!Number.isNaN(valorMin) || !Number.isNaN(valorMax)) {
    // O Intl separa o "R$" com espaço sem quebra: no texto, espaço comum
    const moeda = (v: number) => formatarMoeda(v).replace(/\s/g, " ");
    out.push(`Valor da parcela: ${[!Number.isNaN(valorMin) && `de ${moeda(valorMin)}`, !Number.isNaN(valorMax) && `até ${moeda(valorMax)}`].filter(Boolean).join(" ")}`);
  }
  const cad = faixaDatas(sp.cadDe, sp.cadAte);
  if (cad) out.push(`Data de cadastro: ${cad}`);
  // O de/até antigo do vencimento (links de outras telas): soma ao período
  const venc = faixaDatas(sp.vencDe, sp.vencAte);
  if (venc) out.push(`Vencimento (de/até): ${venc}`);
  if (sp.aviso === AVISO_PENDENTE) out.push(`Aviso ao cliente: vencidas há mais de ${DIAS_SEM_AVISO} dias, sem aviso`);
  if (sp.boleto === BOLETO_PROBLEMA) out.push("Boleto: com problema");
  if ((sp.cancelados === "1" || sp.inativos === "1") && !situacoes.includes("CANCELADO")) out.push("Com as canceladas");
  return out;
}

/* ───────── O texto do PDF ───────── */

/**
 * O que as fontes padrão do PDF (Helvetica, codificação WinAnsi) escrevem: o ASCII, o Latin-1 (todo o português) e
 * estes, da faixa 0x80–0x9F. Fora disso o pdf-lib se recusa a gravar o texto (e o PDF inteiro não sai).
 */
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const escreveWinAnsi = (ch: string) => {
  const n = ch.codePointAt(0)!;
  return (n >= 0x20 && n <= 0x7e) || (n >= 0xa0 && n <= 0xff) || WIN_ANSI_EXTRA.includes(ch);
};
/** Trocas por um equivalente simples (o resto do que a fonte não escreve sai) */
const TROCAS: Record<string, string> = {
  "—": "-", "–": "-", "‑": "-", "−": "-", "‒": "-", "―": "-",
  "“": '"', "”": '"', "„": '"', "«": '"', "»": '"', "‘": "'", "’": "'", "‚": "'", "′": "'", "″": '"',
  "…": "...", "→": "->", "←": "<-", "⇒": "=>", "↔": "<->", "≤": "<=", "≥": ">=", "≠": "<>",
  "\u00a0": " ", "\u202f": " ", "\u2009": " ", "\t": " ", "\n": " ", "\r": " ", "✓": "", "✔": "", "ⓘ": "",
};

/**
 * O texto pronto para a fonte padrão do PDF: compõe os acentos (NFC), troca traço longo, aspas curvas, reticências e
 * setas por equivalentes simples, tira a marca de letra que não existe no WinAnsi ("ő" → "o") e some com o resto
 * (emoji, símbolos). Espaços repetidos viram um.
 */
export function paraWinAnsi(texto: unknown): string {
  let out = "";
  for (const ch of String(texto ?? "").normalize("NFC")) {
    const t = TROCAS[ch] ?? ch;
    for (const c of t) {
      if (escreveWinAnsi(c)) { out += c; continue; }
      const base = c.normalize("NFD").replace(/\p{M}/gu, "");
      if (base && [...base].every(escreveWinAnsi)) out += base;
    }
  }
  return out.replace(/ {2,}/g, " ").trim();
}

/**
 * Uma linha só, cortada com "..." se não couber em `largura` (medida pela fonte: `medir` dá a largura do texto). Quando
 * nem "..." cabe, vazio.
 */
export function cortarTexto(texto: string, largura: number, medir: (t: string) => number): string {
  if (medir(texto) <= largura) return texto;
  const RETIC = "...";
  if (medir(RETIC) > largura) return "";
  // A maior parte do começo que cabe com as reticências (busca binária: a largura cresce com o tamanho)
  let lo = 0, hi = texto.length;
  while (lo < hi) {
    const meio = Math.ceil((lo + hi) / 2);
    if (medir(texto.slice(0, meio).trimEnd() + RETIC) <= largura) lo = meio; else hi = meio - 1;
  }
  return texto.slice(0, lo).trimEnd() + RETIC;
}
