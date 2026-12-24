import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { arquivoCentros, tabelaCentros } from "@/lib/financeiro/centros-analise";
import { analiseCentrosDaEmpresa, lancamentosCentrosDaEmpresa } from "@/lib/financeiro/centros-analise-server";
import { arquivoLancamentosCentros, tabelaLancamentosCentros } from "@/lib/financeiro/centros-lancamentos";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { filtrosEmTexto } from "@/lib/relatorios/montador";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar da Análise por centros de custo (lib/financeiro/centros-analise.ts): o resumo por centro e o saldo mensal,
 * em PDF, planilha ou CSV, com o período, a data e as pílulas da tela. A permissão é a da tela; só a empresa de quem chama.
 * GET /api/financeiro/relatorios/analise-centros?formato=pdf|xlsx|csv&base=baixa&f_centro=<id>&periodo=ano (ou mes, de/ate)
 * Com visao=lancamentos (e tipo): a lista dos Lançamentos por categoria e centro de custo.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, "financeiro"))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const agora = new Date();
  if (sp.visao === "lancamentos") {
    const [l, emp] = await Promise.all([
      lancamentosCentrosDaEmpresa(u.empresaId, sp, { exportar: true, semFolha: semFolhaPara(u) }, agora),
      prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
    ]);
    const t = tabelaLancamentosCentros(l, { base: l.base, pilulas: filtrosEmTexto(l.pilulas), rotuloPeriodo: l.periodo.rotulo, arquivo: arquivoLancamentosCentros(l.periodo.dias, l.periodo.mes) });
    return respostaTabela(formatoTabelaDaUrl(sp.formato), t, { empresa: emp?.nome ?? "", logo: emp?.logo ?? null, agora, quem: u });
  }
  const [a, empresa] = await Promise.all([
    analiseCentrosDaEmpresa(u.empresaId, sp, agora, undefined, semFolhaPara(u)),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);
  const tabela = tabelaCentros(a, { base: a.base, filtros: filtrosEmTexto(a.filtros), rotuloPeriodo: a.periodo.rotulo, arquivo: arquivoCentros(a.periodo.dias, a.periodo.mes) });
  return respostaTabela(formatoTabelaDaUrl(sp.formato), tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}
