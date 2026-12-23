import { NextRequest } from "next/server";
import { schemaAlterarGrupoDre } from "@/lib/financeiro/grupos-dre";
import { alterarGrupoDre, excluirGrupoDre } from "@/lib/financeiro/grupos-dre-server";
import { json, respostaErro, sessaoPlano } from "@/lib/financeiro/plano-categorias-rotas";

/**
 * DRE gerencial: renomear, trocar de linha, trocar as categorias, mover para cima ou para baixo (PATCH) e excluir
 * (DELETE; as categorias voltam ao grupo do plano). Permissão de editar o plano de categorias; só a empresa de quem chama.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoPlano("editar");
  if ("resposta" in s) return s.resposta;
  try {
    const d = schemaAlterarGrupoDre.parse(await req.json().catch(() => null));
    await alterarGrupoDre(s.empresaId, (await params).id, d);
    return json({ ok: true });
  } catch (e) { return respostaErro(e); }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoPlano("editar");
  if ("resposta" in s) return s.resposta;
  try {
    await excluirGrupoDre(s.empresaId, (await params).id, s.usuarioId);
    return json({ ok: true });
  } catch (e) { return respostaErro(e); }
}
