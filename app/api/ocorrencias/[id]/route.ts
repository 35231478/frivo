import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { exigirOcorrencias, respostaDoErro } from "@/lib/ocorrencias/api-server";
import { reclamacaoSchema } from "@/lib/ocorrencias/regras";
import { confirmarResolucao, detalheOcorrencia, editarOcorrencia, reabrir, resolverAMao } from "@/lib/ocorrencias/servidor";

type Params = { params: Promise<{ id: string }> };

/** A34 — GET: o histórico e as fotos do problema (a gaveta do painel). Só os tipos que a pessoa trata. */
export async function GET(_req: NextRequest, { params }: Params) {
  const g = await exigirOcorrencias();
  if (g.erro) return g.resposta;
  const { id } = await params;
  const d = await detalheOcorrencia(g.ator.empresaId, id, g.ator.tipos);
  if (!d) return NextResponse.json({ erro: "Pendência não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json(d);
}

const acaoSchema = z.discriminatedUnion("acao", [
  /** "Resolvida? Confirmar": sim resolve, não volta para a etapa em que estava */
  z.object({ acao: z.literal("confirmar"), resolvida: z.boolean() }),
  z.object({ acao: z.literal("resolver"), texto: z.string().trim().min(5, "Diga o que foi feito (pelo menos 5 letras).").max(2000, "No máximo 2.000 caracteres.") }),
  z.object({ acao: z.literal("reabrir") }),
  /** OP M5 (18/12): corrigir a descrição e o equipamento de uma pendência aberta */
  z.object({ acao: z.literal("editar"), descricao: reclamacaoSchema.shape.descricao, equipamentoId: z.string().trim().min(1).nullable() }),
]);

/** A34 — PATCH: confirmar a resolução, resolver à mão, reabrir ou editar (OP M5) */
export async function PATCH(req: NextRequest, { params }: Params) {
  const g = await exigirOcorrencias();
  if (g.erro) return g.resposta;
  const { id } = await params;
  const parsed = acaoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const a = parsed.data;
  try {
    if (a.acao === "confirmar") await confirmarResolucao(g.ator, id, a.resolvida);
    else if (a.acao === "resolver") await resolverAMao(g.ator, id, a.texto);
    else if (a.acao === "editar") await editarOcorrencia(g.ator, id, { descricao: a.descricao, equipamentoId: a.equipamentoId });
    else await reabrir(g.ator, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return respostaDoErro(e);
  }
}
