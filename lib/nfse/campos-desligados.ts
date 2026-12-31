/**
 * EDITOR DA NOTA (Frente F, item 3b): deduções da base do ISS, PREPARADAS E DESLIGADAS.
 *
 * Nada disto vai ao PlugNotas nem à prefeitura: a chave abaixo fica em `false` até o contador da empresa validar se há
 * dedução de fato (na versão nova do leiaute nacional, RTC009, o grupo de dedução saiu e o PlugNotas recusa a nota que o
 * tem). A emissão (emissao-server › emitirNotas) NÃO chama `aplicarCamposPreparados`: ligar é decisão e PR à parte.
 * A NBS, que também ficava aqui, tem regra e chave próprias: lib/nfse/nbs e lib/nfse/nbs-server.
 */

/** Deduções da base de cálculo do ISS: desligadas */
export const DEDUCOES_LIGADAS = false as const;

/** Os tipos de dedução do PlugNotas (servico[].deducao.tipo) */
export const TIPOS_DEDUCAO = [
  { tipo: 0, rotulo: "Sem deduções" },
  { tipo: 1, rotulo: "Materiais" },
  { tipo: 2, rotulo: "Subempreitada de mão de obra" },
  { tipo: 3, rotulo: "Serviços" },
  { tipo: 4, rotulo: "Produção externa" },
  { tipo: 5, rotulo: "Alimentação e bebidas" },
  { tipo: 6, rotulo: "Reembolso de despesas" },
  { tipo: 7, rotulo: "Repasse consorciado" },
  { tipo: 8, rotulo: "Repasse plano de saúde" },
  { tipo: 99, rotulo: "Outras deduções" },
] as const;

export interface CamposPreparados { deducao?: { tipo: number; valor: number } | null }
export interface ChavesCampos { deducoes: boolean }

type ServicoCorpo = { valor?: Record<string, unknown> } & Record<string, unknown>;

/**
 * O que iria na nota com a chave ligada (para conferir com o contador). Com a chave como está (desligada), devolve o corpo
 * igual, sem tocar em nada.
 */
export function aplicarCamposPreparados<T extends { servico: ServicoCorpo[] }>(
  corpo: T, campos: CamposPreparados, chaves: ChavesCampos = { deducoes: DEDUCOES_LIGADAS },
): T {
  const ded = chaves.deducoes && campos.deducao && campos.deducao.tipo !== 0 && campos.deducao.valor > 0 ? campos.deducao : null;
  if (!ded) return corpo;
  const rotulo = TIPOS_DEDUCAO.find((t) => t.tipo === ded.tipo)?.rotulo ?? "Outras deduções";
  return {
    ...corpo,
    servico: corpo.servico.map((s) => ({ ...s, deducao: { tipo: ded.tipo, descricao: rotulo }, valor: { ...(s.valor ?? {}), deducoes: ded.valor } })),
  };
}
