import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { arquivoDreCentros, tabelaDreCentros } from "@/lib/financeiro/dre-centros";
import { dreCentrosDaEmpresa } from "@/lib/financeiro/dre-centros-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { filtrosEmTexto } from "@/lib/relatorios/montador";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar da DRE por centro de custo (lib/financeiro/dre-centros.ts): o resumo por centro e a DRE, em PDF (abre no
 * navegador), planilha ou CSV, com o período da tela. A permissão é a da tela; só a empresa de quem chama.
 * GET /api/financeiro/relatorios/dre-centro-custo?formato=pdf|xlsx|csv&mes=AAAA-MM (ou de/ate, periodo/ref)
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, "financeiro"))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const agora = new Date();
  const [d, empresa] = await Promise.all([
    dreCentrosDaEmpresa(u.empresaId, sp, agora, undefined, { semFolha: semFolhaPara(u) }),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);
  const tabela = tabelaDreCentros(d, { rotuloPeriodo: d.periodo.rotulo, arquivo: arquivoDreCentros(d.periodo.dias ?? null, d.periodo.mes, d.base), base: d.base, filtros: filtrosEmTexto(d.filtros) });
  return respostaTabela(formatoTabelaDaUrl(sp.formato), tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}
