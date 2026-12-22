import { NextRequest } from "next/server";
import { linhasDreSchema } from "@/lib/financeiro/linhas-dre";
import { salvarLinhasDre } from "@/lib/financeiro/linhas-dre-server";
import { json, respostaErro, sessaoPlano } from "@/lib/financeiro/plano-categorias-rotas";

/**
 * DRE configurável (Relatórios, item 3): grava a linha da DRE das categorias e dos grupos. A permissão é a de editar
 * o plano de categorias; só a empresa de quem chama.
 * PUT { itens: [{ id, linhaDre: "CUSTOS" | … | null }] } → { alteradas }
 */
export async function PUT(req: NextRequest) {
  const s = await sessaoPlano("editar");
  if ("resposta" in s) return s.resposta;
  try {
    const d = linhasDreSchema.parse(await req.json().catch(() => null));
    return json({ alteradas: await salvarLinhasDre(s.empresaId, d.itens) });
  } catch (e) { return respostaErro(e); }
}
