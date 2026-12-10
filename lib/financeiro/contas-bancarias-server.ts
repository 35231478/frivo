/**
 * Contas bancárias no servidor: o saldo de cada conta, a situação do boleto (a integração ligada à conta), a conta
 * padrão e o movimento que trava a exclusão. Tudo da empresa de quem chama.
 *
 * Saldo de hoje: a regra única de lib/financeiro/movimentos (saldo inicial na data informada mais o que entrou e saiu
 * da conta desde então), pela mesma busca do Realizado do fluxo (lib/financeiro/movimentos-server).
 */
import { prisma } from "@/lib/prisma";
import { descriptografar } from "@/lib/crypto";
import { situacaoDoCertificadoPem } from "@/lib/financeiro/certificado-banco";
import type { TomStatus } from "@/components/ui/status-pill";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";

export interface SituacaoBoletoConta { tom: TomStatus; texto: string; codigo: "LIGADA" | "VENCENDO" | "VENCIDO" | "ERRO" | "DESLIGADA"; causa?: string }

/**
 * A situação do boleto de uma conta pela integração ligada a ela (null = a conta não emite boleto). Ordem: desligada,
 * certificado vencido, com erro (a última conversa com o banco falhou, com a causa), certificado vencendo, ligada.
 */
export function situacaoBoletoDaIntegracao(
  integ: { ativo: boolean; certificado: string | null; ultimoErro?: string | null } | null, agora: Date = new Date(),
): SituacaoBoletoConta | null {
  if (!integ) return null;
  if (!integ.ativo) return { codigo: "DESLIGADA", tom: "previsto", texto: "Desligada" };
  let cert: ReturnType<typeof situacaoDoCertificadoPem> = null;
  try { cert = situacaoDoCertificadoPem(descriptografar(integ.certificado), agora); } catch { cert = null; }
  if (cert?.vencido) return { codigo: "VENCIDO", tom: "atrasado", texto: "Certificado vencido" };
  if (integ.ultimoErro) return { codigo: "ERRO", tom: "atrasado", texto: "Com erro", causa: integ.ultimoErro };
  if (cert?.vencendo) return { codigo: "VENCENDO", tom: "atencao", texto: cert.dias === 0 ? "Certificado vence hoje" : `Certificado vence em ${cert.dias} ${cert.dias === 1 ? "dia" : "dias"}` };
  return { codigo: "LIGADA", tom: "ok", texto: "Ligada" };
}

export interface DadosDaConta {
  /** Saldo de hoje (lib/financeiro/movimentos) */
  saldo: number;
  /** Cobranças e recebimentos que usam a conta: com movimento, a conta não é excluída (inativa) */
  movimentos: number;
  boleto: SituacaoBoletoConta | null;
}

/** Saldo, movimento e situação do boleto de cada conta (as linhas da lista e a gaveta) */
export async function dadosDasContas(empresaId: string, contas: { id: string }[]): Promise<Map<string, DadosDaConta>> {
  const ids = contas.map((c) => c.id);
  if (!ids.length) return new Map();
  const [saldos, cobrancas, recebimentos, integracoes] = await Promise.all([
    saldosDaEmpresa(empresaId),
    prisma.contaReceber.groupBy({ by: ["contaBancariaId"], where: { empresaId, contaBancariaId: { in: ids } }, _count: { _all: true } }),
    prisma.contaReceberRecebimento.groupBy({ by: ["contaBancariaId"], where: { empresaId, contaBancariaId: { in: ids } }, _count: { _all: true } }),
    prisma.integracaoInter.findMany({ where: { empresaId, contaBancariaId: { in: ids } }, select: { contaBancariaId: true, ativo: true, certificado: true, ultimoErro: true } }),
  ]);
  const contar = (gs: { contaBancariaId: string | null; _count: { _all: number } }[]) => new Map(gs.map((g) => [g.contaBancariaId!, g._count._all]));
  const nCobrancas = contar(cobrancas), nRecebimentos = contar(recebimentos);
  const integ = new Map(integracoes.map((i) => [i.contaBancariaId!, i]));
  return new Map(contas.map((c) => [c.id, {
    saldo: saldos.porConta.get(c.id) ?? 0,
    movimentos: (nCobrancas.get(c.id) ?? 0) + (nRecebimentos.get(c.id) ?? 0),
    boleto: situacaoBoletoDaIntegracao(integ.get(c.id) ?? null),
  }]));
}

/** A conta que vem marcada nas cobranças novas (ativa); null = nenhuma escolhida */
export async function contaPadraoDaEmpresa(empresaId: string): Promise<string | null> {
  const c = await prisma.contaBancaria.findFirst({ where: { empresaId, ativo: true, padrao: true }, select: { id: true } });
  return c?.id ?? null;
}

/** O motivo que impede excluir a conta (null = pode): movimento ou boleto ligado */
export async function motivoNaoExcluirConta(empresaId: string, id: string): Promise<string | null> {
  const [cobrancas, recebimentos, integ, transferencias] = await Promise.all([
    prisma.contaReceber.count({ where: { empresaId, contaBancariaId: id } }),
    prisma.contaReceberRecebimento.count({ where: { empresaId, contaBancariaId: id } }),
    prisma.integracaoInter.count({ where: { empresaId, contaBancariaId: id } }),
    // Também a excluída: ela fica no histórico, presa à conta
    prisma.transferenciaConta.count({ where: { empresaId, OR: [{ contaOrigemId: id }, { contaDestinoId: id }] } }),
  ]);
  if (cobrancas || recebimentos || transferencias) {
    const partes = [
      cobrancas && `${cobrancas} ${cobrancas === 1 ? "cobrança usa" : "cobranças usam"} esta conta`,
      recebimentos && `${recebimentos} ${recebimentos === 1 ? "recebimento caiu" : "recebimentos caíram"} nela`,
      transferencias && `${transferencias} ${transferencias === 1 ? "transferência passa" : "transferências passam"} por ela`,
    ].filter(Boolean);
    return `Excluir bloqueado: ${partes.join(" e ")}. Inative para tirá-la das cobranças novas.`;
  }
  if (integ) return "Excluir bloqueado: o boleto cai nesta conta. Desligue “Emite boleto” antes.";
  return null;
}
