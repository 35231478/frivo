import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { arquivoSituacaoContratos, tabelaSituacaoContratos } from "@/lib/financeiro/situacao-contratos";
import { situacaoContratosDaEmpresa } from "@/lib/financeiro/situacao-contratos-server";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar da Situação dos contratos (lib/financeiro/situacao-contratos.ts) em PDF, planilha ou CSV, com o período e a
 * situação da tela. A permissão é a da tela (Contas a receber); só a empresa de quem chama.
 * GET /api/financeiro/relatorios/situacao-contratos?formato=pdf|xlsx|csv&situacao=vencido|aberto|pago&de=&ate= (ou mes, periodo)
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, "financeiro"))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const agora = new Date();
  const [s, empresa] = await Promise.all([
    situacaoContratosDaEmpresa(u.empresaId, sp, agora),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);
  const tabela = tabelaSituacaoContratos(s, { rotuloPeriodo: s.periodo.rotulo, arquivo: arquivoSituacaoContratos(s.periodo.dias, s.periodo.mes) });
  return respostaTabela(formatoTabelaDaUrl(sp.formato), tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}
