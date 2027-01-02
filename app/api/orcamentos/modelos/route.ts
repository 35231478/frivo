import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { orcamentoParaOFormulario } from "@/lib/orcamentos/inicial-server";
import { conteudoDoModeloSchema, conteudoDoOrcamento, NOME_REPETIDO, nomeDoModeloSchema } from "@/lib/orcamentos/modelos";
import { listaDeModelos, nomeRepetido } from "@/lib/orcamentos/modelos-server";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";

/** Os modelos de orçamento da empresa, pelo nome */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["orcamentos", "criar"], ["orcamentos", "editar"]]);
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await listaDeModelos(guard.session.user!.empresaId));
}

const corpo = z.object({ orcamentoId: z.string({ required_error: "Informe o orçamento." }).min(1).max(40), nome: nomeDoModeloSchema });

/** Salvar como modelo: o conteúdo sai do orçamento gravado, sem preço nem cliente. O orçamento não muda */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("orcamentos", "criar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const lido = corpo.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: lido.error.issues[0].message }, { status: 400 });
  const fora = await escopoBarra("orcamento", lido.data.orcamentoId);
  if (fora) return fora;
  const o = await orcamentoParaOFormulario(u.empresaId, lido.data.orcamentoId, { verCusto: false });
  if (!o) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });
  const conteudo = conteudoDoModeloSchema.safeParse(conteudoDoOrcamento(o.inicial));
  if (!conteudo.success) return NextResponse.json({ erro: conteudo.error.issues[0].message }, { status: 400 });
  try {
    const { id, nome } = await prisma.orcamentoModelo.create({ data: { empresaId: u.empresaId, nome: lido.data.nome, conteudo: conteudo.data, criadoPorId: u.id } });
    return NextResponse.json({ id, nome }, { status: 201 });
  } catch (e) {
    if (nomeRepetido(e)) return NextResponse.json({ erro: NOME_REPETIDO }, { status: 409 });
    throw e;
  }
}
