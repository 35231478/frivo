import { NextResponse } from "next/server";
import { exigirDespesasCampo } from "@/lib/permissoes-server";
import { PERMISSOES_APROVAR_DESPESAS, destinoVisivel } from "@/lib/despesas-campo/acesso";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { soEscritorio } from "@/lib/execucao/despesas";
import { configDaEmpresa, previaDoReembolso } from "@/lib/reembolso/servidor";
import { podeVerDadosPagamento } from "@/lib/reembolso/pagamento";
import { contaSugeridaDaDespesa } from "@/lib/financeiro/despesa-campo-conta-server";
import { rotuloDoCentro } from "@/lib/financeiro/centros-custo";
import { centrosDaEmpresa } from "@/lib/financeiro/centros-custo-server";

type Params = { params: Promise<{ id: string }> };

/**
 * GET — antes de aprovar.
 *  - Do bolso: o dia do reembolso pela regra da empresa, a conta do grupo que já existe e para onde vai.
 *  - Pela empresa (decisão de 12/12): `{ empresa: { dia, contas, sugerida, centros, centroPadrao } }` — as contas e os
 *    cartões ativos para escolher quem pagou (a sugerida já marcada) e os centros de custo da conta já paga.
 */
export async function GET(_req: Request, { params }: Params) {
  const guard = await exigirDespesasCampo(PERMISSOES_APROVAR_DESPESAS);
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const { id } = await params;
  const empresaId = guard.session.user.empresaId;
  const d = await prisma.despesaCampo.findFirst({ where: { id, empresaId }, select: { tecnicoId: true, pagamento: true, pagamentoMeio: true, contaBancariaId: true, data: true } });
  if (!d) return NextResponse.json({ erro: "Despesa não encontrada. Atualize a página." }, { status: 404 });
  const cabecalhos = { headers: { "Cache-Control": "private, no-store" } };
  if (d.pagamento === "EMPRESA") {
    const [{ contas, sugerida }, centros, cfg] = await Promise.all([
      contaSugeridaDaDespesa(empresaId, d),
      centrosDaEmpresa(empresaId, prisma, { soAtivos: true }).then((l) => l.map((c) => ({ id: c.id, nome: rotuloDoCentro(c) }))),
      configDaEmpresa(empresaId),
    ]);
    const centroPadrao = cfg.centroCustoId && centros.some((c) => c.id === cfg.centroCustoId) ? cfg.centroCustoId : null;
    return NextResponse.json({ empresa: { dia: chaveDiaCivil(d.data), meio: d.pagamentoMeio, contas, sugerida, centros, centroPadrao } }, cabecalhos);
  }
  const previa = await previaDoReembolso(empresaId, d.tecnicoId);
  const u = guard.session.user;
  return NextResponse.json(previa && destinoVisivel(previa, podeVerDadosPagamento(u.permissoes, u.role)), cabecalhos);
}
