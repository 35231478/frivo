import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { nomesNoHistorico } from "@/lib/os/ficha/dados-novos-field";

/**
 * PUT { ids } (OS › Editar): os MARCADORES desta OS (OS igual ao Field, parte 7), a lista inteira de uma vez. Só os
 * marcadores da empresa contam; o antes e o depois ficam no Histórico.
 */
const corpoSchema = z.object({ ids: z.array(z.string().min(1)).max(50) });

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { empresaId, id: usuarioId } = guard.session.user;
  const os = await prisma.ordemServico.findFirst({
    where: { id, empresaId },
    select: { marcadores: { select: { marcador: { select: { id: true, nome: true, cor: true } } }, orderBy: { criadoEm: "asc" } } },
  });
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  const ids = [...new Set(corpo.data.ids)];
  // Só os da empresa; o que já estava marcado continua aceito mesmo desativado depois
  const antes = os.marcadores.map((m) => m.marcador);
  const validos = await prisma.osMarcador.findMany({
    where: { empresaId, id: { in: ids }, OR: [{ ativo: true }, { id: { in: antes.map((m) => m.id) } }] },
    select: { id: true, nome: true, cor: true },
  });
  if (validos.length !== ids.length) return NextResponse.json({ erro: "Marcador inválido. Escolha outro." }, { status: 400 });
  const depois = ids.map((m) => validos.find((v) => v.id === m)!);
  const sai = antes.filter((m) => !ids.includes(m.id)).map((m) => m.id);
  const entra = ids.filter((m) => !antes.some((a) => a.id === m));
  if (sai.length || entra.length) {
    await prisma.$transaction(async (tx) => {
      if (sai.length) await tx.osMarcadorVinculo.deleteMany({ where: { ordemServicoId: id, marcadorId: { in: sai } } });
      if (entra.length) await tx.osMarcadorVinculo.createMany({ data: entra.map((marcadorId) => ({ ordemServicoId: id, marcadorId, empresaId })), skipDuplicates: true });
      await tx.osHistorico.create({
        data: {
          ordemServicoId: id, usuarioId, acao: "Marcadores alterados", detalhes: `Marcadores: ${nomesNoHistorico(depois)}`,
          alteracoes: { mudancas: [{ campo: "Marcadores", antes: nomesNoHistorico(antes), depois: nomesNoHistorico(depois) }] },
        },
      });
    });
  }
  return NextResponse.json({ marcadores: depois });
}
