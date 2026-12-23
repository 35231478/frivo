import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { pmocSchema } from "@/lib/pmoc";
import { ErroPmoc, artDoPmoc, dadosArt, mudancaDaArt, paraData, dadosB1, respostaErroPmoc, validarVinculos } from "@/lib/pmoc-server";
import { validarExecutorDoPlano } from "@/lib/pmoc-executor-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { rtEArtDoContrato } from "@/lib/pmoc-rt-art-do-contrato-server";

/** Cria um PMOC (sempre começa como Rascunho: publicar exige RT, ART e equipamentos). */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("pmoc", "criar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;

  const parsed = pmocSchema.safeParse(await req.json().catch(() => ({})));
  // Erro no campo: `campos` diz qual; o `erro` segue a 1ª mensagem de sempre
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const d = parsed.data;
  try {
    await validarVinculos(empresaId, d);
    // Item 2 (PMOC 12/2026): o plano ligado a um contrato herda o RT e a ART dele quando o pedido não traz os seus
    if (d.contratoId && (!d.rtNome?.trim() || (!d.artNumero?.trim() && !d.artId))) {
      const c = await rtEArtDoContrato(empresaId, d.contratoId);
      if (c && !d.rtNome?.trim() && c.rtNome) Object.assign(d, { responsavelTecnicoId: c.responsavelTecnicoId, rtNome: c.rtNome, rtCrea: d.rtCrea?.trim() ? d.rtCrea : c.rtCrea });
      if (c && !d.artNumero?.trim() && !d.artId && (c.artId || c.artNumero)) Object.assign(d, { artId: c.artId ?? undefined, artNumero: c.artNumero });
    }
    await validarExecutorDoPlano(empresaId, null, d);
    const artDoCadastro = await artDoPmoc(empresaId, d);
    const pmoc = await prisma.pmoc.create({
      data: {
        empresaId, criadoPorId: session.user!.id, status: "RASCUNHO",
        nome: d.nome, descricao: d.descricao || null, clienteId: d.clienteId, unidadeId: d.unidadeId,
        dataInicio: paraData(d.dataInicio), dataExpiracao: paraData(d.dataExpiracao),
        responsavelTecnicoId: d.responsavelTecnicoId, rtNome: d.rtNome, rtCrea: d.rtCrea, artNumero: d.artNumero,
        ...artDoCadastro, ...dadosArt(d), ...dadosB1(d),
      },
      select: { id: true },
    });
    const art = mudancaDaArt(d, null);
    if (art) await registrarHistorico(prisma, { pmocId: pmoc.id, usuarioId: session.user!.id, ...art });
    return NextResponse.json(pmoc, { status: 201 });
  } catch (e) {
    if (e instanceof ErroPmoc) return respostaErroPmoc(e);
    throw e;
  }
}
