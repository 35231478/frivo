/**
 * Licitações › Execução › Gerar contrato: o contrato novo já preenchido com a licitação ganha. Arquivo puro (tela,
 * servidor e testes).
 *  - Cliente: o órgão vinculado. Vigência: a assinatura e a validade da ata.
 *  - Itens: as linhas da planilha, com o preço final repartido (sem repartir, o preço da proposta).
 *  - A planilha traz a quantidade de toda a ata; o contrato cobra por mês. Com a vigência da ata em meses inteiros e
 *    cada quantidade dividindo exato por esses meses, o item vai com a quantidade do mês. Senão, vai a quantidade total
 *    e a tela avisa para ajustar.
 */
/** Pela Lei 14.133 quem compra é órgão público. O Sistema S compra por regulamento próprio e não é órgão público. */
export const compradorEhOrgaoPublico = (regulamento: string | null | undefined): boolean => regulamento === "LEI_14133";

export interface LicitacaoParaContrato {
  licitacao: {
    id: string; numero: string; objeto: string; clienteId: string | null;
    ataNumero: string | null; ataAssinadaEm: string | null; ataValidaAte: string | null;
  };
  itens: { descricao: string; unidade: string | null; quantidade: number; precoFinal: number | null; preco: number | null }[];
}

export interface ItemDoContratoDaLicitacao { servicoId: null; descricao: string; quantidade: number; valorUnitario: number }

export interface ContratoDaLicitacao {
  licitacaoId: string;
  numeroLicitacao: string;
  clienteId: string;
  dataInicio: string | null;
  dataFim: string | null;
  descricaoServicos: string;
  itens: ItemDoContratoDaLicitacao[];
  /** Meses inteiros da ata (null: sem as duas datas ou sem mês inteiro) */
  meses: number | null;
  /** true: as quantidades são do mês; false: são as totais da planilha (a tela pede para ajustar) */
  porMes: boolean;
  /** true: todas as linhas têm o preço final repartido */
  precoFinal: boolean;
}

const DESCRICAO_MAX = 500;
const centavos = (v: number) => Math.round(v * 100) / 100;

/** Meses inteiros entre o início e o fim (fim incluído): 20/02/2027 a 19/02/2028 = 12. Fração de mês: null. */
export function mesesDaVigencia(inicio: string | null, fim: string | null): number | null {
  if (!inicio || !fim) return null;
  const [a, b] = [inicio, fim].map((d) => d.slice(0, 10).split("-").map(Number));
  if (a.length !== 3 || b.length !== 3 || [...a, ...b].some((n) => !Number.isFinite(n))) return null;
  // O dia depois do fim
  const depois = new Date(Date.UTC(b[0], b[1] - 1, b[2] + 1));
  const meses = (depois.getUTCFullYear() - a[0]) * 12 + (depois.getUTCMonth() + 1 - a[1]);
  return meses >= 1 && depois.getUTCDate() === a[2] ? meses : null;
}

export function contratoDaLicitacao(f: LicitacaoParaContrato): ContratoDaLicitacao | null {
  const l = f.licitacao;
  if (!l.clienteId) return null;
  const meses = mesesDaVigencia(l.ataAssinadaEm, l.ataValidaAte);
  const linhas = f.itens.map((i) => ({ ...i, valor: i.precoFinal ?? i.preco }));
  // Divide exato em centavos de quantidade (o contrato guarda 2 casas)
  const divide = (q: number) => meses != null && Math.abs(centavos(q / meses) * meses - q) < 1e-6;
  const porMes = meses != null && meses > 1 && linhas.length > 0 && linhas.every((i) => divide(i.quantidade));
  const itens = linhas
    .filter((i) => i.valor != null && i.valor > 0 && i.quantidade > 0)
    .map((i): ItemDoContratoDaLicitacao => ({
      servicoId: null,
      descricao: [i.descricao.trim(), i.unidade?.trim() ? `(${i.unidade.trim()})` : ""].filter(Boolean).join(" ").slice(0, DESCRICAO_MAX),
      quantidade: porMes ? centavos(i.quantidade / meses!) : i.quantidade,
      valorUnitario: centavos(i.valor!),
    }));
  const ata = l.ataNumero?.trim() ? `Ata de registro de preços ${l.ataNumero.trim()}.` : "";
  return {
    licitacaoId: l.id,
    numeroLicitacao: l.numero,
    clienteId: l.clienteId,
    dataInicio: l.ataAssinadaEm,
    dataFim: l.ataValidaAte,
    descricaoServicos: [`${l.numero}: ${l.objeto}`.trim(), ata].filter(Boolean).join("\n"),
    itens,
    meses,
    porMes,
    precoFinal: linhas.length > 0 && linhas.every((i) => i.precoFinal != null),
  };
}

/**
 * As quantidades totais do edital viram as de cada cobrança (sem isso, o valor da ata inteira seria cobrado todo mês).
 * Quantidade que divide exato: divide a quantidade. "1 serviço global" e a que não divide: fica a quantidade e divide o
 * preço, no centavo.
 */
export function porCobranca<T extends { quantidade: number; valorUnitario: number }>(itens: readonly T[], cobrancas: number): T[] {
  if (!(cobrancas > 1)) return [...itens];
  return itens.map((i) => {
    const q = centavos(i.quantidade / cobrancas);
    return q > 0 && Math.abs(q * cobrancas - i.quantidade) < 1e-6 && i.quantidade >= cobrancas
      ? { ...i, quantidade: q } : { ...i, valorUnitario: centavos(i.valorUnitario / cobrancas) };
  });
}
