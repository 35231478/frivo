import type { AtividadeOs } from "@prisma/client";
import { ErroMudouAgora, compararEdicao, corpoMudou, type CampoAtual } from "@/lib/ao-mesmo-tempo/edicao";
import { quemEditouOs } from "@/lib/ao-mesmo-tempo/quem-server";
import { marcaDeConclusao } from "@/lib/os/conclusao-atividade";
import { marcaDeInicio } from "@/lib/tecnico/andamento";
import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { MSG_SO_AO_CONCLUIR, proximaManutencaoSchema, type ProximaManutencao } from "@/lib/retornos/regras";
import { combinarAoConcluir, conferirAoConcluir } from "@/lib/retornos/ao-concluir";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { respostaAcao, travaConclusao } from "@/lib/execucao/acoes";
import { MSG_FORA_DO_ESCOPO, escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { ErroTecnicos, INCLUDE_TECNICOS_ATIVIDADE, especialidadesConformeEmpresa, gravarTecnicos, lerDefinicao, lerVeiculo, resolverTecnicos, resolverVeiculo } from "@/lib/atividade-tecnicos";
import { agendarPush, notificarReagendamento } from "@/lib/push/eventos";
import { notificarVisitaCancelada, notificarVisitaVoltou, retratoDasVisitas } from "@/lib/push/visita-cancelada";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { chaveDiaCivil, horaBR } from "@/lib/fuso";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { travaIniciarAtividade } from "@/lib/pedido-cliente/server";
import { travaDosFormularios } from "@/lib/formularios/tipo-os-server";
import { congelarAoConcluir } from "@/lib/projetos/apontamentos-server";
import { CONCLUSAO_MAX, conferirHorarios } from "@/lib/os/ficha/editar-atividade";
import { formatarDataHora } from "@/lib/utils";
import { diaNoHistorico, mudancasDeQuemExecuta, mudancasEntre } from "@/lib/os/ficha/historico-field";
import { ROTULO_ESTADO_ATIVIDADE } from "@/lib/os/estado-atividade";
import { recusaDeExcluir, textosDoRegistro } from "@/lib/os/registro-atividade";
import { registroDaAtividade } from "@/lib/os/registro-atividade-server";
import { concluidaTravada, MSG_CONCLUIDA_PEDE_REABRIR, MSG_USE_REABRIR } from "@/lib/os/reabrir";
import { EVENTO_CHEGADA } from "@/lib/os/aviso-chegada";

type Params = { params: Promise<{ id: string; atividadeId: string }> };
const NOME = { select: { id: true, nome: true } } as const;
const SELECT_QUEM_EXECUTA = { tecnico: NOME, tecnicosEquipe: { select: { tecnico: NOME } }, equipe: NOME, equipes: { select: { equipe: NOME } } } as const;

/** O que o "Editar atividade" grava, como está agora (lib/ao-mesmo-tempo/edicao) */
async function camposDaAtividade(a: AtividadeOs, executores: string): Promise<Record<string, CampoAtual>> {
  const [tipo, classe, veiculo, tecnicos] = await Promise.all([
    a.tipoOsId ? prisma.tipoOs.findUnique({ where: { id: a.tipoOsId }, select: { nome: true } }) : null,
    a.classificacaoId ? prisma.classificacaoAtividade.findUnique({ where: { id: a.classificacaoId }, select: { nome: true } }) : null,
    a.veiculoId ? prisma.veiculo.findUnique({ where: { id: a.veiculoId }, select: { placa: true } }) : null,
    executores ? prisma.tecnico.findMany({ where: { id: { in: executores.split(",") } }, select: { nome: true }, orderBy: { nome: "asc" } }) : [],
  ]);
  const quando = (d: Date | null) => (d ? formatarDataHora(d) : null);
  return {
    status: { rotulo: "Situação", valor: a.status, texto: ROTULO_ESTADO_ATIVIDADE[a.status as keyof typeof ROTULO_ESTADO_ATIVIDADE] ?? a.status },
    titulo: { rotulo: "Título", valor: a.titulo },
    tipoOsId: { rotulo: "Tipo de OS", valor: a.tipoOsId, texto: tipo?.nome ?? null },
    classificacaoId: { rotulo: "Classificação", valor: a.classificacaoId, texto: classe?.nome ?? null },
    executores: { rotulo: "Colaboradores", valor: executores, texto: tecnicos.map((t) => t.nome).join(", ") },
    veiculoId: { rotulo: "Veículo", valor: a.veiculoId, texto: veiculo?.placa ?? null },
    dataAgendada: { rotulo: "Data agendada", valor: a.dataAgendada, texto: quando(a.dataAgendada), tipo: "instante" },
    prazo: { rotulo: "Prazo", valor: a.prazo, tipo: "dia" },
    duracaoMin: { rotulo: "Duração (min)", valor: a.duracaoMin, tipo: "numero" },
    observacao: { rotulo: "Observação", valor: a.observacao },
    iniciadaEm: { rotulo: "Início", valor: a.iniciadaEm, texto: quando(a.iniciadaEm), tipo: "instante" },
    concluidaEm: { rotulo: "Conclusão", valor: a.concluidaEm, texto: quando(a.concluidaEm), tipo: "instante" },
    relatorioConclusao: { rotulo: "Descrição da conclusão", valor: a.relatorioConclusao },
  };
}

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "concluir"]]);
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id, atividadeId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = session.user!.empresaId;
  const body = await req.json();

  const existente = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, ordemServicoId: id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  // Modo técnico: só as atividades dele
  const escopo = escopoDaSessao(session);
  if (escopo.restrito && !(await prisma.atividadeOs.findFirst({ where: { id: atividadeId, ...filtroEscopo(escopo) }, select: { id: true } })))
    return NextResponse.json({ erro: MSG_FORA_DO_ESCOPO }, { status: 403 });

  // Duas pessoas na mesma atividade: a tela manda só o que mudou; o campo que as duas mudaram, pergunta antes de gravar
  const conferir = !!body?.antes && body.gravarPorCima !== true;
  if (body?.antes) {
    const outrosDaVisita = Array.isArray(body.tecnicoIds) ? await prisma.atividadeTecnico.findMany({ where: { atividadeId }, select: { tecnicoId: true } }) : [];
    const executores = (ids: unknown[]) => [...new Set(ids.filter((x): x is string => typeof x === "string"))].sort().join();
    const enviado = { ...body, ...(Array.isArray(body.tecnicoIds) && { executores: executores(body.tecnicoIds) }) };
    const { conflitos, intocados } = compararEdicao(
      { ...body.antes, ...(Array.isArray(body.antes.tecnicoIds) && { executores: executores(body.antes.tecnicoIds) }) },
      enviado, await camposDaAtividade(existente, executores([existente.tecnicoId, ...outrosDaVisita.map((o) => o.tecnicoId)])),
    );
    if (conferir && conflitos.length) return NextResponse.json(corpoMudou(await quemEditouOs(id, { atividadeId }), conflitos), { status: 409 });
    for (const campo of intocados) delete body[campo];
    // Quem executa vai inteiro na tela: a troca que a outra pessoa fez fica inteira
    if (intocados.includes("executores")) for (const campo of ["tecnicoIds", "responsavelId", "equipeId", "equipeIds"]) delete body[campo];
  }
  const { status, titulo, tipoOsId, tecnicoId, dataAgendada, duracaoMin, observacao, resumo, prazo } = body;
  // REABRIR OS (19/12): tirar a atividade de Concluída só pelo "Reabrir" (permissão própria, motivo no histórico,
  // descarte do que a conclusão gerou e trava do que já saiu da empresa; POST /api/ordens/[id]/reabrir)
  if (existente.status === "CONCLUIDA" && status !== undefined && status !== "CONCLUIDA")
    return NextResponse.json({ erro: MSG_USE_REABRIR }, { status: 409 });
  // Decisão de 22/12: retomar uma atividade cancelada tira a OS de Concluída, então também pede "Reabrir OS"
  if (status !== undefined && status !== existente.status && !["CONCLUIDA", "CANCELADA"].includes(status)) {
    const os = await prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { status: true, statusManual: true } });
    if (os && !os.statusManual && concluidaTravada(os.status, session.user!.permissoes, session.user!.role))
      return NextResponse.json({ erro: MSG_CONCLUIDA_PEDE_REABRIR }, { status: 403 });
  }
  if (prazo !== undefined && prazo !== null && prazo !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(String(prazo)))
    return NextResponse.json({ erro: "Prazo inválido. Confira o campo." }, { status: 400 });

  // Editar os dados da atividade exige "editar"; quem só pode "concluir" (execução em campo)
  // continua podendo mudar o status e o resumo.
  const def = lerDefinicao(body);
  const veiculoPedido = lerVeiculo(body);
  // Parte 2 do "igual ao Field": o escritório ajusta o início e a conclusão ("Ajuste se necessário") e escreve a
  // descrição da conclusão, como no Editar atividade do Field
  const { iniciadaEm, concluidaEm, relatorioConclusao } = body;
  // Parte 7: a Classificação (lista da empresa; "" ou null tira)
  const classificacaoId: string | null | undefined = body.classificacaoId === undefined ? undefined : (body.classificacaoId || null);
  const editandoDados = [titulo, tipoOsId, tecnicoId, dataAgendada, duracaoMin, observacao, def, veiculoPedido, prazo, iniciadaEm, concluidaEm, relatorioConclusao, classificacaoId].some((v) => v !== undefined);
  if (editandoDados) {
    if (!pode(session.user!.permissoes, "ordens", "editar", session.user!.role))
      return NextResponse.json({ erro: "Sem permissão para editar a atividade. Fale com o administrador." }, { status: 403 });
    if (relatorioConclusao !== undefined && relatorioConclusao !== null && (typeof relatorioConclusao !== "string" || relatorioConclusao.length > CONCLUSAO_MAX))
      return NextResponse.json({ erro: `A descrição da conclusão tem no máximo ${CONCLUSAO_MAX} caracteres.` }, { status: 400 });
    if (titulo !== undefined && !String(titulo).trim())
      return NextResponse.json({ erro: "Informe o título da atividade." }, { status: 400 });
    // Tipo de OS e técnico precisam ser da mesma empresa
    if (tipoOsId && !(await prisma.tipoOs.findFirst({ where: { id: tipoOsId, empresaId }, select: { id: true } })))
      return NextResponse.json({ erro: "Tipo de OS inválido. Escolha outro." }, { status: 400 });
    if (classificacaoId && (typeof classificacaoId !== "string" || !(await prisma.classificacaoAtividade.findFirst({ where: { id: classificacaoId, empresaId }, select: { id: true } }))))
      return NextResponse.json({ erro: "Classificação inválida. Atualize a página e tente de novo." }, { status: 400 });
  }
  // Quem executa (o responsável vira o tecnico_id; os demais, atividade_tecnicos). Ao salvar a
  // composição ela é OBRIGATÓRIA — mudar só o status (execução em campo) segue sem exigir nada,
  // então atividades antigas sem executor não quebram.
  let tecnicos: Awaited<ReturnType<typeof resolverTecnicos>> | null = null;
  // Veículo desta atividade: só muda quando enviado (null = sem veículo). Não mexe no vínculo padrão.
  let veiculoId: string | null | undefined;
  const antes = def ? await prisma.atividadeTecnico.findMany({ where: { atividadeId }, select: { tecnicoId: true } }) : [];
  const executavaAntes = def ? await prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: SELECT_QUEM_EXECUTA }) : null;
  try {
    if (def) {
      const tipoFinal = tipoOsId !== undefined ? (tipoOsId || null) : existente.tipoOsId;
      // Quem já está na atividade segue aceito mesmo se foi inativado (só vínculo novo exige ativo)
      const vinculosAtuais = {
        tecnicoIds: [existente.tecnicoId, ...antes.map((a) => a.tecnicoId)].filter((x): x is string => !!x),
        equipeId: existente.equipeId,
        // A9: as equipes já escolhidas continuam aceitas mesmo inativadas depois
        equipeIds: (await prisma.atividadeEquipe.findMany({ where: { atividadeId }, select: { equipeId: true } })).map((e) => e.equipeId),
      };
      tecnicos = await resolverTecnicos(empresaId, def, tipoFinal, { exigir: true, vinculosAtuais });
    }
    if (veiculoPedido !== undefined) veiculoId = await resolverVeiculo(empresaId, veiculoPedido, { responsavel: null, equipeId: null });
  } catch (e) { if (e instanceof ErroTecnicos) return NextResponse.json({ erro: e.message }, { status: 400 }); throw e; }

  // Trava da conclusão: pelo menos 1 equipamento ATENDIDO e, em cada atendido, o checklist do tipo
  // respondido (com a foto/observação que o item pede) e o formulário obrigatório preenchido. A
  // mensagem diz exatamente o que falta, equipamento por equipamento.
  if (status === "CONCLUIDA" && existente.status !== "CONCLUIDA") {
    const trava = await travaConclusao(empresaId, id, atividadeId);
    if (trava) return respostaAcao(trava);
  }
  // RP2: a próxima manutenção combinada no Concluir (opcional; um aviso, não uma OS). Tudo conferido ANTES de concluir
  let proxima: ProximaManutencao | null = null;
  if (body.proximaManutencao !== undefined && body.proximaManutencao !== null) {
    if (status !== "CONCLUIDA" || existente.status === "CONCLUIDA") return NextResponse.json({ erro: MSG_SO_AO_CONCLUIR }, { status: 400 });
    const desligado = await exigirModuloNaApi(empresaId, "retornos");
    if (desligado) return desligado;
    if (!pode(session.user!.permissoes, "retornos", "gerenciar", session.user!.role))
      return NextResponse.json({ erro: "Sem permissão para combinar a próxima manutenção. Fale com o administrador." }, { status: 403 });
    const lida = proximaManutencaoSchema.safeParse(body.proximaManutencao);
    if (!lida.success) return NextResponse.json({ erro: lida.error.issues[0]?.message ?? "Próxima manutenção inválida. Confira o campo." }, { status: 400 });
    const conferida = await conferirAoConcluir(empresaId, id, lida.data);
    if (!conferida.ok) return NextResponse.json({ erro: conferida.erro }, { status: conferida.status });
    proxima = lida.data;
  }
  // Começar (Em andamento): o cliente que exige o pedido dele antes da execução trava aqui também (lib/pedido-cliente)
  if (status === "EM_ANDAMENTO" && existente.status !== "EM_ANDAMENTO") {
    const semPedido = await travaIniciarAtividade(empresaId, atividadeId);
    if (semPedido) return NextResponse.json({ erro: semPedido }, { status: 409 });
    // O formulário do tipo de OS obrigatório ao iniciar (na reabertura, a atividade já tinha começado)
    const semFormulario = existente.status === "AGENDADA" ? await travaDosFormularios(empresaId, atividadeId, "iniciar") : null;
    if (semFormulario) return NextResponse.json({ erro: semFormulario, faltaFormulario: true }, { status: 422 });
  }

  const horarios = iniciadaEm !== undefined || concluidaEm !== undefined
    ? conferirHorarios({ status: status ?? existente.status, iniciadaEm, concluidaEm, iniciadaAntes: existente.iniciadaEm, concluidaAntes: existente.concluidaEm }, new Date())
    : null;
  if (horarios && !horarios.ok) return NextResponse.json({ erro: horarios.erro }, { status: 400 });

  const data: any = {};
  // Concluir grava a data da conclusão; reabrir limpa (Desempenho: "no prazo")
  // O que já foi feito e falta concluir tem as horas reais desde a abertura (lib/os/ja-feita): elas ficam
  const informada = existente.status === "CONCLUIDA" ? null : existente.concluidaEm;
  if (status !== undefined) Object.assign(data, { status }, marcaDeConclusao(existente.status, status, new Date(), informada), informada ? {} : marcaDeInicio(existente.status, status));
  if (titulo !== undefined) data.titulo = titulo;
  if (tipoOsId !== undefined) data.tipoOsId = tipoOsId || null;
  if (classificacaoId !== undefined) data.classificacaoId = classificacaoId;
  if (veiculoId !== undefined) data.veiculoId = veiculoId;
  if (dataAgendada !== undefined) data.dataAgendada = dataAgendada ? new Date(dataAgendada) : null;
  // A hora mudou (não só o dia): a visita passa a ter hora marcada — deixa de ser "sem horário". Mudar só o
  // dia mantém o meio-dia do gerador, e a visita continua sem horário (a gaveta do calendário faz o mesmo).
  if (data.dataAgendada && !Number.isNaN(data.dataAgendada.getTime()) && existente.semHorario && (!existente.dataAgendada || horaBR(data.dataAgendada) !== horaBR(existente.dataAgendada)))
    data.semHorario = false;
  if (duracaoMin !== undefined) data.duracaoMin = duracaoMin;
  if (prazo !== undefined) data.prazo = prazo ? new Date(prazo) : null;
  if (observacao !== undefined) data.observacao = observacao;
  if (resumo !== undefined) data.resumo = resumo;
  if (relatorioConclusao !== undefined) data.relatorioConclusao = relatorioConclusao ? String(relatorioConclusao) : null;
  // o ajuste à mão vale mais que a marca automática do mesmo salvar (concluir agora e acertar a hora junto)
  if (horarios?.ok && horarios.iniciadaEm !== undefined) data.iniciadaEm = horarios.iniciadaEm;
  if (horarios?.ok && horarios.concluidaEm !== undefined) data.concluidaEm = horarios.concluidaEm;

  // Cancelar só a visita: quem ia recebe "Não precisa mais ir" (o retrato leva quem estava nela antes desta gravação)
  const cancelando = status === "CANCELADA" && existente.status !== "CANCELADA";
  const retrato = cancelando ? await retratoDasVisitas(prisma, empresaId, { id: atividadeId }) : [];
  const gravar = () => prisma.$transaction(async (tx) => {
    if (conferir) {
      // Travada: se outra gravação entrou depois da leitura lá em cima, esta não passa por cima dela
      await tx.$executeRaw`SELECT id FROM atividades_os WHERE id = ${atividadeId} FOR UPDATE`;
      const agora = await tx.atividadeOs.findUniqueOrThrow({ where: { id: atividadeId }, select: { atualizadoEm: true } });
      if (agora.atualizadoEm.getTime() !== existente.atualizadoEm.getTime()) throw new ErroMudouAgora();
    }
    if (status !== undefined && status !== existente.status) {
      // A situação só muda a partir da que esta pessoa viu: se o app ou outra pessoa mudou antes, nada é gravado
      const { count } = await tx.atividadeOs.updateMany({ where: { id: atividadeId, status: existente.status }, data });
      if (!count) return null;
    } else if (Object.keys(data).length) await tx.atividadeOs.update({ where: { id: atividadeId }, data });
    const novos = tecnicos ? await gravarTecnicos(tx, atividadeId, tecnicos) : [];
    // Data mudou: os técnicos da atividade recebem o push (depois da resposta; relê a data gravada)
    if (data.dataAgendada !== undefined) agendarPush(() => notificarReagendamento(empresaId, atividadeId, existente.dataAgendada, novos));
    return tx.atividadeOs.findUniqueOrThrow({
      where: { id: atividadeId },
      include: { tipoOs: { select: { id: true, nome: true, cor: true } }, classificacao: { select: { id: true, nome: true } }, ...INCLUDE_TECNICOS_ATIVIDADE, respostas: { include: { campo: true } } },
    });
  });
  let gravada: Awaited<ReturnType<typeof gravar>>;
  try { gravada = await gravar(); } catch (e) {
    if (e instanceof ErroMudouAgora) return NextResponse.json(corpoMudou(await quemEditouOs(id, { atividadeId, desde: existente.atualizadoEm })), { status: 409 });
    throw e;
  }
  if (!gravada) return NextResponse.json({ erro: await fraseSituacaoMudou(atividadeId) }, { status: 409 });
  const atualizado = gravada;
  if (cancelando) agendarPush(() => notificarVisitaCancelada(empresaId, retrato));
  // Voltou depois de cancelada: quem tinha sido avisado de que não precisava ir recebe que voltou
  if (status !== undefined && status !== "CANCELADA" && existente.status === "CANCELADA") agendarPush(() => notificarVisitaVoltou(empresaId, { atividadeId }));
  const mudouEquipe = !!tecnicos && (
    tecnicos.responsavel !== existente.tecnicoId || tecnicos.equipeId !== existente.equipeId
    || [...tecnicos.outros].sort().join() !== antes.map((a) => a.tecnicoId).sort().join()
  );

  if (editandoDados) {
    const mudou = [
      titulo !== undefined && titulo !== existente.titulo && "título",
      tipoOsId !== undefined && (tipoOsId || null) !== existente.tipoOsId && "tipo de OS",
      classificacaoId !== undefined && classificacaoId !== existente.classificacaoId && "classificação",
      mudouEquipe && "técnicos/equipe",
      veiculoId !== undefined && veiculoId !== existente.veiculoId && "veículo",
      dataAgendada !== undefined && "data agendada",
      prazo !== undefined && String(prazo || "") !== (existente.prazo ? chaveDiaCivil(existente.prazo) : "") && "prazo",
      duracaoMin !== undefined && duracaoMin !== existente.duracaoMin && "duração",
      observacao !== undefined && observacao !== existente.observacao && "observação",
    ].filter(Boolean);
    if (mudou.length) {
      // Como no Field: o antes e o depois dos campos simples (o tipo segue só no texto)
      const mudancas = mudancasEntre(
        { titulo: existente.titulo, dataAgendada: existente.dataAgendada, prazo: existente.prazo, duracaoMin: existente.duracaoMin, observacao: existente.observacao } as Record<string, unknown>,
        { titulo: atualizado.titulo, dataAgendada: atualizado.dataAgendada, prazo: atualizado.prazo, duracaoMin: atualizado.duracaoMin, observacao: atualizado.observacao },
        { titulo: "Título", dataAgendada: "Data agendada", prazo: "Prazo", duracaoMin: "Duração (min)", observacao: "Observação" },
        (campo, v) => campo === "dataAgendada" ? (v ? formatarDataHora(v as Date) : "vazio")
          : campo === "prazo" ? diaNoHistorico(v as Date | null)
          : v === null || v === undefined || v === "" ? "vazio" : String(v),
      );
      // Parte 7: a Classificação, pelo nome (antes e depois)
      if (classificacaoId !== undefined && classificacaoId !== existente.classificacaoId) {
        const anterior = existente.classificacaoId ? await prisma.classificacaoAtividade.findFirst({ where: { id: existente.classificacaoId, empresaId }, select: { nome: true } }) : null;
        mudancas.push({ campo: "Classificação", antes: anterior?.nome ?? "vazio", depois: atualizado.classificacao?.nome ?? "vazio" });
      }
      // Quem saiu e quem entrou, pelo nome: "técnicos/equipe" sozinho não dizia para quem a visita foi passada
      if (mudouEquipe && executavaAntes) mudancas.push(...mudancasDeQuemExecuta(executavaAntes, atualizado));
      await prisma.osHistorico.create({
        data: {
          ordemServicoId: id, usuarioId: session.user!.id, acao: "Atividade editada", detalhes: `"${atualizado.titulo}": ${mudou.join(", ")}`,
          alteracoes: { atividadeId, mudancas },
        },
      });
    }
  }

  // Projetos (O-3): concluiu pelo escritório uma atividade de OS de obra: o custo por hora fica congelado (sem travar)
  if (status === "CONCLUIDA" && existente.status !== "CONCLUIDA") {
    await congelarAoConcluir(empresaId, atividadeId, session.user!.id ?? null)
      .catch((e) => { console.error("[projetos] custo por hora não congelado", e); return false; });
  }

  // O ajuste dos horários fica no histórico (antes → depois)
  const mudou = (antes: Date | null, depois: Date | null | undefined) => depois !== undefined && (antes?.getTime() ?? null) !== (depois?.getTime() ?? null);
  const hora = (d: Date | null | undefined) => (d ? formatarDataHora(d) : "vazio");
  const trocas = [
    horarios?.ok && mudou(existente.iniciadaEm, horarios.iniciadaEm) ? `início ${hora(existente.iniciadaEm)} → ${hora(horarios.iniciadaEm)}` : null,
    horarios?.ok && mudou(existente.concluidaEm, horarios.concluidaEm) ? `conclusão ${hora(existente.concluidaEm)} → ${hora(horarios.concluidaEm)}` : null,
  ].filter(Boolean);
  if (trocas.length) {
    await prisma.osHistorico.create({
      data: {
        ordemServicoId: id, usuarioId: session.user!.id, acao: "Horários da atividade ajustados", detalhes: `"${existente.titulo}": ${trocas.join("; ")}`,
        alteracoes: {
          atividadeId,
          mudancas: [
            ...(horarios?.ok && mudou(existente.iniciadaEm, horarios.iniciadaEm) ? [{ campo: "Início", antes: hora(existente.iniciadaEm), depois: hora(horarios.iniciadaEm) }] : []),
            ...(horarios?.ok && mudou(existente.concluidaEm, horarios.concluidaEm) ? [{ campo: "Conclusão", antes: hora(existente.concluidaEm), depois: hora(horarios.concluidaEm) }] : []),
          ],
        },
      },
    });
  }

  if (status && status !== existente.status) {
    await prisma.osHistorico.create({
      data: {
        ordemServicoId: id, usuarioId: session.user!.id,
        acao: "Status da atividade alterado",
        detalhes: `"${existente.titulo}": ${existente.status} → ${status}`,
        alteracoes: { atividadeId, mudancas: [{ campo: "Status", antes: ROTULO_ESTADO_ATIVIDADE[existente.status as keyof typeof ROTULO_ESTADO_ATIVIDADE] ?? existente.status, depois: ROTULO_ESTADO_ATIVIDADE[status as keyof typeof ROTULO_ESTADO_ATIVIDADE] ?? status }] },
      },
    });
  }

  await sincronizarStatusOs(id, empresaId, session.user!.id);
  const resposta = await especialidadesConformeEmpresa(empresaId, atualizado);
  if (!proxima) return NextResponse.json(resposta);
  // A atividade já concluiu: uma falha aqui não desfaz a conclusão, só avisa (dá para combinar na ficha do cliente)
  const combinado = await combinarAoConcluir({ empresaId, nome: session.user!.name ?? "Usuário" }, id, atividadeId, proxima)
    .catch((e) => { console.error("[retornos] combinar ao concluir", e); return null; });
  const retornoProgramado = combinado?.ok
    ? { dataPrevista: combinado.dataPrevista }
    : { erro: `${combinado?.erro ?? "Não foi possível combinar a próxima manutenção. Tente de novo."} A atividade foi concluída.` };
  return NextResponse.json({ ...resposta, retornoProgramado });
}

