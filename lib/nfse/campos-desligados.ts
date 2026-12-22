/**
 * EDITOR DA NOTA (Frente F, item 3b): NBS e deduções da base do ISS, PREPARADOS E DESLIGADOS.
 *
 * Nada disto vai ao PlugNotas nem à prefeitura: as duas chaves abaixo ficam em `false` até o contador da empresa validar
 * o que está no PR (código NBS de cada serviço, se a prefeitura de Goiânia/Padrão Nacional exige, e se há dedução de
 * fato — na versão nova do leiaute nacional, RTC009, o grupo de dedução saiu e o PlugNotas recusa a nota que o tem).
 * A emissão (emissao-server › emitirNotas) NÃO chama `aplicarCamposPreparados`: ligar é decisão e PR à parte.
 */

/** NBS (Nomenclatura Brasileira de Serviços): desligado */
export const NBS_LIGADO = false as const;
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

/** NBS: 9 dígitos (a tela aceita com pontos, ex.: 1.0101.11.00 → 101011100) */
export function normalizarNbs(v: string | null | undefined): string | null {
  const d = (v ?? "").replace(/\D/g, "");
  return d.length === 9 ? d : null;
}

export interface CamposPreparados {
  codigoNbs?: string | null;
  deducao?: { tipo: number; valor: number } | null;
}
export interface ChavesCampos { nbs: boolean; deducoes: boolean }

type ServicoCorpo = { valor?: Record<string, unknown> } & Record<string, unknown>;

/**
 * O que iria na nota com as chaves ligadas (para conferir com o contador). Com as chaves como estão (desligadas), devolve
 * o corpo igual, sem tocar em nada.
 */
export function aplicarCamposPreparados<T extends { servico: ServicoCorpo[] }>(
  corpo: T, campos: CamposPreparados, chaves: ChavesCampos = { nbs: NBS_LIGADO, deducoes: DEDUCOES_LIGADAS },
): T {
  const nbs = chaves.nbs ? normalizarNbs(campos.codigoNbs) : null;
  const ded = chaves.deducoes && campos.deducao && campos.deducao.tipo !== 0 && campos.deducao.valor > 0 ? campos.deducao : null;
  if (!nbs && !ded) return corpo;
  const rotulo = ded ? TIPOS_DEDUCAO.find((t) => t.tipo === ded.tipo)?.rotulo ?? "Outras deduções" : "";
  return {
    ...corpo,
    servico: corpo.servico.map((s) => ({
      ...s,
      ...(nbs ? { codigoNbs: nbs } : {}),
      ...(ded ? { deducao: { tipo: ded.tipo, descricao: rotulo }, valor: { ...(s.valor ?? {}), deducoes: ded.valor } } : {}),
    })),
  };
}
