/**
 * Folha do mês, a tela única (docs/folha-no-financeiro.md): regras puras. A lista junta, por colaborador, o que a folha
 * diz e a conta a pagar dele; a situação sai sempre da conta, nunca é digitada.
 */
import { competenciaAnterior } from "@/lib/folha/calculo";
import { resumoDasRubricas } from "@/lib/folha/contracheque/rubricas";
import { bonusDaFoto, itensForaDoContracheque, linhaDePessoa, podeLancar, vencimentoDoItem, type Beneficio, type ConfigFolha, type ContaDaFolha, type FotoDoColaborador, type LinhaDaFolha, type PagoEm } from "@/lib/folha/financeiro";
import { ehProLabore } from "@/lib/folha/itens-fixos";

const cent = (v: number) => Math.round(v * 100);
const soma = (xs: readonly number[]) => xs.reduce((s, x) => s + cent(x), 0) / 100;

export { hrefFolhaDoMes, HREF_CONFIGURAR_FOLHA } from "@/lib/folha/destino";

/* ───────── A situação ───────── */

export const SITUACOES_FOLHA = ["A_GERAR", "EM_ABERTO", "PAGO_PARCIAL", "PAGO"] as const;
export type SituacaoFolha = (typeof SITUACOES_FOLHA)[number];
export const ROTULO_SITUACAO_FOLHA: Record<SituacaoFolha, string> = { A_GERAR: "A gerar", EM_ABERTO: "Em aberto", PAGO_PARCIAL: "Pago parcial", PAGO: "Pago" };

const daConta = (c: ContaDaFolha): SituacaoFolha => (c.status === "PAGO_TOTAL" ? "PAGO" : c.status === "PAGO_PARCIAL" || c.paga ? "PAGO_PARCIAL" : "EM_ABERTO");

/**
 * Gerada: a da conta. Lançada à mão por inteiro: a das contas à mão. `coberta`: o vale cobriu o salário inteiro e o
 * desconto já foi gravado, então não há mais o que pagar. null = sem valor no mês.
 */
export function situacaoDaLinha(l: LinhaDaFolha | null | undefined, coberta = false): SituacaoFolha | null {
  if (!l) return null;
  if (l.lancada) return daConta(l.lancada);
  if (cent(l.valor) > 0) return "A_GERAR";
  if (cent(l.vale) > 0) return coberta ? "PAGO" : "A_GERAR";
  if (!l.manuais.length) return null;
  const ss = l.manuais.map(daConta);
  return ss.every((s) => s === "PAGO") ? "PAGO" : ss.every((s) => s === "EM_ABERTO") ? "EM_ABERTO" : "PAGO_PARCIAL";
}

/* ───────── A lista ───────── */

export interface ItemFixoDoMes { id: string; nome: string; valor: number; fora: boolean }
export interface PessoaDoMes {
  id: string;
  nome: string;
  funcao: string;
  equipe: string | null;
  /** Sem salário nem outro valor na ficha */
  semDados: boolean;
  salario: number;
  extras: number;
  descontos: number;
  vales: number;
  aPagar: number;
  situacao: SituacaoFolha | null;
  linha: LinhaDaFolha | null;
  foto: FotoDoColaborador;
  /** Só no mês aberto: os da ficha, com os tirados deste mês */
  itensFixos: ItemFixoDoMes[];
  beneficios: { item: Beneficio; rotulo: string; valor: number; pagoEm: PagoEm }[];
  valorHoraExtra: number;
}
export interface ContaDoMes { linha: LinhaDaFolha; aPagar: number; situacao: SituacaoFolha | null }

/** O valor da coluna A pagar: o da conta gerada ou, sem ela, o que falta gerar */
export const aPagarDaLinha = (l: LinhaDaFolha | null | undefined) => (l ? (l.lancada ? l.lancada.valor : l.valor) : 0);

/**
 * Salário (com o adicional e o pró-labore) e extras (horas extras, bônus e os outros itens fixos). Com o contracheque, os
 * valores são os do contador, e o adiantamento que ele descontou fica na coluna Adiantamentos.
 */
export function colunasDaPessoa(f: FotoDoColaborador): { salario: number; extras: number; descontos: number; vales?: number } {
  const c = f.contracheque, fixos = itensForaDoContracheque(f.fixos ?? [], c);
  const pro = fixos.filter((x) => ehProLabore(x.nome)), outros = fixos.filter((x) => !ehProLabore(x.nome));
  if (c) {
    const r = resumoDasRubricas(c.rubricas);
    return {
      salario: soma([c.vencimentos, -r.extras, ...pro.map((x) => x.valor)]), extras: soma([r.extras, bonusDaFoto(f), ...outros.map((x) => x.valor)]),
      descontos: soma([c.descontos, -r.adiantamento]), ...(r.adiantamento > 0 && { vales: r.adiantamento }),
    };
  }
  return { salario: soma([f.base, f.adicional, ...pro.map((x) => x.valor)]), extras: soma([f.horasExtras, f.bonus, ...outros.map((x) => x.valor)]), descontos: f.descontos };
}

export function totaisDoMes(pessoas: readonly { aPagar: number }[], contas: readonly { aPagar: number }[]) {
  const deles = soma(pessoas.map((p) => p.aPagar)), das = soma(contas.map((c) => c.aPagar));
  return { pessoas: deles, contas: das, total: soma([deles, das]) };
}

/** Tem o que gerar: conta com valor ou desconto de vale ainda sem gravar */
export const temAGerar = (linhas: readonly LinhaDaFolha[], cobertas: ReadonlySet<string>) =>
  linhas.some((l) => podeLancar(l) && (cent(l.valor) > 0 || (linhaDePessoa(l) && cent(l.vale) > 0 && !cobertas.has(l.colaboradorId ?? ""))));

/* ───────── O mês que abre e o aviso no sino ───────── */

export const vencimentoDoSalario = (competencia: string, config: ConfigFolha) => vencimentoDoItem(competencia, config.itens.SALARIO.vencimento);

/** O mês passado, enquanto falta gerar e o salário dele não venceu; depois, o atual */
export const mesQueAbre = (p: { atual: string; hoje: string; config: ConfigFolha; geradoAnterior: boolean }) => {
  const anterior = competenciaAnterior(p.atual);
  return !p.geradoAnterior && vencimentoDoSalario(anterior, p.config) >= p.hoje ? anterior : p.atual;
};

const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);
/** O mês cujo salário vence nos próximos `diasAviso` dias; null = nada a avisar (0 dias = sem aviso) */
export function mesDoAviso(atual: string, hoje: string, config: ConfigFolha): { competencia: string; vencimento: string; dias: number } | null {
  if (!config.diasAviso || !config.itens.SALARIO.conta) return null;
  for (const competencia of [competenciaAnterior(atual), atual]) {
    const vencimento = vencimentoDoSalario(competencia, config), dias = diasEntre(hoje, vencimento);
    if (dias >= 0 && dias <= config.diasAviso) return { competencia, vencimento, dias };
  }
  return null;
}
