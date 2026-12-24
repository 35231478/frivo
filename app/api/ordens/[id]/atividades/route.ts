import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { respostaRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { z } from "zod";
import { ErroTecnicos, INCLUDE_TECNICOS_ATIVIDADE, MSG_SEM_EXECUTOR, avisarTecnicosDaNova, especialidadesConformeEmpresa, lerDefinicao, lerVeiculo, resolverTecnicos, resolverVeiculo, tecnicosAoCriar } from "@/lib/atividade-tecnicos";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { concluidaTravada, MSG_CONCLUIDA_PEDE_REABRIR } from "@/lib/os/reabrir";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { conferirVinculos } from "@/lib/os/continuidade-server";
import { equipamentosDoCliente } from "@/lib/execucao/vinculos";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";

type Params = { params: Promise<{ id: string }> };

const atividadeSchema = z.object({
  titulo: z.string().min(1),
  tipoOsId: z.string().optional(),
  tecnicoId: z.string().optional(),
  dataAgendada: z.string().optional(),
  /** Prazo próprio da atividade: dia "AAAA-MM-DD" (vazio = sem prazo) */
  prazo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Prazo inválido. Confira o campo.").optional().or(z.literal("")),
  duracaoMin: z.number().optional(),
  observacao: z.string().optional(),
  status: z.string().optional(),
  /** A26: a atividade de que esta é a continuação (da mesma OS) */
  atividadeAnteriorId: z.string().min(1).optional(),
  /** A26: os equipamentos que a nova já leva (os pendentes marcados); `refazer`, os que entram de novo de propósito */
  equipamentoIds: z.array(z.string().min(1)).max(200).optional(),
  refazer: z.array(z.string().min(1)).max(200).optional(),
});

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  // SEG-03: criar atividade (e escolher quem executa) é do escritório; pelo app o técnico se colocava em qualquer OS
  const bloqueio = bloqueioPainelTecnico(session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id, { sessao: session }); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = session.user!.empresaId;

  const os = await prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { id: true, clienteId: true, status: true, statusManual: true, equipamentoId: true } });
  if (!os) return NextResponse.json({ erro: "Ordem de serviço não encontrada. Atualize a página." }, { status: 404 });
  // Atividade nova tira a OS de Concluída: pede "Reabrir OS" (na OS ajustada à mão a situação não anda sozinha)
  if (!os.statusManual && concluidaTravada(os.status, session.user!.permissoes, session.user!.role))
    return NextResponse.json({ erro: MSG_CONCLUIDA_PEDE_REABRIR }, { status: 403 });

  const body = await req.json();
  const parsed = atividadeSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  // A26: a anterior é da mesma OS; os equipamentos, do cliente da OS e ativos, cada um contando para uma atividade só
  const { atividadeAnteriorId } = parsed.data;
  if (atividadeAnteriorId && !(await prisma.atividadeOs.findFirst({ where: { id: atividadeAnteriorId, ordemServicoId: id, empresaId }, select: { id: true } }))) {
    return NextResponse.json({ erro: "A atividade anterior não é desta OS." }, { status: 400 });
  }
  let equipamentoIds = [...new Set(parsed.data.equipamentoIds ?? [])];
  // O equipamento da OS (o que o cliente escolheu no portal ou no QR Code) vai com a primeira atividade: sem isto, o
  // colaborador via "Nenhum equipamento nesta OS". Só o equipamento ativo
  if (parsed.data.equipamentoIds === undefined && !atividadeAnteriorId && os.equipamentoId && (await temModulo(empresaId, "equipamentos"))
    && !(await prisma.atividadeOs.count({ where: { ordemServicoId: id, empresaId } }))
    && !(await equipamentosDoCliente(empresaId, os.clienteId, [os.equipamentoId])).erro) equipamentoIds = [os.equipamentoId];
  const refazer = new Set((parsed.data.refazer ?? []).filter((x) => equipamentoIds.includes(x)));
  if (equipamentoIds.length) {
    if (!(await temModulo(empresaId, "equipamentos"))) return NextResponse.json({ erro: MSG_MODULO_DESLIGADO("equipamentos") }, { status: 403 });
    const { erro } = await equipamentosDoCliente(empresaId, os.clienteId, equipamentoIds);
    if (erro) return NextResponse.json({ erro }, { status: 400 });
    // a nova ainda não existe: nenhum equipamento está nela (o id "nova" não é de nenhuma atividade)
    const conf = await conferirVinculos(empresaId, id, "nova", equipamentoIds, [...refazer]);
    if (!conf.ok) return NextResponse.json({ erro: conf.erro, conflitos: conf.conflitos }, { status: conf.status });
  }
  // Quem executa (OBRIGATÓRIO): { tecnicoIds, responsavelId?, equipeId? } — o formato antigo (só tecnicoId) continua valendo.
  // Veículo: { veiculoId } escolhido, null = sem veículo, ausente = puxa o da equipe/colaborador.
  const def = lerDefinicao(body);
  const comErro = <T,>(p: Promise<T>) => p.then((v) => ({ v }), (e: unknown) => ({ e }));
  // As leituras saem juntas; as recusas seguem na ordem de sempre
  const [tipo, lidos] = await Promise.all([
    // Tipo de OS precisa ser da mesma empresa
    comErro(validarRefEmpresa("tipoOs", parsed.data.tipoOsId, empresaId, "Tipo de OS")),
    def ? comErro(resolverTecnicos(empresaId, def, parsed.data.tipoOsId || null, { exigir: true })) : null,
  ]);
  if ("e" in tipo) { const r = respostaRefEmpresa(tipo.e); if (r) return r; throw tipo.e; }
  if (!lidos) return NextResponse.json({ erro: MSG_SEM_EXECUTOR }, { status: 400 });
  let tecnicos: Awaited<ReturnType<typeof resolverTecnicos>>;
  let veiculoId: string | null;
  try {
    if ("e" in lidos) throw lidos.e;
    tecnicos = lidos.v;
    veiculoId = await resolverVeiculo(empresaId, lerVeiculo(body), tecnicos);
  } catch (e) { if (e instanceof ErroTecnicos) return NextResponse.json({ erro: e.message }, { status: 400 }); throw e; }

  const criada = await prisma.$transaction(async (tx) => {
   const a = await tx.atividadeOs.create({
    data: {
      empresaId,
      ordemServicoId: id,
      titulo: parsed.data.titulo,
      tipoOsId: parsed.data.tipoOsId || null,
      ...tecnicosAoCriar(tecnicos),
      veiculoId,
      dataAgendada: parsed.data.dataAgendada ? new Date(parsed.data.dataAgendada) : null,
      prazo: parsed.data.prazo ? new Date(parsed.data.prazo) : null,
      duracaoMin: parsed.data.duracaoMin ?? null,
      observacao: parsed.data.observacao || null,
      atividadeAnteriorId: atividadeAnteriorId ?? null,
    },
    select: { id: true },
   });
   avisarTecnicosDaNova(a.id, tecnicos);
   if (equipamentoIds.length) {
     await tx.atividadeEquipamento.createMany({ data: equipamentoIds.map((equipamentoId) => ({ atividadeId: a.id, equipamentoId, ...(refazer.has(equipamentoId) && { refazer: true }) })), skipDuplicates: true });
   }
   return a;
  });
  // O histórico e o status da OS são gravados antes de responder; a atividade que a tela recebe é lida ao mesmo tempo
  const [atividade] = await Promise.all([
    lerPorPartes({
      where: { id: criada.id },
      include: { tipoOs: { select: { id: true, nome: true, cor: true } }, ...INCLUDE_TECNICOS_ATIVIDADE },
    } satisfies Prisma.AtividadeOsFindUniqueOrThrowArgs, (x) => prisma.atividadeOs.findUniqueOrThrow(x), 2),
    prisma.osHistorico.create({
      data: {
        ordemServicoId: id, usuarioId: session.user!.id,
        acao: "Atividade adicionada",
        detalhes: `${parsed.data.titulo}${equipamentoIds.length ? ` (${equipamentoIds.length} ${equipamentoIds.length === 1 ? "equipamento" : "equipamentos"})` : ""}`,
      },
    }).then(() => sincronizarStatusOs(id, empresaId, session.user!.id)),
  ]);
  return NextResponse.json(await especialidadesConformeEmpresa(empresaId, atividade), { status: 201 });
}
