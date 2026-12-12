/**
 * RELAÇÃO DE CONTAS A RECEBER (docs/contas-receber/proposta.md, Parte 4; PR 8): as regras puras, sem Prisma e sem PDF.
 *  - o FILTRO em texto (período e cada filtro ligado, com os nomes, não os ids): vai no cabeçalho do PDF e na impressão;
 *  - o MODELO do relatório: a lista filtrada agrupada por vencimento (do mais antigo ao mais novo; "Sem vencimento" no
 *    fim), com subtotal por grupo e total geral, em centavos; valores e situação pelas mesmas funções da lista;
 *  - o TEXTO que a fonte padrão do PDF escreve (WinAnsi) e o corte do que não cabe na coluna;
 *  - a PAGINAÇÃO: o que vai em cada folha (o cabeçalho do grupo nunca fica sozinho no pé da folha; o grupo que continua
 *    na folha seguinte repete o cabeçalho, "(continuação)").
 * O desenho (pdf-lib) fica em relacao-receber-pdf.ts; a busca no banco, em relacao-receber-server.ts.
 */
import { categoriaDaConta, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { DIAS_SEM_AVISO, AVISO_PENDENTE, statusVisualReceber } from "@/lib/financeiro-status";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";
import { numeroNoConjunto, recebidaEmParte, recebidoDaConta, saldoDaConta, type NoConjunto } from "@/lib/financeiro/parcelas";
import { rotuloCategorias, temRateio } from "@/lib/financeiro/rateio";
import {
  ROTULO_CARD_RECEBER, ROTULO_ORIGEM_FILTRO, ROTULO_SITUACAO_FILTRO, contasDoFiltro, valorAReceber, type OrigemFiltro,
} from "@/lib/financeiro/lista-receber";
import { chaveDiaCivil } from "@/lib/fuso";
import { formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";

export const TITULO_RELACAO = "Relação de contas a receber";
/** Teto do PDF: um relatório para ler (dezenas de folhas), não a base inteira; o que passa disso vai na planilha */
export const MAX_LINHAS_RELACAO = 2000;
export const NENHUMA_CONTA = "Nenhuma conta neste filtro.";

type SP = Record<string, string | undefined>;

/* ───────── O filtro em texto ───────── */

export interface NomesDoFiltro {
  clientes?: readonly { id: string; nome: string }[];
  categorias?: readonly { id: string; nome: string }[];
  centros?: readonly { id: string; nome: string }[];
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
  if (sp.categoria) out.push(`Categoria: ${nomeDe(nomes.categorias, sp.categoria, "(categoria não encontrada)")}`);
  if (sp.centro) out.push(`Centro de custo: ${nomeDe(nomes.centros, sp.centro, "(centro não encontrado)")}`);
  const lanc = faixaDatas(sp.lancDe, sp.lancAte);
  if (lanc) out.push(`Data do lançamento: ${lanc}`);
  if (sp.forma) out.push(`Forma de recebimento: ${LABELS_FORMA_PAGAMENTO[sp.forma] ?? sp.forma}`);
  const origem = ROTULO_ORIGEM_FILTRO[sp.origem as OrigemFiltro];
  if (origem) out.push(`Origem do lançamento: ${origem}`);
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
  if ((sp.cancelados === "1" || sp.inativos === "1") && !situacoes.includes("CANCELADO")) out.push("Com as canceladas");
  return out;
}

/* ───────── O modelo ───────── */

/** Uma conta como a relação precisa (a busca no banco monta; o teste monta à mão) */
export interface ContaDaRelacao extends NoConjunto {
  numero: string;
  descricao: string;
  cliente: string;
  status: string;
  valor: number;
  valorRecebido: number;
  dataVencimento: Date | string | null;
  categoriaId: string | null;
  categoria: string | null;
  /** Quantas categorias o rateio tem (2 ou mais: "2 categorias", como a lista) */
  categoriasRateio?: number;
}

/**
 * Valores em CENTAVOS (as somas fecham sem arredondar a cada linha). A Relação de contas a pagar (P8 do pagar) usa a
 * mesma linha: `cliente` é o fornecedor e `recebido`, o pago (os títulos das colunas vêm em ModeloRelacao.colunas)
 */
export interface LinhaRelacao {
  numero: string; cliente: string; descricao: string; categoria: string; situacao: string;
  valor: number; recebido: number;
  /** null = "—" (cancelada, perda, renegociada: como a coluna "A receber" da lista) */
  emAberto: number | null;
}
export interface SomaRelacao { quantidade: number; valor: number; recebido: number; emAberto: number }
export interface GrupoRelacao {
  /** "AAAA-MM-DD" do vencimento; "sem" = sem vencimento */
  chave: string;
  rotulo: string;
  linhas: LinhaRelacao[];
  subtotal: SomaRelacao;
}
export interface ModeloRelacao {
  /** A razão social, como no cabeçalho do PDF do Conta Azul */
  empresa: string;
  /** A logo da empresa (data URL PNG ou JPG), no canto do cabeçalho; sem ela, só o texto */
  logo?: string | null;
  titulo: string;
  filtro: string[];
  geradoEm: string;
  grupos: GrupoRelacao[];
  total: SomaRelacao;
  /** O teto cortou a lista: quantas entraram e quantas o filtro tem */
  corte: { mostradas: number; noFiltro: number } | null;
  /** Os avisos do fim (o corte, a renegociada fora do total) */
  avisos: string[];
  /** Os títulos das colunas da pessoa e do quitado (sem: "Cliente" e "Recebido") */
  colunas?: { pessoa: string; quitado: string };
}

export const SEM_VENCIMENTO = "sem";
export const centavos = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const soma0 = (): SomaRelacao => ({ quantidade: 0, valor: 0, recebido: 0, emAberto: 0 });

/** Número com a parcela ou a ocorrência da repetição: "CR-2026-0042 (2/3)" */
export const numeroComConjunto = (c: { numero: string } & NoConjunto) => {
  const n = numeroNoConjunto(c);
  return n ? `${c.numero} (${n})` : c.numero;
};

/** A linha da conta: valores e situação pelas funções da lista (statusVisualReceber, valorAReceber, recebidoDaConta) */
export function linhaDaConta(c: ContaDaRelacao, categorias: readonly CategoriaFinanceiraOpcao[], agora = new Date()): LinhaRelacao {
  const sv = statusVisualReceber(c.status, c.dataVencimento, agora);
  const aReceber = valorAReceber(c);
  return {
    numero: numeroComConjunto(c),
    cliente: c.cliente,
    descricao: c.descricao,
    categoria: c.categoriasRateio && temRateio(new Array(c.categoriasRateio).fill(0)) ? rotuloCategorias(c.categoriasRateio)
      : categoriaDaConta(c, categorias)?.nome ?? "—",
    situacao: recebidaEmParte(c) ? `${sv.label} (parcial)` : sv.label,
    valor: centavos(c.valor),
    recebido: centavos(recebidoDaConta(c)),
    emAberto: aReceber === null ? null : centavos(aReceber),
  };
}

/**
 * A relação: as contas na ordem que chegam (a da tela) agrupadas pelo dia do vencimento, do mais antigo ao mais novo, e
 * as sem vencimento num grupo no fim. Dentro do grupo a ordem é a da tela. As somas, como o "Total do filtro" da lista:
 * o Valor não soma a renegociada (o saldo dela está na renegociação, que também está na lista); o Em aberto é o saldo
 * (saldoDaConta); o Recebido, o que entrou.
 */
export function montarRelacao(e: {
  contas: readonly ContaDaRelacao[];
  categorias: readonly CategoriaFinanceiraOpcao[];
  empresa: string;
  filtro: string[];
  geradoEm: string;
  /** Quantas o filtro tem (o teto pode ter cortado `contas`) */
  noFiltro?: number;
  agora?: Date;
}): ModeloRelacao {
  const agora = e.agora ?? new Date();
  const { grupos, total } = agruparPorVencimento(e.contas, {
    linha: (c) => linhaDaConta(c, e.categorias, agora),
    soma: (c, l) => ({ valor: c.status === "RENEGOCIADO" ? 0 : l.valor, emAberto: centavos(saldoDaConta(c)) }),
  });
  const { corte, avisos } = corteDaRelacao(e.contas.length, e.noFiltro);
  if (e.contas.some((c) => c.status === "RENEGOCIADO")) avisos.push("A conta renegociada não soma no Valor: o saldo dela está na renegociação, que também está na relação.");
  return { empresa: e.empresa, titulo: TITULO_RELACAO, filtro: e.filtro, geradoEm: e.geradoEm, grupos, total, corte, avisos };
}

/**
 * O agrupamento comum (receber e pagar): as contas na ordem que chegam (a da tela) agrupadas pelo dia do vencimento,
 * do mais antigo ao mais novo, e as sem vencimento num grupo no fim; subtotal por grupo e total. `soma` diz o que a
 * conta soma no Valor e no Em aberto (em centavos); o quitado (Recebido ou Pago) soma o da linha.
 */
export function agruparPorVencimento<T extends { dataVencimento: Date | string | null }>(contas: readonly T[], p: {
  linha: (c: T) => LinhaRelacao;
  soma: (c: T, l: LinhaRelacao) => { valor: number; emAberto: number };
}): { grupos: GrupoRelacao[]; total: SomaRelacao } {
  const porChave = new Map<string, GrupoRelacao>();
  const total = soma0();
  for (const c of contas) {
    const chave = c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : SEM_VENCIMENTO;
    let g = porChave.get(chave);
    if (!g) {
      g = { chave, rotulo: chave === SEM_VENCIMENTO ? "Sem vencimento" : `Vencimento em ${chave.slice(8, 10)}/${chave.slice(5, 7)}/${chave.slice(0, 4)}`, linhas: [], subtotal: soma0() };
      porChave.set(chave, g);
    }
    const l = p.linha(c);
    g.linhas.push(l);
    const { valor, emAberto } = p.soma(c, l);
    for (const s of [g.subtotal, total]) { s.quantidade++; s.valor += valor; s.recebido += l.recebido; s.emAberto += emAberto; }
  }
  const grupos = [...porChave.values()].sort((a, b) =>
    a.chave === b.chave ? 0 : a.chave === SEM_VENCIMENTO ? 1 : b.chave === SEM_VENCIMENTO ? -1 : a.chave < b.chave ? -1 : 1);
  return { grupos, total };
}

/** O teto do PDF cortou a lista: o corte e os avisos do fim (uma linha cada: a paginação conta uma linha por aviso) */
export function corteDaRelacao(mostradas: number, noFiltroPedido?: number): { corte: ModeloRelacao["corte"]; avisos: string[] } {
  const noFiltro = Math.max(noFiltroPedido ?? mostradas, mostradas);
  const corte = noFiltro > mostradas ? { mostradas, noFiltro } : null;
  const avisos: string[] = [];
  if (corte) {
    avisos.push(`A relação mostra ${milhar(corte.mostradas)} das ${milhar(corte.noFiltro)} contas do filtro (o limite do PDF).`);
    avisos.push("Os subtotais e o total são das contas mostradas. Filtre mais, ou use o Exportar, para ver todas.");
  }
  return { corte, avisos };
}

const milhar = (n: number) => n.toLocaleString("pt-BR");
/** Centavos → "1.234,56" */
export const reaisDeCentavos = (c: number) => (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const rotuloQuantidade = (n: number) => `${n} ${n === 1 ? "conta" : "contas"}`;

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

/* ───────── A paginação ───────── */

/** As alturas (pontos) de cada coisa da tabela: a paginação e o desenho usam as mesmas */
export const ALTURA_RELACAO = { cabecalhoTabela: 18, grupo: 20, conta: 14, subtotal: 17, total: 22, aviso: 13, vazio: 40 } as const;

export type ItemRelacao =
  | { tipo: "grupo"; grupo: GrupoRelacao; continuacao: boolean }
  | { tipo: "conta"; linha: LinhaRelacao }
  | { tipo: "subtotal"; grupo: GrupoRelacao }
  | { tipo: "total" }
  | { tipo: "aviso"; texto: string }
  | { tipo: "vazio" };

export const alturaItem = (i: ItemRelacao) => ALTURA_RELACAO[i.tipo];

/**
 * O que vai em cada folha. `capacidade`: a altura livre para a tabela na 1ª folha (abaixo do título e do filtro) e nas
 * outras, já sem o cabeçalho da tabela (que se repete em toda folha). Regras:
 *  - o cabeçalho do grupo nunca fica sozinho no pé da folha (vai com a primeira conta);
 *  - o grupo que continua na folha seguinte repete o cabeçalho, marcado "(continuação)";
 *  - o total vai com o último subtotal quando cabe; os avisos vêm depois do total.
 * Lista vazia: uma folha com "Nenhuma conta neste filtro.".
 */
export function paginarRelacao(m: ModeloRelacao, capacidade: { primeira: number; demais: number }): ItemRelacao[][] {
  const itens: ItemRelacao[] = [];
  for (const g of m.grupos) {
    itens.push({ tipo: "grupo", grupo: g, continuacao: false });
    for (const l of g.linhas) itens.push({ tipo: "conta", linha: l });
    itens.push({ tipo: "subtotal", grupo: g });
  }
  if (m.grupos.length) itens.push({ tipo: "total" });
  else itens.push({ tipo: "vazio" });
  for (const texto of m.avisos) itens.push({ tipo: "aviso", texto });

  const folhas: ItemRelacao[][] = [[]];
  let livre = capacidade.primeira;
  let grupoAberto: GrupoRelacao | null = null;
  const novaFolha = () => {
    folhas.push([]);
    livre = capacidade.demais;
    // O grupo continua: repete o cabeçalho
    if (grupoAberto) { folhas.at(-1)!.push({ tipo: "grupo", grupo: grupoAberto, continuacao: true }); livre -= ALTURA_RELACAO.grupo; }
  };
  itens.forEach((item, i) => {
    let precisa = alturaItem(item);
    // O cabeçalho do grupo vai com a primeira conta; o último subtotal, com o total
    if (item.tipo === "grupo") precisa += ALTURA_RELACAO.conta;
    if (item.tipo === "subtotal" && itens[i + 1]?.tipo === "total") precisa += ALTURA_RELACAO.total;
    if (precisa > livre && folhas.at(-1)!.length > 0) {
      if (item.tipo === "grupo") grupoAberto = null;
      novaFolha();
    }
    folhas.at(-1)!.push(item);
    livre -= alturaItem(item);
    if (item.tipo === "grupo") grupoAberto = item.grupo;
    if (item.tipo === "subtotal") grupoAberto = null;
  });
  return folhas;
}
