import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_SEM_TECNICO, tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { reclamacaoSchema } from "@/lib/ocorrencias/regras";
import { registrarOcorrencia } from "@/lib/ocorrencias/registrar-server";
import { respostaDoErro } from "@/lib/ocorrencias/api-server";

const schema = reclamacaoSchema.extend({ ordemServicoId: z.string().trim().min(1, "Informe a OS.").max(40) });

/**
 * A34 — a reclamação que o TÉCNICO ouviu em campo: vira ocorrência do tipo Reclamação (origem Técnico), do cliente da
 * OS, para quem trata reclamações. Só numa OS em que ele está (responsável ou da equipe de uma atividade); o técnico é
 * gravado como quem indicou (o Encarregado dele e, com a comissão por indicação ligada, o vendedor do orçamento).
 * Para o app chamar; nada muda nas telas do app.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.empresaId || !session.user.id) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const empresaId = session.user.empresaId;
  const tecnico = await tecnicoDaSessao(session);
  if (!tecnico) return NextResponse.json({ erro: MSG_SEM_TECNICO }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  const d = parsed.data;
  const os = await prisma.ordemServico.findFirst({
    where: {
      id: d.ordemServicoId, empresaId,
      atividades: { some: { OR: [{ tecnicoId: tecnico.id }, { tecnicosEquipe: { some: { tecnicoId: tecnico.id } } }] } },
    },
    select: { id: true, clienteId: true, unidadeId: true },
  });
  if (!os?.clienteId) return NextResponse.json({ erro: "OS não encontrada entre as suas." }, { status: 404 });
  const equipamentoId = d.equipamentoId && (await temModulo(empresaId, "equipamentos")) ? d.equipamentoId : null;
  try {
    const { id } = await registrarOcorrencia({
      empresaId, origem: "TECNICO", tipo: "RECLAMACAO", clienteId: os.clienteId, unidadeId: d.unidadeId ?? (equipamentoId ? null : os.unidadeId),
      equipamentoId, descricao: d.descricao, usuarioId: session.user.id, tecnicoId: tecnico.id, ordemServicoId: os.id,
      textoEvento: `Técnico (${tecnico.nome}): ${d.descricao.trim()}`,
    });
    return NextResponse.json({ id }, { status: 201 });
  } catch (e) {
    return respostaDoErro(e);
  }
}
