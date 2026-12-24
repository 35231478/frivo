/** As rotas dos relatórios do Fluxo de caixa e da DRE: o acesso (o mesmo da tela) e a resposta do Exportar */
import { NextResponse } from "next/server";
import type { Session } from "next-auth";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import type { FormatoTabela, RelatorioTabela } from "@/lib/relatorios/tabela";
import { respostaTabela } from "@/lib/relatorios/tabela-exportar";

type Usuario = NonNullable<Session["user"]>;

/** Quem abre os relatórios do Fluxo de caixa: a sessão, a permissão da tela e o módulo ligado */
export async function quemAbreRelatorio(): Promise<{ u: Usuario; recusa?: undefined } | { u?: undefined; recusa: NextResponse }> {
  const session = await auth();
  if (!session) return { recusa: NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 }) };
  const u = session.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) return { recusa: NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 }) };
  if (!(await temModulo(u.empresaId, "financeiro"))) return { recusa: NextResponse.json({ erro: "Módulo desligado. Ligue em Configurações › Módulos." }, { status: 403 }) };
  return { u };
}

/** O arquivo, com o logo e o nome da empresa de quem pede */
export async function exportarTabela(formato: FormatoTabela, tabela: RelatorioTabela, u: Usuario, agora: Date): Promise<Response> {
  const empresa = await prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, logo: true } });
  return respostaTabela(formato, tabela, { empresa: empresa?.nome ?? "", logo: empresa?.logo ?? null, agora, quem: u });
}
