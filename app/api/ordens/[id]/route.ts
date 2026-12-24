import { ErroMudouAgora, compararEdicao, corpoMudou, type CampoAtual } from "@/lib/ao-mesmo-tempo/edicao";
import { quemEditouOs } from "@/lib/ao-mesmo-tempo/quem-server";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { MSG_JA_COMECOU, conflitosNoHorario, type VisitaMarcada } from "@/lib/linha-do-tempo/regras";
import { semRepetir, textosDosConflitos } from "@/lib/calendario/conflito-visivel-server";
import { visitasDosTecnicosNoDia } from "@/lib/calendario/sugestao-server";
import { mudouDaTela, travarVisitaNoDia } from "@/lib/despacho/mover-server";
import { MSG_AGENDA_MUDOU } from "@/lib/despacho/regras";
import { limitesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { contratoDaOs } from "@/lib/os/contrato-da-os-server";
import { NextRequest, NextResponse } from "next/server";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { Prioridade, StatusOS } from "@prisma/client";
import { erroDoLocalDaOs, erroDoResponsavelDaOs } from "@/lib/os/vinculos-os";
import { ErroTrocaDeCliente, motivoNaoTrocarCliente, soltarDoClienteAntigo } from "@/lib/os/trocar-cliente-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { fixarLimitesDaOs } from "@/lib/atendimento/prazo-server";
import { orcamentosVisiveis, veCobrancaDaOs } from "@/lib/os/valores-visiveis";
import { exigirPermissao } from "@/lib/permissoes-server";
import { travaDasLinhasDaOs } from "@/lib/os/trava-edicao-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { pode } from "@/lib/permissoes";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { semCustoNosItensOs } from "@/lib/os/custo";
import { liberarDevolvidosAoReabrir } from "@/lib/estoque/separacao-server";
import { acertarVendaDaOs } from "@/lib/estoque/venda-server";
import { motivoNaoReabrirCancelada } from "@/lib/os/substituida";
import { motivoBloqueioInativacao } from "@/lib/os-server";
import { concluidaTravada, MSG_CONCLUIDA_PEDE_REABRIR } from "@/lib/os/reabrir";
import { cancelarOs, statusHttp } from "@/lib/acoes-massa/regras";
import { MSG_SOLICITACAO_TRATADA, SOLICITACAO_PENDENTE, ehSolicitacaoPendente } from "@/lib/solicitacoes";
import { prisma } from "@/lib/prisma";
import { aoConcluirOs } from "@/lib/os/ao-concluir-server";
import { verificarConclusaoOs } from "@/lib/execucao/dados";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { semDerrubar, sincronizarOcorrenciasDaOs } from "@/lib/pmoc-ocorrencias-auto-server";
import { agendarPush, notificarOsCancelada, notificarTrocaDeLocal } from "@/lib/push/eventos";
import { notificarVisitaVoltou } from "@/lib/push/visita-cancelada";
import { estagioAutomatico, statusCorresponde } from "@/lib/os/status";
import { lerPrazoDigitado } from "@/lib/os/prazo-execucao";
import { lerPrevistoDigitado, PREVISTO_MAXIMO } from "@/lib/os/previsto-executado";
import { confirmarRetornosDe, reabrirRetornosDe } from "@/lib/retornos/pendencia-server";
import { travaIniciarOs } from "@/lib/pedido-cliente/server";
import { chaveDiaBR, chaveDiaCivil, horaBR, diaCivilUTC, ehDiaCivil, instanteBR, partesBR } from "@/lib/fuso";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { aposReagendarVisita } from "@/lib/os/reagendar-server";
import { lerMotivoReagendar, textoDoMotivo } from "@/lib/os/motivo-reagendar";
import { diaNoHistorico, mudancasEntre } from "@/lib/os/ficha/historico-field";
import { LABELS_PRIORIDADE, LABELS_STATUS_OS, formatarData, formatarDataHora } from "@/lib/utils";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const bloqueio = bloqueioPainelTecnico(session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = session.user!.empresaId;

  const os = await prisma.ordemServico.findFirst({
    where: { id, empresaId },
    include: {
      cliente: { select: { id: true, nome: true, nomeFantasia: true } },
      unidade: { select: { id: true, nome: true, cidade: true, estado: true } },
      contrato: { select: { id: true, numero: true } },
      responsavel: { select: { id: true, nome: true } },
      equipamento: { select: { id: true, nome: true, marca: true, modelo: true } },
      criadoPor: { select: { id: true, nome: true } },
      atividades: {
        include: {
          tipoOs: { select: { id: true, nome: true, cor: true } },
          tecnico: { select: { id: true, nome: true } },
          equipe: { select: { id: true, nome: true, cor: true } },
          tecnicosEquipe: { select: { tecnico: { select: { id: true, nome: true } } }, orderBy: { criadoEm: "asc" } },
          // A9: todas as equipes escolhidas e quem estava (informado pelo app)
          equipes: { select: { equipe: { select: { id: true, nome: true, cor: true } } }, orderBy: { criadoEm: "asc" } },
          presentes: { select: { tecnicoId: true } },
          veiculo: { select: { id: true, placa: true, modelo: true, marca: true } },
          respostas: { include: { campo: true } },
          // A gaveta do calendário lista os equipamentos da OS (só leitura; o lote de cada visita é editado na central)
          equipamentos: { select: { equipamento: { select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true } } } },
        },
        orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      },
      itensOrcamento: { orderBy: [{ ordem: "asc" }, { id: "asc" }], include: { materiais: { orderBy: { ordem: "asc" }, include: { separadoPor: { select: { nome: true } }, consumidoPor: { select: { nome: true } }, devolvidoPor: { select: { nome: true } } } }, material: { select: { osItemId: true } } } },
      // Medições OFICIAIS em que a OS entrou (a medição interna OsMedicao saiu do sistema)
      medicaoItens: { select: { medicao: { select: { id: true, numero: true, status: true, valorTotal: true, criadoEm: true } } } },
      anexos: { select: { id: true, nome: true, tipo: true, tamanho: true, criadoEm: true }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }] },
      historico: { include: { usuario: { select: { nome: true } } }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }] },
      orcamentos: {
        include: {
          orcamento: {
            select: {
              id: true, codigo: true, nome: true, status: true, totalGeral: true,
              criadoEm: true, validadeEm: true, tokenPublico: true, vendedorId: true,
            },
          },
        },
      },
    },
  });
  if (!os) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  // `trava`: por que o registro está fechado (assinado, faturado, com nota) — ou null. A gaveta
  // "Editar OS" aberta de fora da central (calendário) lê daqui para abrir em LEITURA em vez de
  // deixar a pessoa digitar e só recusar no salvar. A central já calcula o mesmo no servidor.
  // Custo na OS: sem permissão de ver custo, os materiais dos itens vêm sem `custoUnit`
  const itensOrcamento = usuarioVeCustoDeCompra(session.user) ? os.itensOrcamento : semCustoNosItensOs(os.itensOrcamento);
  // Ver a OS não abre a cobrança nem os orçamentos: sem a permissão, os valores e o link público não saem daqui
  const medicaoItens = veCobrancaDaOs(session.user) ? os.medicaoItens : [];
  return NextResponse.json({ ...os, itensOrcamento, medicaoItens, orcamentos: orcamentosVisiveis(os.orcamentos, session.user), trava: await travaDasLinhasDaOs(id) });
}

