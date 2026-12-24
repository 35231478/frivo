import { quemEQuando } from "@/lib/ao-mesmo-tempo/repetida";
import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { itemCronogramaSchema } from "@/lib/pmoc-cronograma";
import { lerCronograma } from "@/lib/pmoc-cronograma-server";
import { atorDoCronograma, dadosDoItem, gerarAoSalvar, planoEditavel, validarExecutorDoItem, validarItem } from "@/lib/pmoc-cronograma-rotas";
import { erroDeValidacao } from "@/lib/forms/erros-server";

type Params = { params: Promise<{ id: string }> };

/** O cronograma do plano: itens, OS geradas e o que "Reagendar atividades" faria agora. */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const cronograma = await lerCronograma(id, guard.session.user!.empresaId);
  if (!cronograma) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(cronograma);
}

/** Novo item do cronograma. Com o plano publicado e vigente, as OS que faltam já são geradas. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const { pmoc, erro } = await planoEditavel(id, empresaId);
  if (erro) return erro;

  const parsed = itemCronogramaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const invalido = await validarItem(pmoc!, empresaId, parsed.data);
  if (invalido) return NextResponse.json({ erro: invalido }, { status: 400 });
  const executorInvalido = await validarExecutorDoItem(empresaId, parsed.data, pmoc);
  if (executorInvalido) return executorInvalido;

  const { fimSemana, ...igual } = dadosDoItem(parsed.data);
  // Dois cliques ou duas pessoas: com o plano travado, o item igual entra uma vez (em dobro, cada OS nasceria duas vezes)
  const jaTem = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM pmocs WHERE id = ${id} FOR UPDATE`;
    const outro = await tx.pmocCronograma.findFirst({ where: { pmocId: id, ativo: true, ...igual }, select: { criadoEm: true } });
    if (!outro) await tx.pmocCronograma.create({ data: { pmocId: id, fimSemana, ...igual } });
    return outro;
  });
  if (jaTem) return NextResponse.json({ erro: `Item igual já está no cronograma, incluído ${quemEQuando(null, jaTem.criadoEm)}.` }, { status: 409 });
  const gerado = await gerarAoSalvar(id, atorDoCronograma(guard.session));
  return NextResponse.json({ cronograma: await lerCronograma(id, empresaId), gerado }, { status: 201 });
}
