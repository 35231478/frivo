import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { arquivoImpostosNotas, tabelaImpostosNotas } from "@/lib/financeiro/impostos-notas";
import { impostosNotasDaEmpresa } from "@/lib/financeiro/impostos-notas-server";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar dos Impostos por nota fiscal (lib/financeiro/impostos-notas.ts) em PDF, planilha ou CSV, com o período e o
 * filtro do ISS da tela. A permissão é a da tela (Financeiro › Fiscal, módulo Fiscal); só a empresa de quem chama.
 * GET /api/financeiro/relatorios/impostos-notas?formato=pdf|xlsx|csv&iss=retido|recolher&mes=AAAA-MM (ou de/ate, periodo)
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  if (!pode(u.permissoes, "financeiro", "fiscal", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, "fiscal"))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const agora = new Date();
  const [r, empresa] = await Promise.all([
    impostosNotasDaEmpresa(u.empresaId, sp, agora),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);
  const tabela = tabelaImpostosNotas(r, {
    rotuloPeriodo: r.periodo.rotulo, filtro: r.filtro, situacao: r.situacao, cliente: r.cliente?.nome ?? null,
    arquivo: arquivoImpostosNotas(r.periodo.dias, r.periodo.mes),
  });
  return respostaTabela(formatoTabelaDaUrl(sp.formato), tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}
