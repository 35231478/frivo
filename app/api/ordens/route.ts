import { ignorarAcento } from "@/lib/busca-sem-acento";
import { buscaDaOs } from "@/lib/listas/busca-os";
import { donosDoTelefone } from "@/lib/clientes/busca-telefone-server";
import { whereOrigemOs } from "@/lib/solicitacoes";
import { servicoAnterior } from "@/lib/garantia/servidor";
import { historicoCortesia, lerMotivoCortesia, motivoNaoMarcarGarantia } from "@/lib/garantia/regras";
import { prepararEscolha } from "@/lib/clientes/escolha-server";
import { contratoDaOs } from "@/lib/os/contrato-da-os-server";
import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { erroDoLocalDaOs } from "@/lib/os/vinculos-os";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { confirmarRetorno, ErroRetornoFechado, travarRetornoAberto } from "@/lib/retornos/pendencia-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { Prioridade, StatusOS } from "@prisma/client";
import { daLista } from "@/lib/listagem/valor-do-endereco";
import { erroClienteInativo } from "@/lib/clientes/cliente-inativo-server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { equipamentosDoCliente } from "@/lib/execucao/vinculos";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { criarPrimeiraAtividade, prepararExecucao, proximoNumeroOs, type ExecucaoPreparada } from "@/lib/os/abertura";
import { MAX_ATIVIDADES_ABERTURA, MSG_SEM_TIPO_OS } from "@/lib/os/nova-os";
import { lerPrazoDigitado, prazoAoCriar } from "@/lib/os/prazo-execucao";
import { fixarLimitesDaOs } from "@/lib/atendimento/prazo-server";
import { MSG_DE_OUTRA_PESSOA, erroDoQuando, erroDoTermino, registroDepoisSchema } from "@/lib/os/ja-feita/registro";
import { JaRegistrada, gravarRegistroDepois, osDoRegistro } from "@/lib/os/ja-feita/registro-server";

const osCreateSchema = z.object({
  clienteId: z.string().min(1),
  unidadeId: z.string().optional(),
  contratoId: z.string().optional(),
  prioridade: z.string().default("NORMAL"),
  descricao: z.string().min(5),
  /** DATA PREVISTA (agenda). A tela "Nova OS" não manda mais: quem marca o dia é a 1ª atividade. */
  previsaoConclusao: z.string().optional(),
  /** PRAZO DE EXECUÇÃO — o "Prazo para concluir" (um dia). Vazio = o padrão do tipo de OS, se houver. */
  prazoExecucao: z.string().optional().nullable(),
  /**
   * false = a pessoa viu a sugestão do tipo de OS na tela e a apagou: a OS nasce SEM prazo próprio.
   * Ausente = quem chama não mostrou sugestão (integrações): o padrão do tipo preenche o campo vazio.
   */
  usarPrazoPadrao: z.boolean().optional(),
  /**
   * CHAMADO DO CLIENTE: o cliente pediu este atendimento. A hora da abertura NÃO vem de quem lança —
   * é a do servidor, no momento em que a OS é criada, e não muda depois. Com contrato, é dela que
   * conta o PRAZO DE ATENDIMENTO prometido.
   */
  chamadoDoCliente: z.boolean().optional(),
  observacoes: z.string().optional(),
  /** Equipamentos atendidos já na abertura (opcional; dá para vincular depois, na execução) */
  equipamentoIds: z.array(z.string().min(1)).max(200).optional(),
  /** Retorno programado: a OS nasce do "Cliente confirmou" em Pendências (o retorno fica Confirmado) */
  retornoId: z.string().min(1).max(40).optional().nullable(),
  /** Lote 8: "Abrir como garantia" — o servidor confere o último serviço no mesmo equipamento ou local */
  emGarantia: z.boolean().optional(),
  /** Garantia por cortesia (fora do prazo): o motivo; pede a permissão "Dar garantia fora do prazo" */
  garantiaCortesiaMotivo: z.string().max(2000).optional(),
  /** Nova OS (como no Field): os marcadores da empresa e as outras atividades, gravados junto com a OS */
  marcadorIds: z.array(z.string().min(1)).max(50).optional(),
  outrasAtividades: z.array(z.unknown()).max(MAX_ATIVIDADES_ABERTURA - 1, `A OS abre com até ${MAX_ATIVIDADES_ABERTURA} atividades.`).optional(),
  /** OS do que já foi feito: o serviço foi antes da OS (lib/os/ja-feita/registro). O mesmo registro não cria duas */
  registroDepois: registroDepoisSchema.optional(),
});

