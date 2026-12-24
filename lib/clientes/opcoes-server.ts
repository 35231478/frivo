/**
 * Velocidade (23/12): as opções do filtro Cliente. A lista de OS, os Orçamentos e os Contratos levavam a lista INTEIRA
 * de clientes dentro da página só para encher um filtro fechado: com 5 mil clientes, eram 270 KB a baixar, ler e guardar
 * em toda abertura. A página leva só o cliente já escolhido (o nome da etiqueta); a lista inteira vem de
 * /api/clientes/opcoes quando o painel Filtros abre (components/clientes/filtro-cliente).
 */
import { prisma } from "@/lib/prisma";
import { opcoesDeClientes, type OpcaoCliente } from "@/lib/clientes/opcoes";

const CAMPOS = { id: true, nome: true, nomeFantasia: true } as const;

/** Todos os clientes ativos da empresa, na ordem do nome que aparece */
export async function todasAsOpcoesDeClientes(empresaId: string): Promise<OpcaoCliente[]> {
  return opcoesDeClientes(await prisma.cliente.findMany({ where: { empresaId, ativo: true }, select: CAMPOS }));
}

/** Só os escolhidos no endereço (?clienteId=, um ou vários separados por vírgula): o nome deles na etiqueta do filtro (o inativado também) */
export async function opcoesDosClientesEscolhidos(empresaId: string, param: string | null | undefined): Promise<OpcaoCliente[]> {
  const ids = [...new Set((param ?? "").split(",").map((v) => v.trim()).filter(Boolean))].slice(0, 200);
  if (!ids.length) return [];
  return opcoesDeClientes(await prisma.cliente.findMany({ where: { empresaId, id: { in: ids } }, select: CAMPOS }));
}
