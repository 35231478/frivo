import { NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { naoEncontrada, respostaFotoLink } from "@/lib/relatorio-os/foto-servir";

type Params = { params: Promise<{ id: string; ref: string }> };

/**
 * DOC-23 — uma foto do relatório interno da OS (Ordens › Relatório): /api/ordens/<id>/relatorio-foto/<ref>?tam=mini|cheia.
 * A mesma permissão e o mesmo escopo da página; a foto só sai se for desta OS e da empresa da sessão (a leitura filtra
 * pelas duas), senão a mesma 404. A página não leva mais as fotos dentro do HTML.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, ref } = await params;
  if (await escopoBarra("ordem", id)) return naoEncontrada(); // "Ver só os próprios": a OS de outra pessoa não existe
  return respostaFotoLink({ empresaId, ordemServicoId: id, atividadeId: null }, ref, req.nextUrl.searchParams.get("tam"));
}
