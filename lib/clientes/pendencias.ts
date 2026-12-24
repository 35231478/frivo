/**
 * CADASTRO COM PENDÊNCIA: o que segue em andamento num cliente (contrato, OS, obra, conta vencida, conta a pagar). A mesma
 * conta serve ao aviso de inativar (um e em lote), à ficha do inativo e ao filtro da lista. Inativar nunca é bloqueado.
 */
import type { Prisma } from "@prisma/client";
import { hojeDiaCivil } from "@/lib/fuso";

export const OBRA_EM_ANDAMENTO = { ativo: true, situacao: { notIn: ["ENTREGUE", "ENCERRADO", "CANCELADO"] } } satisfies Prisma.ProjetoWhereInput;
export const OS_EM_ABERTO = { status: { notIn: ["CONCLUIDA", "CANCELADA"] } } satisfies Prisma.OrdemServicoWhereInput;
export const contaVencida = (agora: Date = new Date()) =>
  ({ status: { in: ["PREVISTO", "A_RECEBER", "ATRASADO"] }, excluidaEm: null, perdaEm: null, dataVencimento: { lt: hojeDiaCivil(agora) } }) satisfies Prisma.ContaReceberWhereInput;
export const A_PAGAR_EM_ABERTO = { status: { in: ["PENDENTE", "PAGO_PARCIAL", "VENCIDO"] } } satisfies Prisma.ContaPagarWhereInput;

/** O filtro da lista: contrato em vigor, OS aberta ou conta a receber vencida (`escopoOs`: "Ver só os próprios") */
export const comPendencia = (escopoOs: Prisma.OrdemServicoWhereInput = {}, agora?: Date): Prisma.ClienteWhereInput => ({ OR: [
  { contratos: { some: { status: { in: ["ATIVO", "SUSPENSO"] } } } },
  { ordensServico: { some: { AND: [OS_EM_ABERTO, escopoOs] } } },
  { contasReceber: { some: contaVencida(agora) } },
] });

export interface PendenciasDoLote { total: number; comPendencia: number; contratos: number; os: number; vencidas: number; nomes: string[] }

const n = (q: number, um: string, varios: string) => `${q.toLocaleString("pt-BR")} ${q === 1 ? um : varios}`;

/** "3 de 12 cadastros com pendência: 2 contratos em vigor, 5 OS em aberto e 1 conta vencida." */
export function fraseDoLote(p: PendenciasDoLote): string {
  if (!p.comPendencia) return "Nenhum dos selecionados tem contrato em vigor, OS em aberto ou conta vencida.";
  const partes = [p.contratos && n(p.contratos, "contrato em vigor", "contratos em vigor"), p.os && n(p.os, "OS em aberto", "OS em aberto"), p.vencidas && n(p.vencidas, "conta vencida", "contas vencidas")].filter(Boolean) as string[];
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}` : partes[0];
  return `${n(p.comPendencia, "cadastro", "cadastros")} com pendência: ${lista}.`;
}
