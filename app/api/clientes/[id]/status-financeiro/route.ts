import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { calcularStatusFinanceiroDetalhado, valorVencidoDoCliente } from "@/lib/status-financeiro";
import { perdasRecentesDoCliente } from "@/lib/financeiro/perda-estorno-server";
import { valoresDoCabecalho, veFinanceiroDoCliente } from "@/lib/clientes/cabecalho";
import { temModulo } from "@/lib/modulos/servidor";

type Params = { params: Promise<{ id: string }> };

/**
 * Retorna o status financeiro calculado do cliente (com base nas contas a
 * receber reais) e o total a receber nos próximos 30 dias.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "visualizar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const cliente = await prisma.cliente.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });

  const [dados, perdas12m] = await Promise.all([calcularStatusFinanceiroDetalhado(id, empresaId), perdasRecentesDoCliente(id, empresaId)]);
  // Caçada do financeiro FI-3: os valores (em atraso, a receber em 30 dias) só para quem vê o financeiro do cliente,
  // como na ficha; antes, quem só via Clientes lia os valores por esta rota
  const u = session.user!;
  const veFinanceiro = veFinanceiroDoCliente((m, a) => pode(u.permissoes, m, a, u.role)) && (await temModulo(empresaId, "financeiro"));
  const { emAtraso: _emAtraso, ...valores } = valoresDoCabecalho(dados, veFinanceiro);
  // Perdas nos últimos 12 meses: alerta informativo (não bloqueia) no cadastro e antes de atender. Caçada FI-8: o valor
  // em R$ só para quem vê o financeiro (a mesma regra da FI-3); quem atende vê só que houve perda
  const perdas = perdas12m && !veFinanceiro ? { qtd: perdas12m.qtd, ultimaEm: perdas12m.ultimaEm } : perdas12m;
  // O aviso da Nova OS (conta vencida), só para quem vê o financeiro
  const valorVencido = veFinanceiro ? await valorVencidoDoCliente(id, empresaId) : undefined;
  return NextResponse.json({ status: dados.status, ...valores, valorVencido, perdas12m: perdas });
}
