import { NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaFotoDiario } from "@/lib/projetos/diario-server";

/**
 * GET — a foto de atendimento de uma atividade das OS da obra. `?tam=mini`: a miniatura da tela do diário (sem mandar a
 * foto inteira). Pede Projetos › Visualizar.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; fotoId: string }> }) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id, fotoId } = await params;
  return respostaFotoDiario(guard.session.user!.empresaId, id, fotoId, { miniatura: req?.nextUrl?.searchParams.get("tam") === "mini" });
}