// Reagendamento rápido: o arrastar do calendário manda só o dia; a gaveta "Editar OS" manda dia E hora
// (da visita, com `atividadeId`; da OS sem visita, a data prevista). Sem `hora`, o horário de Brasília
// que já estava é mantido — e a visita "sem horário" continua sem horário (o meio-dia do gerador não
// vira hora). Com `hora`, a visita passa a ter hora marcada (semHorario = false).
// Com a visita, a data prevista da OS acompanha as visitas (lib/os/visitas › ultimaVisita): antes só a
// visita mudava e as duas datas se separavam.
// `naTela`: o dia e a hora que o cartão arrastado mostrava; se outra pessoa já moveu a visita, recusa (código MUDOU).
// Body: { data: "YYYY-MM-DD", hora?: "HH:mm", atividadeId?: string, naTela?: { dia, hora } }
const nomeDoUsuario = async (uid: string | null) => (uid ? (await prisma.usuario.findUnique({ where: { id: uid }, select: { nome: true } }))?.nome ?? null : null);

const nomeDoCliente = async (id: string) => { const c = await prisma.cliente.findUnique({ where: { id }, select: { nome: true, nomeFantasia: true } }); return c ? nomeExibido(c) : null; };
const nomeDoLocal = async (id: string | null) => (id ? (await prisma.unidade.findUnique({ where: { id }, select: { nome: true } }))?.nome ?? null : null);
const numeroDoContrato = async (id: string | null) => (id ? (await prisma.contrato.findUnique({ where: { id }, select: { numero: true } }))?.numero ?? null : null);

/** O que a gaveta "Editar a OS" grava, como está agora (lib/ao-mesmo-tempo/edicao) */
async function camposDaOs(os: { clienteId: string; unidadeId: string | null; contratoId: string | null; responsavelId: string | null; prazoExecucao: Date | null; prioridade: string; descricao: string; observacoes: string | null; quantidadePrevista: number | null; tipoOsId: string | null }): Promise<Record<string, CampoAtual>> {
  const tipo = os.tipoOsId ? await prisma.tipoOs.findUnique({ where: { id: os.tipoOsId }, select: { nome: true } }) : null;
  const [cliente, local, contrato] = await Promise.all([nomeDoCliente(os.clienteId), nomeDoLocal(os.unidadeId), numeroDoContrato(os.contratoId)]);
  return {
    clienteId: { rotulo: "Cliente", valor: os.clienteId, texto: cliente },
    unidadeId: { rotulo: "Local", valor: os.unidadeId, texto: local },
    contratoId: { rotulo: "Contrato", valor: os.contratoId, texto: contrato },
    responsavelId: { rotulo: "Responsável", valor: os.responsavelId, texto: await nomeDoUsuario(os.responsavelId) },
    prazoExecucao: { rotulo: "Prazo para concluir", valor: os.prazoExecucao, tipo: "dia" },
    prioridade: { rotulo: "Prioridade", valor: os.prioridade, texto: LABELS_PRIORIDADE[os.prioridade] ?? os.prioridade },
    descricao: { rotulo: "Descrição", valor: os.descricao },
    observacoes: { rotulo: "Observações", valor: os.observacoes },
    quantidadePrevista: { rotulo: "Equipamentos previstos", valor: os.quantidadePrevista },
    tipoOsId: { rotulo: "Tipo de OS", valor: os.tipoOsId, texto: tipo?.nome ?? null },
  };
}

