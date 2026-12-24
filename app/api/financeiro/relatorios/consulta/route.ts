import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { modulosDoCatalogo, podeAbrirRelatorio } from "@/lib/financeiro/relatorios";
import { personalizadoAberto } from "@/lib/financeiro/relatorios-personalizados-server";
import { modeloPorId } from "@/lib/relatorios/modelos";
import { relatorioMontado, tabelaDoMontado } from "@/lib/relatorios/montado-server";
import { exportarTabela } from "@/lib/relatorios/rota";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar dos relatórios do montador (lib/relatorios/modelos.ts) em PDF, planilha ou CSV, com o período, as pílulas e a
 * ordem da tela, sem a página. A permissão é a do relatório no catálogo; só a empresa de quem chama.
 * GET /api/financeiro/relatorios/consulta?modelo=<id>&formato=pdf|xlsx|csv&de=&ate=
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const modelo = modeloPorId(sp.modelo);
  if (!modelo) return NextResponse.json({ erro: "Relatório não encontrado. Atualize a página." }, { status: 404 });
  const modulos = await mapaDeModulos(u.empresaId, modulosDoCatalogo());
  if (!podeAbrirRelatorio(modelo.id, u, (m) => modulos[m] !== false)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const agora = new Date();
  const [r, personalizado] = await Promise.all([relatorioMontado(u.empresaId, modelo, sp, u, agora), personalizadoAberto(u, sp.personalizado, modelo.id)]);
  return exportarTabela(formatoTabelaDaUrl(sp.formato), tabelaDoMontado(r, personalizado?.nome), u, agora);
}
