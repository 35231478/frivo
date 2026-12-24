import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { arquivoVendas } from "@/lib/financeiro/vendas-relatorios";
import { ROTULO_SITUACAO, tabelaRelacaoVendas } from "@/lib/financeiro/vendas-detalhe";
import { relacaoVendasDaEmpresa } from "@/lib/financeiro/vendas-relatorios-server";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar da Relação de vendas (lib/financeiro/vendas-detalhe.ts) em PDF, planilha ou CSV, com o período e os filtros
 * da tela, todas as vendas (sem a página). A permissão é a da tela (Contas a receber); só a empresa de quem chama.
 * GET /api/financeiro/relatorios/vendas-relacao?formato=pdf|xlsx|csv&de=&ate=&situacao=&vendedor=
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, "financeiro"))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const agora = new Date();
  const [r, empresa] = await Promise.all([
    relacaoVendasDaEmpresa(u.empresaId, sp, { exportar: true }, agora),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);
  const filtros = [
    ...(r.situacao ? [`Situação: ${ROTULO_SITUACAO[r.situacao]}`] : []),
    ...(r.nomeVendedor ? [`Vendedor: ${r.nomeVendedor}`] : []),
  ];
  const tabela = tabelaRelacaoVendas(r, { rotuloPeriodo: r.periodo.rotulo, filtros, arquivo: arquivoVendas("relacao-de-vendas", r.periodo.dias, r.periodo.mes) });
  return respostaTabela(formatoTabelaDaUrl(sp.formato), tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}
