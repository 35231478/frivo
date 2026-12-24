import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { arquivoMargem, tabelaMargem } from "@/lib/financeiro/margem";
import { margemDaEmpresa } from "@/lib/financeiro/margem-server";
import { podeVerFolha } from "@/lib/financeiro/sigilo-folha";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar da Margem de lucro (lib/financeiro/margem.ts): a tabela da visão e o mês a mês, em PDF (abre
 * no navegador), planilha ou CSV, com o período, a visão e o item da tela. A permissão é a da tela (por técnico, também
 * Custo de pessoal); só a empresa de quem chama.
 * GET /api/financeiro/relatorios/margem?formato=pdf|xlsx|csv&visao=os|obra|contrato|cliente|tecnico&item=<id>&periodo=ano (ou mes, de/ate)
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, "financeiro"))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const agora = new Date();
  const [m, empresa] = await Promise.all([
    margemDaEmpresa(u.empresaId, sp, agora, undefined, podeVerFolha(u)),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);
  const tabela = tabelaMargem(m, { rotuloPeriodo: m.periodo.rotulo, arquivo: arquivoMargem(m.visao, m.periodo.dias, m.periodo.mes) });
  return respostaTabela(formatoTabelaDaUrl(sp.formato), tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}