/** "A atividade já está Concluída, por outra pessoa. Recarregue a página para continuar." */
async function fraseSituacaoMudou(atividadeId: string) {
  const a = await prisma.atividadeOs.findUnique({ where: { id: atividadeId }, select: { status: true } });
  if (!a) return "Atividade não encontrada. Atualize a página.";
  const situacao = ROTULO_ESTADO_ATIVIDADE[a.status as keyof typeof ROTULO_ESTADO_ATIVIDADE] ?? a.status;
  return `A atividade já está ${situacao}, alterada por outra pessoa. Recarregue a página para continuar.`;
}

/**
 * Exclui a atividade, só enquanto não houver registro (lib/os/registro-atividade): resposta, foto, material lançado,
 * serviço adicional, despesa, relatório, equipamento atendido ou conclusão. Excluir levaria o registro junto (e o
 * material já baixado do estoque ficaria sem a origem): nesse caso, cancele a atividade.
 */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "excluir");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id, atividadeId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = session.user!.empresaId;

  const atividade = await registroDaAtividade(empresaId, id, atividadeId);
  if (!atividade) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  const registro = textosDoRegistro(atividade.registro);
  if (registro.length) return NextResponse.json({ erro: recusaDeExcluir(registro), registro }, { status: 409 });

  const retrato = await retratoDasVisitas(prisma, empresaId, { id: atividadeId });
  // O técnico já está no local ou começou (a tela de quem exclui pode estar de antes): o atendimento dele não some. A
  // conferência vai na própria exclusão, para valer também se ele começar neste instante
  const { count } = await prisma.atividadeOs.deleteMany({ where: { id: atividadeId, empresaId, OR: [
    { status: "CANCELADA" }, { status: "AGENDADA", iniciadaEm: null, avisosCliente: { none: { evento: EVENTO_CHEGADA } } },
  ] } });
  if (!count) return NextResponse.json({ erro: "Atividade já iniciada não pode ser excluída. Para tirá-la do fluxo, mude a situação para Cancelada." }, { status: 409 });
  agendarPush(() => notificarVisitaCancelada(empresaId, retrato));
  await prisma.osHistorico.create({
    data: { ordemServicoId: id, usuarioId: session.user!.id, acao: "Atividade excluída", detalhes: atividade.titulo },
  });
  await sincronizarStatusOs(id, empresaId, session.user!.id);
  return NextResponse.json({ ok: true });
}
