import { prisma } from "@/lib/prisma";
import { satisfacaoPorCliente, type ResumoSatisfacao } from "@/lib/clientes/satisfacao";
import { filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";

/**
 * A satisfação real (média do aceite das OS) dos clientes pedidos — uma consulta para a página inteira.
 * Só aceites CONFIRMADOS com nota, sempre da empresa da sessão (a OS também é conferida)
 * e sem a OS cancelada, como no Desempenho (lib/os/aceite-server › osAvaliadas).
 * PJ4.2 (decisão 14): quem tem "Ver só os próprios" em OS conta só as OS dele (`quem`); sem nenhuma, o selo some.
 * Quem não tem a marca e o administrador seguem vendo a média de todas.
 */
export async function satisfacaoDosClientes(empresaId: string, clienteIds: string[], quem?: QuemVe | null): Promise<Map<string, ResumoSatisfacao>> {
  if (!clienteIds.length) return new Map();
  const linhas = await prisma.osAceite.findMany({
    where: { empresaId, situacao: "CONFIRMADO", avaliacao: { not: null }, ordemServico: { empresaId, clienteId: { in: clienteIds }, status: { not: "CANCELADA" }, ...filtroOrdens(quem) } },
    select: { avaliacao: true, ordemServico: { select: { clienteId: true } } },
  });
  return satisfacaoPorCliente(linhas.map((l) => ({ clienteId: l.ordemServico.clienteId, avaliacao: l.avaliacao })));
}
