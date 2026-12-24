import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { arquivoEstoque, BASE_ARQUIVO_GIRO, visaoGiroDaUrl, tabelaGiro } from "@/lib/estoque/relatorios-estoque";
import { giroDaEmpresa } from "@/lib/estoque/relatorios-estoque-server";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar do Giro de estoque e curva ABC (lib/estoque/relatorios-estoque.ts) em PDF, planilha ou CSV, com o período e a
 * classe da tela. A permissão é a da tela (Estoque › visualizar, quem vê custo); só a empresa de quem chama.
 * GET /api/estoque/relatorios/giro-abc?formato=pdf|xlsx|csv&visao=giro|abc&classe=A|B|C|sem&de=&ate= (ou mes, periodo)
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  if (!pode(u.permissoes, "estoque", "visualizar", u.role) || !usuarioVeCustoDeCompra(u)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  if (!(await temModulo(u.empresaId, "estoque"))) return NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 });

  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const agora = new Date(), visao = visaoGiroDaUrl(sp.visao);
  const [r, empresa] = await Promise.all([
    giroDaEmpresa(u.empresaId, sp, agora),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } }),
  ]);
  const tabela = tabelaGiro(r, { rotuloPeriodo: r.periodo.rotulo, classe: r.classe, visao, arquivo: arquivoEstoque(BASE_ARQUIVO_GIRO[visao], r.periodo.dias, r.periodo.mes) });
  return respostaTabela(formatoTabelaDaUrl(sp.formato), tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}
