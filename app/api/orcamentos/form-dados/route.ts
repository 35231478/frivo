import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { dadosNovoOrcamento } from "@/lib/orcamentos/form-dados";
import { limiteDeDesconto } from "@/lib/orcamentos/aprovacao-desconto-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";

/**
 * Dados do construtor de orçamento para abrir FORA da página /orcamentos/novo — a gaveta
 * "Criar orçamento" da OS. Mesma permissão de criar orçamento; OS de outra empresa = 404.
 * R5: `origemOsId` abre o orçamento que NASCE da OS (o cartão "Orçamento a fazer"); fora do escopo = 404.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("orcamentos", "criar");
  if (guard.erro) return guard.resposta;
  // Preço de venda: fica no escritório (decisão da coordenação, 01/01/2027)
  const doApp = bloqueioPainelTecnico(guard.session);
  if (doApp) return doApp;
  const empresaId = guard.session.user!.empresaId;
  const { searchParams } = new URL(req.url);
  const osId = searchParams.get("osId");
  const origemOsId = searchParams.get("origemOsId");
  for (const id of [osId, origemOsId]) {
    if (!id) continue;
    const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
    if (foraDoEscopo) return foraDoEscopo;
  }
  const dados = await dadosNovoOrcamento(empresaId, { clienteId: searchParams.get("clienteId"), osId, origemOsId });
  if ((osId && !dados.osInicial) || (origemOsId && !dados.osOrigem)) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ...dados, limiteDesconto: await limiteDeDesconto(guard.session.user!.id, guard.session.user!.role) });
}
