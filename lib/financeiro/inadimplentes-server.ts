import { prisma } from "@/lib/prisma";
import { resumoDoLancamento } from "@/lib/financeiro/parcelas";
import { SELECT_SERIE_RECEBER, serieDaConta } from "@/lib/financeiro/serie";
import { condStatusVisualReceber } from "@/lib/listas/filtros";
import { analisarInadimplentes, type AnaliseInadimplentes } from "@/lib/financeiro/inadimplentes";

type Db = Pick<typeof prisma, "contaReceber">;

/**
 * A Análise de inadimplentes da empresa (lib/financeiro/inadimplentes.ts): lê só as vencidas em aberto da empresa,
 * com a mesma condição do card "Vencidos" do Contas a receber (sem a excluída), e agrupa por cliente.
 */
export async function inadimplentesDaEmpresa(empresaId: string, agora: Date = new Date(), db: Db = prisma): Promise<AnaliseInadimplentes> {
  const contas = await db.contaReceber.findMany({
    where: { AND: [{ empresaId, excluidaEm: null }, condStatusVisualReceber("VENCIDO", agora) as object] },
    select: {
      id: true, numero: true, descricao: true, status: true, valor: true, valorRecebido: true, dataVencimento: true, clienteId: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      // Número da parcela (18/12): o "2/3" na frente da descrição, como nas listas
      ...SELECT_SERIE_RECEBER,
    },
  });
  return analisarInadimplentes(contas.map((c) => ({
    id: c.id, numero: c.numero, descricao: resumoDoLancamento({ descricao: c.descricao, ...serieDaConta(c) }), status: c.status, valor: Number(c.valor), valorRecebido: Number(c.valorRecebido),
    dataVencimento: c.dataVencimento, clienteId: c.clienteId, clienteNome: c.cliente.nomeFantasia ?? c.cliente.nome,
  })), agora);
}