const camposDaAgenda = (d: Date | null, semHora: boolean): Record<string, CampoAtual> => ({
  agenda: { rotulo: "Agendada para", valor: `${d ? chaveDiaCivil(d) : ""} ${d && !semHora ? horaBR(d) : ""}`, texto: d ? (semHora ? `${formatarData(d)}, sem horário` : formatarDataHora(d)) : "sem dia" },
});

export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const bloqueio = bloqueioPainelTecnico(session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = session.user!.empresaId;
  const usuarioId = session.user!.id;

  const os = await prisma.ordemServico.findFirst({ where: { id, empresaId } });
  if (!os) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  if (os.status === "CONCLUIDA" || os.status === "CANCELADA") {
    return NextResponse.json({ erro: "Não é possível reagendar OS concluída ou cancelada." }, { status: 422 });
  }

  const body = await req.json();
  const data: string | undefined = body?.data;
  const atividadeId: string | undefined = body?.atividadeId || undefined;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data ?? "");
  // Os campos da gaveta "Editar a OS" (o arrastar do calendário só lê o `erro`)
  if (!m) return erroNoCampo("visitaData", "Data inválida. Confira o dia, o mês e o ano.");
  const [, ys, ms, ds] = m;
  const y = Number(ys), mo = Number(ms) - 1, d = Number(ds);
  // Hora opcional ("HH:mm", relógio de Brasília). Vazia/ausente = mantém a que estava (o arrastar).
  const horaTexto = body?.hora == null || body.hora === "" ? undefined : String(body.hora);
  const h = horaTexto === undefined ? null : /^(\d{2}):(\d{2})$/.exec(horaTexto);
  if (horaTexto !== undefined && (!h || Number(h[1]) > 23 || Number(h[2]) > 59)) {
    return erroNoCampo("visitaHora", "Hora inválida. Use o formato 00:00.");
  }
  const horaNova = h ? { hora: Number(h[1]), minuto: Number(h[2]) } : null;

  // Desloca para o dia escolhido mantendo o horário de BRASÍLIA (o mesmo que o calendário e o app
  // mostram). Previsão só de dia (sem hora) continua só de dia; sem data, 08:00. Com `hora`, é ela.
  const desloca = (base: Date | null, soDia = false) => {
    if (horaNova) return instanteBR(y, mo, d, horaNova.hora, horaNova.minuto);
    if (soDia && (!base || ehDiaCivil(base))) return diaCivilUTC(y, mo, d);
    const p = base ? partesBR(base) : { hora: 8, minuto: 0 };
    return instanteBR(y, mo, d, p.hora, p.minuto);
  };

  const conferirAgenda = !!body?.antes && body.gravarPorCima !== true;
  const agendaPedida = { agenda: `${data} ${horaTexto ?? ""}` };
  const detalhes = `Movida para ${ds}/${ms}/${ys}${horaTexto ? ` às ${horaTexto}` : ""}${body?.confirmarConflito === true ? ", com conflito de horário confirmado" : ""}${textoDoMotivo(lerMotivoReagendar(body?.motivo))}`;
  if (atividadeId) {
    const ativ = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, ordemServicoId: id }, include: { tecnicosEquipe: { select: { tecnicoId: true } } } });
    if (!ativ) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
    // VO-38: a mesma regra da Linha do tempo (app/api/linha-do-tempo/mover): visita que já começou (em andamento ou
    // concluída) não se reagenda por aqui; ajusta-se na OS. Antes, o arrastar da Agenda mudava a data da visita
    // concluída e mandava "OS reagendada" ao técnico.
    if (ativ.status !== "AGENDADA") return erroNoCampo("visitaData", MSG_JA_COMECOU);
    const quando = desloca(ativ.dataAgendada);
    // A gaveta manda o dia e a hora que abriu: a visita que outra pessoa já moveu pergunta antes
    if (conferirAgenda) {
      const { conflitos } = compararEdicao(body.antes, agendaPedida, camposDaAgenda(ativ.dataAgendada, ativ.semHorario));
      if (conflitos.length) return NextResponse.json(corpoMudou(await quemEditouOs(id, { reagendada: true }), conflitos), { status: 409 });
    }
    const naTela = typeof body?.naTela?.dia === "string" ? { dia: body.naTela.dia as string, hora: typeof body.naTela.hora === "string" ? body.naTela.hora as string : null } : null;
    if (naTela && mudouDaTela(ativ, naTela)) return NextResponse.json({ erro: MSG_AGENDA_MUDOU, codigo: "MUDOU" }, { status: 409 });
    const semHorario = !horaNova && ativ.semHorario;
    // VO-39: conflito de horário de quem executa, como na Linha do tempo (lib/linha-do-tempo/regras › conflitosNoHorario).
    // Recusa com 409 e a lista; a tela pergunta e reenvia com `confirmarConflito`. Visita "sem horário" não conflita.
    // Conferir e gravar com a visita e o dia de cada executor travados (VO-45): dois despachantes não passam os dois.
    // E só move quem ainda está no dia lido lá em cima: outra pessoa que moveu no mesmo instante não perde a mudança
    const executores = [ativ.tecnicoId, ...ativ.tecnicosEquipe.map((t) => t.tecnicoId)].filter((x): x is string => !!x);
    const gravacao = await prisma.$transaction(async (tx) => {
      await travarVisitaNoDia(tx, ativ.id, executores, data!);
      const conflitos = semHorario ? [] : await conflitosDaVisita(tx, empresaId, ativ, quando);
      if (conflitos.length && body?.confirmarConflito !== true) return { conflitos, count: 0 };
      const { count } = await tx.atividadeOs.updateMany({
        where: { id: atividadeId, status: "AGENDADA", dataAgendada: ativ.dataAgendada },
        data: { dataAgendada: quando, ...(horaNova ? { semHorario: false } : {}) },
      });
      return { conflitos: [], count };
    });
    if (gravacao.conflitos.length) {
      const conflitos = semRepetir(await textosDosConflitos(empresaId, gravacao.conflitos));
      return NextResponse.json({ erro: `Conflito de horário: ${conflitos.join(", ")}.`, conflitos }, { status: 409 });
    }
    if (!gravacao.count) return NextResponse.json(naTela ? { erro: MSG_AGENDA_MUDOU, codigo: "MUDOU" } : corpoMudou(null), { status: 409 });
    // A data prevista acompanha as visitas, o push "OS reagendada", o histórico e o status: o mesmo da Linha do tempo
    await aposReagendarVisita({ empresaId, usuarioId, osId: id, atividadeId, dataAnterior: ativ.dataAgendada, previsaoAtual: os.previsaoConclusao, detalhes });
  } else {
    if (conferirAgenda) {
      const { conflitos } = compararEdicao(body.antes, agendaPedida, camposDaAgenda(os.previsaoConclusao, ehDiaCivil(os.previsaoConclusao ?? new Date())));
      if (conflitos.length) return NextResponse.json(corpoMudou(await quemEditouOs(id, { reagendada: true }), conflitos), { status: 409 });
    }
    const { count } = await prisma.ordemServico.updateMany({ where: { id, ...(conferirAgenda && { previsaoConclusao: os.previsaoConclusao }) }, data: { previsaoConclusao: desloca(os.previsaoConclusao, true) } });
    if (!count) return NextResponse.json(corpoMudou(null), { status: 409 });
    await prisma.osHistorico.create({ data: { ordemServicoId: id, usuarioId, acao: "OS reagendada", detalhes } });
    await sincronizarStatusOs(id, empresaId, usuarioId);
  }

  return NextResponse.json({ ok: true });
}

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const bloqueio = bloqueioPainelTecnico(session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = session.user!.empresaId;
  const usuarioId = session.user!.id;

  const existente = await prisma.ordemServico.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json().catch(() => null);
  // SEG-21 (varredura de segurança 18/12): corpo, status e prioridade conferidos antes de gravar (antes, um status ou
  // uma prioridade fora da lista chegava ao banco e a rota respondia 500)
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (body.status !== undefined && !(Object.values(StatusOS) as unknown[]).includes(body.status)) return erroNoCampo("status", "Situação inválida. Escolha outra.");
  if (body.prioridade !== undefined && !(Object.values(Prioridade) as unknown[]).includes(body.prioridade)) return erroNoCampo("prioridade", "Prioridade inválida. Escolha outra.");
  // Duas pessoas na mesma OS: a gaveta manda só o que mudou; o campo que as duas mudaram, pergunta antes de gravar
  const conferir = !!body.antes && body.gravarPorCima !== true;
  if (conferir) {
    const { conflitos } = compararEdicao(body.antes, body, await camposDaOs(existente));
    if (conflitos.length) return NextResponse.json(corpoMudou(await quemEditouOs(id), conflitos), { status: 409 });
  }
  const { status, prioridade, descricao, observacoes, unidadeId, contratoId, responsavelId, previsaoConclusao, prazoExecucao } = body;
  // O prazo de execução é um DIA (o "Prazo para concluir"); a data prevista é agenda — campos diferentes
  const prazoDigitado = prazoExecucao === undefined ? undefined : lerPrazoDigitado(prazoExecucao);
  if (prazoExecucao !== undefined && prazoDigitado === undefined) return erroNoCampo("prazoExecucao", "Prazo para concluir inválido. Confira o campo.");
  // A25: quantos equipamentos a OS deve atender (vazio = não informado)
  const previstoDigitado = body.quantidadePrevista === undefined ? undefined : lerPrevistoDigitado(body.quantidadePrevista);
  if (body.quantidadePrevista !== undefined && previstoDigitado === undefined)
    return erroNoCampo("quantidadePrevista", `Informe um número inteiro de 1 a ${PREVISTO_MAXIMO}, ou deixe vazio.`);

  // Registro fechado (OS assinada pelo cliente, já faturada ou com nota emitida): os CAMPOS da OS
  // não mudam mais — a mesma trava das linhas, agora também para a gaveta "Editar OS". O status
  // continua livre (reabrir, concluir e o ajuste manual têm regra própria logo abaixo).
  const CAMPOS_TRAVAVEIS = ["clienteId", "prioridade", "descricao", "observacoes", "unidadeId", "contratoId", "responsavelId", "previsaoConclusao", "prazoExecucao", "quantidadePrevista", "tipoOsId"] as const;
  if (CAMPOS_TRAVAVEIS.some((c) => body[c] !== undefined)) {
    const trava = await travaDasLinhasDaOs(id);
    if (trava) return NextResponse.json({ erro: trava }, { status: 409 });
  }

  // 24/12: a OS aberta no cliente errado se corrige aqui (lib/os/trocar-cliente-server). O cliente é da empresa
  if (body.clienteId !== undefined && (typeof body.clienteId !== "string" || !body.clienteId)) return erroNoCampo("clienteId", "Selecione o cliente da OS.");
  const clienteNovo: string | null = body.clienteId !== undefined && body.clienteId !== existente.clienteId ? body.clienteId : null;
  if (clienteNovo) {
    if (!(await prisma.cliente.count({ where: { id: clienteNovo, empresaId } }))) return erroNoCampo("clienteId", "Cliente inválido. Escolha outro.");
    const motivo = await motivoNaoTrocarCliente(empresaId, id);
    if (motivo) return erroNoCampo("clienteId", motivo, 409);
  }
  const clienteDaOs = clienteNovo ?? existente.clienteId;

  // OS igual ao Field (parte 7): o Tipo de OS da própria OS ("" ou null tira). Só um tipo da empresa
  const tipoOsId: string | null | undefined = body.tipoOsId === undefined ? undefined : (body.tipoOsId || null);
  if (tipoOsId && (typeof tipoOsId !== "string" || !(await prisma.tipoOs.findFirst({ where: { id: tipoOsId, empresaId }, select: { id: true } }))))
    return erroNoCampo("tipoOsId", "Tipo de OS inválido. Escolha outro.");

  // Decisão de 22/12: a situação de uma OS concluída só muda com "Reabrir OS" (os campos seguem com Editar)
  const mudaSituacao = (status !== undefined && status !== existente.status) || (body.voltarAutomatico === true && existente.statusManual);
  if (mudaSituacao && concluidaTravada(existente.status, session.user!.permissoes, session.user!.role))
    return NextResponse.json({ erro: MSG_CONCLUIDA_PEDE_REABRIR }, { status: 403 });

  // Central da OS: "Voltar ao automático" desliga o ajuste manual e recalcula pelos fatos
  if (body.voltarAutomatico === true) {
    if (existente.status === "CANCELADA")
      return NextResponse.json({ erro: "OS cancelada: use “Reabrir” para voltar a trabalhar nela." }, { status: 409 });
    if (existente.statusManual) {
      await prisma.ordemServico.update({ where: { id }, data: { statusManual: false } });
      await prisma.osHistorico.create({ data: { ordemServicoId: id, usuarioId, acao: "Status voltou ao automático", detalhes: `Ajuste manual (${existente.status}) desligado` } });
    }
    await sincronizarStatusOs(id, empresaId, usuarioId);
    return NextResponse.json(await prisma.ordemServico.findUniqueOrThrow({ where: { id } }));
  }
  // Reabrir (de Cancelada) devolve a OS ao status automático; trocar o status à mão em qualquer
  // outro caso é um AJUSTE MANUAL: o automático para de sobrescrever até "Voltar ao automático".
  // Escolher à mão justamente o que os fatos dizem não é exceção: a OS segue (ou volta) no automático.
  const reabrindo = existente.status === "CANCELADA" && status !== undefined && status !== "CANCELADA";
  if (reabrindo) {
    const substituida = await motivoNaoReabrirCancelada(id);
    if (substituida) return NextResponse.json({ erro: substituida }, { status: 409 });
  }
  let ajusteManual = status !== undefined && status !== existente.status && status !== "CANCELADA" && !reabrindo;
  let confirmaAutomatico = false;
  if (ajusteManual) {
    const fatos = await prisma.ordemServico.findUniqueOrThrow({
      where: { id },
      select: { atividades: { select: { status: true, dataAgendada: true } }, medicaoItens: { select: { medicao: { select: { status: true } } } } },
    });
    const automatico = estagioAutomatico({ status: existente.status, previsaoConclusao: existente.previsaoConclusao, atividades: fatos.atividades, medicoes: fatos.medicaoItens.map((m) => m.medicao) });
    confirmaAutomatico = statusCorresponde(status, automatico);
    ajusteManual = !confirmaAutomatico;
  }

  // Mudanças de status com regra própria (o servidor decide, não só a tela)
  if (status !== undefined && status !== existente.status) {
    const { permissoes, role } = session.user!;
    if (status === "CANCELADA") {
      // Cancelar = inativar a OS: exige "excluir" e não pode ter entrado no financeiro
      if (!pode(permissoes, "ordens", "excluir", role))
        return NextResponse.json({ erro: "Sem permissão para cancelar/inativar OS. Fale com o administrador." }, { status: 403 });
      const bloqueio = await motivoBloqueioInativacao(id);
      if (bloqueio) return NextResponse.json({ erro: bloqueio }, { status: 409 });
    }
    if (status === "CONCLUIDA" && !pode(permissoes, "ordens", "concluir", role))
      return NextResponse.json({ erro: "Sem permissão para concluir OS. Fale com o administrador." }, { status: 403 });
    // Trava: a OS só conclui com pelo menos 1 equipamento atendido e o checklist de cada atendido respondido
    if (status === "CONCLUIDA") {
      const r = await verificarConclusaoOs(empresaId, id);
      if (!r.ok) return NextResponse.json({ erro: r.mensagem, pendencias: r.pendencias, materiais: r.materiais }, { status: 422 });
    }
  }

  const data: any = {};
  if (status !== undefined) data.status = status;
  if (ajusteManual) data.statusManual = true;
  if (reabrindo || confirmaAutomatico) data.statusManual = false;
  if (prioridade !== undefined) data.prioridade = prioridade;
  if (descricao !== undefined) data.descricao = descricao;
  if (observacoes !== undefined) data.observacoes = observacoes;
  // SEG-07: o local é do cliente da OS e o responsável é usuário ativo da empresa (o que a OS já tem continua aceito)
  const erroLocal = await erroDoLocalDaOs(empresaId, clienteDaOs, unidadeId, clienteNovo ? null : existente.unidadeId);
  if (erroLocal) return erroNoCampo("unidadeId", erroLocal);
  const erroResponsavel = await erroDoResponsavelDaOs(empresaId, responsavelId, existente.responsavelId);
  if (erroResponsavel) return erroNoCampo("responsavelId", erroResponsavel);
  if (unidadeId !== undefined) data.unidadeId = unidadeId || null;
  const contrato = await contratoDaOs(empresaId, contratoId);
  if ("erro" in contrato) return erroNoCampo("contratoId", contrato.erro);
  // O contrato é do cliente da OS (o que a OS já tem continua aceito)
  if (contrato.contratoId && (clienteNovo || contrato.contratoId !== existente.contratoId) && !(await prisma.contrato.count({ where: { id: contrato.contratoId, empresaId, clienteId: clienteDaOs } })))
    return erroNoCampo("contratoId", "Contrato inválido: escolha um contrato deste cliente.");
  if (contrato.contratoId !== undefined) data.contratoId = contrato.contratoId;
  // Do cliente antigo nada fica: local, contrato, contato, pedido e equipamento saem se não vieram os do novo
  if (clienteNovo) Object.assign(data, {
    clienteId: clienteNovo, unidadeId: unidadeId || null, contratoId: contrato.contratoId ?? null, contatoOrigemId: null, equipamentoId: null,
    pedidoClienteId: null, pedidoLiberadoEm: null, pedidoLiberadoPorId: null, pedidoLiberadoMotivo: null,
  });
  if (responsavelId !== undefined) data.responsavelId = responsavelId || null;
  if (tipoOsId !== undefined) data.tipoOsId = tipoOsId;
  if (previsaoConclusao !== undefined) data.previsaoConclusao = previsaoConclusao ? new Date(previsaoConclusao) : null;
  if (prazoDigitado !== undefined) data.prazoExecucao = prazoDigitado;
  const previstoMudou = previstoDigitado !== undefined && previstoDigitado !== existente.quantidadePrevista;
  if (previstoMudou) data.quantidadePrevista = previstoDigitado;

  // Começar pela OS: o cliente que exige o pedido dele antes da execução trava aqui também (lib/pedido-cliente)
  if (status === "EM_ANDAMENTO" && existente.status !== "EM_ANDAMENTO") {
    const semPedido = await travaIniciarOs(empresaId, id);
    if (semPedido) return NextResponse.json({ erro: semPedido }, { status: 409 });
  }
  if (status === "EM_ANDAMENTO" && !existente.dataInicio) data.dataInicio = new Date();
  if (status === "CONCLUIDA" && !existente.dataConclusao) data.dataConclusao = new Date();

  let equipamentosTirados = 0;
  const gravar = () => prisma.$transaction(async (tx) => {
    if (conferir) {
      // Travada: se outra gravação entrou depois da leitura lá em cima, esta não passa por cima dela
      await tx.$executeRaw`SELECT id FROM ordens_servico WHERE id = ${id} FOR UPDATE`;
      const agora = await tx.ordemServico.findUniqueOrThrow({ where: { id }, select: { atualizadoEm: true } });
      if (agora.atualizadoEm.getTime() !== existente.atualizadoEm.getTime()) throw new ErroMudouAgora();
    }
    if (clienteNovo) equipamentosTirados = await soltarDoClienteAntigo(tx, { empresaId, usuarioId, osId: id, contratoId: data.contratoId });
    const o = await tx.ordemServico.update({ where: { id }, data });
    if (reabrindo) await liberarDevolvidosAoReabrir(tx, id);
    // QA-38: o orçamento faturado passa a vender sem a OS (cancelada) ou volta a sair por ela (reaberta)
    if (reabrindo || (status === "CANCELADA" && existente.status !== "CANCELADA")) await acertarVendaDaOs(tx, { empresaId, usuarioId }, id);
    // O retorno programado que esta OS confirmou volta para a fila com ela cancelada, e fecha de novo com ela reaberta
    if (reabrindo) await confirmarRetornosDe(tx, empresaId, { osId: id }, session.user!.name ?? "usuário");
    else if (status === "CANCELADA" && existente.status !== "CANCELADA") await reabrirRetornosDe(tx, empresaId, { osId: id });
    return o;
  });
  let atualizado: Awaited<ReturnType<typeof gravar>>;
  try { atualizado = await gravar(); } catch (e) {
    if (e instanceof ErroMudouAgora) return NextResponse.json(corpoMudou(await quemEditouOs(id, { desde: existente.atualizadoEm })), { status: 409 });
    if (e instanceof ErroTrocaDeCliente) return erroNoCampo("clienteId", e.message, 409);
    throw e;
  }
  // O prazo de atendimento é o do contrato para a prioridade da OS, contado da abertura do chamado:
  // mudou a prioridade ou o contrato NA OS, os limites acompanham (mudar o contrato em si não mexe em
  // OS nenhuma). A hora da abertura não se edita: é a que o sistema gravou quando o chamado nasceu.
  if (prioridade !== undefined || contrato.contratoId !== undefined || clienteNovo) {
    await fixarLimitesDaOs(prisma, id);
    atualizado = await prisma.ordemServico.findUniqueOrThrow({ where: { id } });
  }

  // Como no Field: a edição da OS fica no histórico com o antes e o depois de cada campo (os_historico.alteracoes)
  const mudancas = mudancasEntre(
    { prioridade: existente.prioridade, descricao: existente.descricao, observacoes: existente.observacoes, previsaoConclusao: existente.previsaoConclusao, prazoExecucao: existente.prazoExecucao } as Record<string, unknown>,
    { prioridade: atualizado.prioridade, descricao: atualizado.descricao, observacoes: atualizado.observacoes, previsaoConclusao: atualizado.previsaoConclusao, prazoExecucao: atualizado.prazoExecucao },
    { prioridade: "Prioridade", descricao: "Descrição", observacoes: "Observações", previsaoConclusao: "Previsão de conclusão", prazoExecucao: "Prazo" },
    (campo, v) => campo === "prioridade" ? (v ? LABELS_PRIORIDADE[String(v)] ?? String(v) : "vazio")
      : campo === "previsaoConclusao" || campo === "prazoExecucao" ? diaNoHistorico(v as Date | null)
      : v ? String(v) : "vazio",
  );
  // Parte 7: o Tipo de OS, pelo nome
  if (tipoOsId !== undefined && tipoOsId !== existente.tipoOsId) {
    const ids = [existente.tipoOsId, tipoOsId].filter((x): x is string => !!x);
    const tipos = ids.length ? await prisma.tipoOs.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, nome: true } }) : [];
    const nome = (tid: string | null) => tipos.find((t) => t.id === tid)?.nome ?? "vazio";
    mudancas.push({ campo: "Tipo de OS", antes: nome(existente.tipoOsId), depois: nome(tipoOsId) });
  }
  // O cliente, o local e o contrato, pelo nome
  const localMudou = atualizado.unidadeId !== existente.unidadeId;
  if (clienteNovo) {
    const [antes, depois] = await Promise.all([existente.clienteId, clienteNovo].map(nomeDoCliente));
    mudancas.unshift({ campo: "Cliente", antes: antes ?? "vazio", depois: depois ?? "vazio" });
  }
  if (localMudou) {
    const [antes, depois] = await Promise.all([existente.unidadeId, atualizado.unidadeId].map(nomeDoLocal));
    mudancas.push({ campo: "Local", antes: antes ?? "vazio", depois: depois ?? "vazio" });
  }
  if (atualizado.contratoId !== existente.contratoId) {
    const [antes, depois] = await Promise.all([existente.contratoId, atualizado.contratoId].map(numeroDoContrato));
    mudancas.push({ campo: "Contrato", antes: antes ?? "vazio", depois: depois ?? "vazio" });
  }
  if (equipamentosTirados) mudancas.push({ campo: "Equipamentos", antes: String(equipamentosTirados), depois: "0" });
  // Quem vai atender recebe o endereço novo na hora
  if (clienteNovo || localMudou) agendarPush(() => notificarTrocaDeLocal(empresaId, id));
  if (data.responsavelId !== undefined && data.responsavelId !== existente.responsavelId) {
    const [antes, depois] = await Promise.all([existente.responsavelId, data.responsavelId as string | null].map(nomeDoUsuario));
    mudancas.push({ campo: "Responsável", antes: antes ?? "vazio", depois: depois ?? "vazio" });
  }
  if (mudancas.length) {
    await prisma.osHistorico.create({
      data: { ordemServicoId: id, usuarioId, acao: "OS editada", detalhes: mudancas.map((m) => m.campo).join(", "), alteracoes: { mudancas } },
    });
  }

  // PMOC: a edição (status à mão, cancelamento, descrição, equipamento) chega à ocorrência automática da OS
  await semDerrubar("OS editada", () => sincronizarOcorrenciasDaOs(id, empresaId, usuarioId));
  // Cancelada pela edição: os técnicos das atividades em aberto recebem o push (depois da resposta)
  if (status === "CANCELADA" && existente.status !== "CANCELADA") agendarPush(() => notificarOsCancelada(empresaId, id));
  if (status && status !== existente.status) {
    await prisma.osHistorico.create({
      data: {
        ordemServicoId: id, usuarioId,
        acao: reabrindo ? "OS reaberta" : ajusteManual ? "Status ajustado manualmente" : "Status alterado",
        detalhes: `${existente.status} → ${status}`,
        alteracoes: { mudancas: [{ campo: "Status", antes: LABELS_STATUS_OS[existente.status] ?? existente.status, depois: LABELS_STATUS_OS[status] ?? status }] },
      },
    });
  }
  // A25: quem mudou o previsto, e de quanto para quanto, fica no histórico
  if (previstoMudou) {
    const texto = (n: number | null) => (n === null ? "não informado" : String(n));
    await prisma.osHistorico.create({
      data: { ordemServicoId: id, usuarioId, acao: "Equipamentos previstos alterados", detalhes: `${texto(existente.quantidadePrevista)} → ${texto(previstoDigitado ?? null)}`,
        alteracoes: { mudancas: [{ campo: "Equipamentos previstos", antes: texto(existente.quantidadePrevista), depois: texto(previstoDigitado ?? null) }] } },
    });
  }
  if (reabrindo) {
    await sincronizarStatusOs(id, empresaId, usuarioId);
    // Quem recebeu "OS cancelada, não precisa mais ir" fica sabendo que ela voltou
    agendarPush(() => notificarVisitaVoltou(empresaId, { osId: id }));
    return NextResponse.json(await prisma.ordemServico.findUniqueOrThrow({ where: { id } }));
  }

  // Ao concluir a OS: os relatórios, o aceite pendente e o relatório automático ao cliente (lib/os/ao-concluir-server)
  if (status === "CONCLUIDA" && existente.status !== "CONCLUIDA") await aoConcluirOs(id, empresaId, usuarioId);

  // Mudou a previsão (e não há ajuste manual): o automático pode mudar (ex.: OS sem atividade com data → Agendada)
  if (previsaoConclusao !== undefined && !atualizado.statusManual && atualizado.status !== "CANCELADA") {
    await sincronizarStatusOs(id, empresaId, usuarioId);
    return NextResponse.json(await prisma.ordemServico.findUniqueOrThrow({ where: { id } }));
  }
  // A tela troca o cliente e o local na hora, sem esperar a página recarregar
  if (clienteNovo || localMudou) {
    const partes = await prisma.ordemServico.findUniqueOrThrow({ where: { id }, select: {
      cliente: { select: { id: true, nome: true, nomeFantasia: true } }, unidade: { select: { id: true, nome: true, cidade: true, estado: true } }, contrato: { select: { id: true, numero: true } },
    } });
    return NextResponse.json({ ...atualizado, ...partes });
  }
  return NextResponse.json(atualizado);
}