/** Teto da lista do GET e o cabeçalho que avisa o corte (lido pela aba Atendimento da ficha do cliente) */
const LIMITE_LISTA_OS = 100;
const CABECALHO_LISTA_CORTADA = "X-Lista-Cortada";

const jaRegistrada = (j: JaRegistrada) => (j.deOutraPessoa ? NextResponse.json({ erro: MSG_DE_OUTRA_PESSOA }, { status: 409 }) : NextResponse.json(j.os));

export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  // Lista de OS do PAINEL: bloqueada no modo técnico (o app vê só as OS dele, por /api/tecnico/*).
  const bloqueio = bloqueioPainelTecnico(session);
  if (bloqueio) return bloqueio;
  const empresaId = session.user!.empresaId;
  const { searchParams } = new URL(req.url);
  const status = daLista(searchParams.get("status"), StatusOS);
  const prioridade = daLista(searchParams.get("prioridade"), Prioridade);
  const clienteId = searchParams.get("clienteId");
  const origem = searchParams.get("origem");
  const busca = searchParams.get("busca") ?? "";

  const where: any = { empresaId };
  if (status) where.status = status;
  if (prioridade) where.prioridade = prioridade;
  if (clienteId) where.clienteId = clienteId;
  // Uma origem, ou várias separadas por vírgula (as Solicitações: "PORTAL_CLIENTE,WHATSAPP")
  if (origem) where.origem = whereOrigemOs(origem);
  if (busca) {
    where.OR = buscaDaOs(busca, await donosDoTelefone(empresaId, busca));
  }

  const ordens = await prisma.ordemServico.findMany({
    where: comEscopo(await ignorarAcento("OrdemServico", empresaId, where), filtroOrdens(session.user)), // COM-1: "Ver só os próprios"
    include: {
      cliente: { select: { id: true, nome: true, nomeFantasia: true } },
      unidade: { select: { id: true, nome: true } },
      responsavel: { select: { id: true, nome: true } },
      _count: { select: { atividades: true } },
    },
    orderBy: { criadoEm: "desc" },
    take: LIMITE_LISTA_OS + 1,
  });

  // auditoria 05/12, O6: o corpo continua o mesmo (as 100 mais recentes); o cabeçalho avisa quem quiser que há mais
  const cortada = ordens.length > LIMITE_LISTA_OS;
  return NextResponse.json(cortada ? ordens.slice(0, LIMITE_LISTA_OS) : ordens, {
    headers: cortada ? { [CABECALHO_LISTA_CORTADA]: String(LIMITE_LISTA_OS) } : undefined,
  });
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "criar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const usuarioId = session.user!.id;

  const body = await req.json();
  const parsed = osCreateSchema.safeParse(body);
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const prazoDigitado = lerPrazoDigitado(parsed.data.prazoExecucao);
  // Chamado do cliente: a abertura é AGORA, pelo relógio do servidor (não se digita nem se edita)
  const chamadoAbertoEm = parsed.data.chamadoDoCliente ? new Date() : null;
  if (prazoDigitado === undefined) return erroNoCampo("prazoExecucao", "Prazo para concluir inválido. Confira o campo.");

  // Como no Field (decisão do Edione, 23/12): a OS aberta no escritório tem tipo (no app do colaborador é opcional)
  if (!body?.execucao?.tipoOsId) return erroNoCampo("tipoOsId", MSG_SEM_TIPO_OS);

  // O que já foi feito: o registro repetido devolve a OS dele, antes de qualquer conferência (o cadastro pode ter mudado)
  const registro = parsed.data.registroDepois;
  if (registro) {
    const ja = await osDoRegistro(prisma, { empresaId, usuarioId }, registro);
    if (ja) return jaRegistrada(ja);
    const erroQuando = erroDoQuando(body.execucao.dataAgendada);
    if (erroQuando) return erroNoCampo("dataAgendada", erroQuando);
    const erroTermino = erroDoTermino(body.execucao.dataAgendada, registro.terminoEm);
    if (erroTermino) return erroNoCampo("terminoEm", erroTermino);
    body.execucao.avisarTecnicos = false; // o serviço já foi feito: não há OS nova a avisar
  }

  // As conferências só leem (nada é gravado antes de todas passarem): as que dependem só do corpo saem juntas; as do
  // cliente, assim que se sabe qual é ele. As recusas seguem na ordem de sempre
  const marcadorIds = [...new Set(parsed.data.marcadorIds ?? [])];
  const [prep, outrasLidas, marcadoresOk, contrato, { escolha, clienteId, cliente, inativo, erroLocal, equips }] = await Promise.all([
    // Quem executa é obrigatório ao abrir a OS: equipe OU colaboradores (+ veículo puxado/escolhido)
    prepararExecucao(empresaId, body?.execucao),
    // As outras atividades: a mesma conferência da primeira (quem executa, competência, data e veículo), da mesma empresa
    Promise.all((parsed.data.outrasAtividades ?? []).map((corpo) => prepararExecucao(empresaId, corpo))),
    marcadorIds.length ? prisma.osMarcador.count({ where: { empresaId, id: { in: marcadorIds }, ativo: true } }).then((n) => n === marcadorIds.length) : true,
    contratoDaOs(empresaId, parsed.data.contratoId),
    (async () => {
      // Cadastro único, fase 2: quem ainda não é Cliente é conferido aqui (permissão no servidor, sem gravar); a etiqueta
      // Cliente só é marcada logo antes de criar a OS. As conferências seguem com o cliente que já existe
      const escolha = await prepararEscolha(session.user!, "cliente", parsed.data.clienteId, "clienteId");
      const clienteId = escolha.ok ? escolha.paraConferir ?? "" : "";
      if (!escolha.ok) return { escolha, clienteId, cliente: null, inativo: null, erroLocal: null, equips: null };
      const [cliente, inativo, erroLocal, equips] = await Promise.all([
        // Cliente/endereço/contrato da mesma empresa
        clienteId ? prisma.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { id: true } }) : null,
        // Do contrato em vigor ou do retorno já marcado, a OS sai mesmo com o cliente inativo: o que existe segue até o fim
        parsed.data.contratoId || parsed.data.retornoId ? null : erroClienteInativo(empresaId, clienteId),
        // SEG-07: o local é do cliente da OS (e da empresa)
        erroDoLocalDaOs(empresaId, clienteId, parsed.data.unidadeId),
        // Equipamentos atendidos (opcional): só do cliente da OS e ativos
        parsed.data.equipamentoIds?.length ? equipamentosDoCliente(empresaId, clienteId, parsed.data.equipamentoIds) : null,
      ]);
      return { escolha, clienteId, cliente, inativo, erroLocal, equips };
    })(),
  ]);
  if ("erro" in prep) return erroNoCampo("execucao", prep.erro);
  const outras: ExecucaoPreparada[] = [];
  for (const [i, p] of outrasLidas.entries()) {
    if ("erro" in p) return NextResponse.json({ erro: `Atividade ${i + 2}: ${p.erro}` }, { status: 400 });
    outras.push(p.execucao);
  }
  if (!marcadoresOk) return NextResponse.json({ erro: "Marcador inválido. Escolha outro." }, { status: 400 });
  if (!escolha.ok) return escolha.resposta;
  parsed.data.clienteId = clienteId;
  if (clienteId && !cliente) return erroNoCampo("clienteId", "Cliente inválido. Escolha outro.");
  if (inativo) return erroNoCampo("clienteId", inativo);
  if (erroLocal) return erroNoCampo("unidadeId", erroLocal);
  if ("erro" in contrato) return erroNoCampo("contratoId", contrato.erro);
  if (equips?.erro) return NextResponse.json({ erro: equips.erro }, { status: 400 });
  const equipamentoIds: string[] = equips?.validos ?? [];

  // Retorno programado: a OS nasceu do "Cliente confirmou" (o retorno fica Confirmado e ligado a ela). Sem a permissão
  // ou com o módulo desligado, a OS é criada e o retorno fica como estava
  const retornoId = parsed.data.retornoId && pode(session.user!.permissoes as Permissoes, "retornos", "gerenciar", session.user!.role)
    && !(await exigirModuloNaApi(empresaId, "retornos")) ? parsed.data.retornoId : null;

  // Lote 8: OS de garantia — só com o último serviço no mesmo equipamento (ou local) ainda em garantia, hoje
  // (fora do prazo, só por cortesia: com o motivo e a permissão "Dar garantia fora do prazo")
  let garantiaDeOsId: string | null = null;
  let garantiaCortesiaMotivo: string | null = null;
  let textoGarantia = "";
  if (parsed.data.emGarantia) {
    const servico = await servicoAnterior(empresaId, { equipamentoIds, unidadeId: parsed.data.unidadeId || null, clienteId: parsed.data.clienteId });
    const cortesia = {
      pode: pode(session.user!.permissoes as Permissoes, "ordens", "garantiaCortesia", session.user!.role),
      motivo: lerMotivoCortesia(parsed.data.garantiaCortesiaMotivo),
    };
    const motivo = motivoNaoMarcarGarantia({ servico, temFatura: false, cancelada: false, cortesia });
    if (motivo) return NextResponse.json({ erro: motivo }, { status: 409 });
    garantiaDeOsId = servico!.osId;
    garantiaCortesiaMotivo = servico!.situacao !== "vigente" ? cortesia.motivo : null;
    textoGarantia = garantiaCortesiaMotivo
      ? historicoCortesia(servico!, garantiaCortesiaMotivo)
      : `Garantia do serviço da ${servico!.rotulo}. A OS não gera cobrança.`;
  }
  if (escolha.marca) {
    const g = await escolha.gravar();
    if (!g.ok) return g.resposta;
    parsed.data.clienteId = g.id ?? "";
  }

  let os;
  let primeiraAtividadeId = "";
  try {
  os = await prisma.$transaction(async (tx) => {
   if (retornoId) await travarRetornoAberto(tx, empresaId, retornoId, parsed.data.clienteId);
   // Número pelo contador da empresa, sob trava, na mesma transação do INSERT
   const numero = await proximoNumeroOs(tx, empresaId);
   // A trava do número enfileira os envios da empresa: o segundo toque já vê a OS do primeiro
   const ja = registro && await osDoRegistro(tx, { empresaId, usuarioId }, registro);
   if (ja) throw ja;
   const criada = await tx.ordemServico.create({
    data: {
      empresaId,
      numero,
      clienteId: parsed.data.clienteId,
      unidadeId: parsed.data.unidadeId || null,
      contratoId: contrato.contratoId ?? null,
      responsavelId: usuarioId,
      criadoPorId: usuarioId,
      prioridade: parsed.data.prioridade as any,
      status: "ABERTA",
      descricao: parsed.data.descricao,
      previsaoConclusao: parsed.data.previsaoConclusao ? new Date(parsed.data.previsaoConclusao) : null,
      // O que a pessoa digitou vence; sem nada digitado, o padrão do tipo contado do dia agendado
      prazoExecucao: prazoAoCriar({ digitado: prazoDigitado, dataAgendada: prep.execucao.dataAgendada, diasDoTipo: parsed.data.usarPrazoPadrao === false ? null : prep.execucao.prazoExecucaoDias }),
      chamadoAbertoEm,
      observacoes: parsed.data.observacoes || null,
      // OS igual ao Field (parte 7): o Tipo de OS da OS é o escolhido para a 1ª atividade
      tipoOsId: prep.execucao.tipoOsId ?? null,
      ...(garantiaDeOsId && { emGarantia: true, garantiaDeOsId, garantiaCortesiaMotivo }),
    },
   });
   // Chamado de cliente em contrato: fixa os limites do prazo de atendimento (comparecer e resolver)
   if (chamadoAbertoEm) await fixarLimitesDaOs(tx, criada.id);
   const osComTipo = !!prep.execucao.tipoOsId;
   const atividadeId = await criarPrimeiraAtividade(tx, empresaId, criada.id, prep.execucao, { osComTipo, ...(registro && { feito: { inicio: prep.execucao.dataAgendada!, fim: new Date(registro.terminoEm) } }) });
   primeiraAtividadeId = atividadeId;
   for (const o of outras) await criarPrimeiraAtividade(tx, empresaId, criada.id, o, { osComTipo });
   if (marcadorIds.length) await tx.osMarcadorVinculo.createMany({ data: marcadorIds.map((marcadorId) => ({ ordemServicoId: criada.id, marcadorId, empresaId })) });
   if (equipamentoIds.length) await tx.atividadeEquipamento.createMany({ data: equipamentoIds.map((equipamentoId) => ({ atividadeId, equipamentoId })) });
   await tx.osHistorico.create({
    data: { ordemServicoId: criada.id, usuarioId, acao: "OS criada", detalhes: `Ordem de serviço ${numero} criada.` },
   });
   if (registro) await gravarRegistroDepois(tx, { empresaId, usuarioId }, { id: criada.id, feitoEm: prep.execucao.dataAgendada! }, registro);
   if (garantiaDeOsId) {
    await tx.osHistorico.create({
     data: { ordemServicoId: criada.id, usuarioId, acao: garantiaCortesiaMotivo ? "Marcada como garantia por cortesia" : "Marcada como garantia", detalhes: textoGarantia },
    });
   }
   if (retornoId) await confirmarRetorno(empresaId, retornoId, { osId: criada.id, clienteId: criada.clienteId }, session.user!.name ?? "Usuário", tx);
   return criada;
  });
  } catch (e) {
    if (e instanceof JaRegistrada) return jaRegistrada(e);
    if (e instanceof ErroRetornoFechado) return NextResponse.json({ erro: e.message }, { status: 409 });
    throw e;
  }

  // Central da OS: a 1ª atividade agendada com data já põe a OS em "Agendada"
  await sincronizarStatusOs(os.id, empresaId, usuarioId);
  return NextResponse.json(registro ? { ...os, atividadeId: primeiraAtividadeId } : os, { status: 201 });
}
