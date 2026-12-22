import { NextRequest } from "next/server";
import { anexo, XLSX } from "@/lib/importacao/rotas";
import { exportarPlanilha } from "@/lib/projetos/planilha-server";
import { tratar } from "@/lib/projetos/rotas";
import { exigirPlanilha } from "@/lib/projetos/rotas-planilha";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";

/** GET — a planilha em Excel (capítulos, itens, subtotais e total). Projetos › Visualizar. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; planilha: string }> }) {
  const { id, planilha: p } = await params;
  const guard = await exigirPlanilha(p, "visualizar");
  if (guard.erro) return guard.resposta;
  return tratar(async () => {
    const { arquivo, nome } = await exportarPlanilha(guard.session.user!.empresaId, id, guard.planilha);
    await registrarExportacao(guard.session.user!, `Planilha do projeto (${nome.replace(/\.xlsx$/, "")})`, { formato: "xlsx" });
    return anexo(new Uint8Array(arquivo), XLSX, nome);
  });
}
