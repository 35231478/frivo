import { juntarConfig, lerEnvio } from "@/lib/ao-mesmo-tempo/config";
import { prisma } from "@/lib/prisma";
import { NextRequest } from "next/server";
import { editarCategoria, excluirCategoria } from "@/lib/financeiro/plano-categorias-server";
import { editarSchema, json, respostaErro, sessaoPlano } from "@/lib/financeiro/plano-categorias-rotas";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const s = await sessaoPlano("editar");
  if ("resposta" in s) return s.resposta;
  try {
    const envio = lerEnvio(await req.json().catch(() => null)), { id } = await ctx.params;
    const lido = editarSchema.parse(envio.corpo);
    // 41ª volta: duas pessoas na mesma categoria: o que esta não mexeu fica como está gravado
    const gravada = envio.antes && await prisma.categoriaFinanceira.findFirst({ where: { id, empresaId: s.empresaId }, select: { nome: true, cor: true, codigo: true, grupoId: true } });
    const { dados, fica, mudou } = juntarConfig({ envio, lido, gravado: gravada || {}, rotulos: { nome: "Nome", cor: "Cor", codigo: "Código", grupoId: "Grupo" } });
    if (mudou) return json(mudou, 409);
    for (const c of fica) delete (dados as Record<string, unknown>)[c];
    return json(await editarCategoria(s.empresaId, id, dados));
  } catch (e) { return respostaErro(e); }
}

/** Grupo vazio e categoria sem uso saem de vez; categoria usada fica inativa */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const s = await sessaoPlano("inativar");
  if ("resposta" in s) return s.resposta;
  try {
    return json({ resultado: await excluirCategoria(s.empresaId, (await ctx.params).id, s.usuarioId) });
  } catch (e) { return respostaErro(e); }
}
