import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { respostaPortaoPrestacao } from "@/lib/estoque/devolucao-server";
import { respostaPortaoConferencia } from "@/lib/materiais/conferencia-server";
import { faturarMateriaisDaOs } from "@/lib/contratos/materiais-campo-server";

/**
 * POST /api/ordens/[id]/materiais-campo/faturar — PJ4.2 (item 17), "Cobrança à parte": a fatura só dos materiais de
 * campo CONFERIDOS da OS de contrato (o contrato escolheu cobrar o material à parte). A mesma permissão e as mesmas
 * travas do "Faturar" da OS: Financeiro › Medições, "Ver só os próprios", prestação de contas do material e o pedido
 * do cliente. Nada fatura sozinho: é este pedido do escritório.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = guard.session.user!.empresaId;
  const portao = await respostaPortaoPrestacao(empresaId, id, "faturar");
  if (portao) return portao;
  // Ficha da OS, parte 5: com "Faturar espera a conferência", a OS a conferir não fatura (lib/os/conferencia)
  const aConferir = await respostaPortaoConferencia(empresaId, guard.session.user!, id);
  if (aConferir) return aConferir;
  const r = await faturarMateriaisDaOs({ empresaId, usuarioId: guard.session.user!.id, osId: id });
  if (r.tipo === "nao-encontrado") return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  if (r.tipo === "bloqueado" || r.tipo === "vazio") return NextResponse.json({ erro: r.erro }, { status: 400 });
  return NextResponse.json({ fatura: r.fatura, total: r.total, itens: r.itens }, { status: 201 });
}