/**
 * Inativa a OS — soft-delete: a OS vira CANCELADA (nada é apagado; histórico,
 * atividades, anexos e relatórios ficam preservados) e pode ser reaberta depois.
 * Bloqueia OS que já entrou no financeiro (medição vinculada). Body opcional: { motivo }.
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "excluir");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const bloqueio = bloqueioPainelTecnico(session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = session.user!.empresaId;

  const os = await prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { id: true, status: true, numero: true, origem: true } });
  if (!os) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const motivo = typeof body?.motivo === "string" ? body.motivo.trim().slice(0, 500) : "";
  // Recusa de solicitação do cliente (gaveta de Solicitações): mesmo fluxo, mas só
  // vale enquanto a solicitação está pendente — evita "recusar" algo já aceito.
  const recusa = body?.recusa === true;
  if (recusa && !ehSolicitacaoPendente(os)) return NextResponse.json({ erro: MSG_SOLICITACAO_TRATADA }, { status: 409 });

  // Mesma regra da ação em massa (lib/acoes-massa/regras.ts)
  const r = await cancelarOs(id, { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name ?? "usuário", motivo, role: session.user!.role, permissoes: session.user!.permissoes },
    // Quem aceitou no mesmo instante ganha: a recusa só grava se ela ainda estiver pendente (antes, cancelava a OS já agendada)
    { recusa, ...(recusa && { enquanto: { where: { ...SOLICITACAO_PENDENTE }, motivo: MSG_SOLICITACAO_TRATADA } }) });
  if (!r.ok) return NextResponse.json({ erro: r.motivo }, { status: statusHttp(r) });
  return NextResponse.json({ ok: true, status: "CANCELADA" });
}

/**
 * VO-39: as outras visitas marcadas, no mesmo dia, de quem executa esta (o responsável e a equipe) que se sobrepõem ao
 * novo horário. A mesma conta da Linha do tempo (app/api/linha-do-tempo/mover).
 */
async function conflitosDaVisita(
  db: Parameters<typeof visitasDosTecnicosNoDia>[0],
  empresaId: string,
  ativ: { id: string; tecnicoId: string | null; duracaoMin: number | null; tecnicosEquipe: { tecnicoId: string }[] },
  quando: Date,
): Promise<VisitaMarcada[]> {
  const executores = [...new Set([ativ.tecnicoId, ...ativ.tecnicosEquipe.map((t) => t.tecnicoId)].filter((x): x is string => !!x))];
  if (!executores.length) return [];
  const outras = await visitasDosTecnicosNoDia(db, empresaId, executores, limitesDoDia(chaveDiaBR(quando)), ativ.id);
  const p = partesBR(quando);
  return conflitosNoHorario(
    outras.filter((o) => o.dataAgendada).map((o) => { const q = partesBR(o.dataAgendada!); return { id: o.id, inicioMin: q.hora * 60 + q.minuto, duracaoMin: o.duracaoMin, rotulo: rotuloDaOs(o.ordemServico.numero) }; }),
    p.hora * 60 + p.minuto, ativ.duracaoMin,
  );
}
