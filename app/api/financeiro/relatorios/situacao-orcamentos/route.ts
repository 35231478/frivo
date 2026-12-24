import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { arquivoSituacaoOrcamentos, tabelaSituacaoOrcamentos } from "@/lib/financeiro/situacao-orcamentos";
import { situacaoOrcamentosDaEmpresa } from "@/lib/financeiro/situacao-orcamentos-server";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar da Situação dos orçamentos (lib/financeiro/situacao-orcamentos.ts) em PDF, planilha ou CSV, com o período e
 * a etapa da tela. Orçamentos › Visualizar, com o mesmo "Ver só os próprios" da tela; só a empresa de quem chama.
 * GET /api/financeiro/relatorios/situacao-orcamentos?formato=pdf|xlsx|csv&etapa=APROVADO&de=&ate= (ou mes, periodo)
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  if (!pode(u.permissoes, "orcamentos", "visualizar", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, "orcamentos"))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const agora = new Date();
  const [s, empresa] = await Promise.all([
    situacaoOrcamentosDaEmpresa(u.empresaId, u, sp, agora),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);
  const tabela = tabelaSituacaoOrcamentos(s, { rotuloPeriodo: s.periodo.rotulo, arquivo: arquivoSituacaoOrcamentos(s.periodo.dias, s.periodo.mes) });
  return respostaTabela(formatoTabelaDaUrl(sp.formato), tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}
