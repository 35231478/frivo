import { NextRequest } from "next/server";
import { categoriasPadraoDaEmpresa, salvarCategoriasPadrao } from "@/lib/financeiro/plano-categorias-server";
import { json, padraoSchema, respostaErro, sessaoPlano } from "@/lib/financeiro/plano-categorias-rotas";

/** Configurar categorias padrão: { operação: categoriaId } */
export async function GET() {
  const s = await sessaoPlano("listar");
  if ("resposta" in s) return s.resposta;
  return json({ padroes: await categoriasPadraoDaEmpresa(s.empresaId) });
}

export async function PUT(req: NextRequest) {
  const s = await sessaoPlano("editar");
  if ("resposta" in s) return s.resposta;
  try {
    const d = padraoSchema.parse(await req.json().catch(() => null));
    return json({ padroes: await salvarCategoriasPadrao(s.empresaId, d.padroes) });
  } catch (e) { return respostaErro(e); }
}
