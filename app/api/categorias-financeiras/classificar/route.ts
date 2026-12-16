import { NextRequest } from "next/server";
import { classificarCategorias } from "@/lib/financeiro/plano-categorias-server";
import { classificarSchema, json, respostaErro, sessaoPlano } from "@/lib/financeiro/plano-categorias-rotas";

/** Aba A classificar → "Aplicar": tipo e grupo das categorias marcadas (só as sem tipo; nenhuma conta muda) */
export async function POST(req: NextRequest) {
  const s = await sessaoPlano("editar");
  if ("resposta" in s) return s.resposta;
  try {
    const d = classificarSchema.parse(await req.json().catch(() => null));
    return json({ classificadas: await classificarCategorias(s.empresaId, d.itens) });
  } catch (e) { return respostaErro(e); }
}
