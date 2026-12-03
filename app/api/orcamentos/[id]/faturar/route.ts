import { NextRequest } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { faturarOrcamento } from "@/lib/faturamento/faturar-server";
import { lerCorpoFaturar, respostaFaturar } from "@/lib/faturamento/resposta";
import { escopoBarra } from "@/lib/escopo/proprios-server";

/**
 * "Faturar" o orçamento aprovado (com ou sem OS): cria a fatura (medição avulsa) já liberada para
 * a NFS-e e a conta a receber pelo líquido. Permissão: Financeiro › Medições. Empresa da sessão.
 * Já faturado (direto ou pela OS gerada dele) → devolve a fatura existente (jaExistia).
 * P5: corpo { parcial: { valor | percentual } } fatura só a parte; sem ele, fatura o saldo.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  // Loja de Módulos: ação sobre a proposta (cria a partir dela) — Orçamentos desligado = 403 com o módulo
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "orcamentos");
  if (semModulo) return semModulo;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = await lerCorpoFaturar(req);
  if (!corpo.ok) return corpo.resposta;
  const { parcelamento, parcial } = corpo;
  const r = await faturarOrcamento({ empresaId: guard.session.user!.empresaId, usuarioId: guard.session.user!.id, orcamentoId: id, parcelamento, parcial });
  return respostaFaturar(r, "Orçamento");
}
