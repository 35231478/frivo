import { NextRequest } from "next/server";
import { schemaCriarGrupoDre } from "@/lib/financeiro/grupos-dre";
import { criarGrupoDre } from "@/lib/financeiro/grupos-dre-server";
import { json, respostaErro, sessaoPlano } from "@/lib/financeiro/plano-categorias-rotas";

/**
 * DRE gerencial (lacunas do Conta Azul): cria um grupo próprio da DRE. A permissão é a de editar o plano de categorias
 * (a mesma de Linhas da DRE); só a empresa de quem chama.
 * POST { nome, secao, categoriaIds } → 201 { id }
 */
export async function POST(req: NextRequest) {
  const s = await sessaoPlano("editar");
  if ("resposta" in s) return s.resposta;
  try {
    const d = schemaCriarGrupoDre.parse(await req.json().catch(() => null));
    return json(await criarGrupoDre(s.empresaId, d), 201);
  } catch (e) { return respostaErro(e); }
}
