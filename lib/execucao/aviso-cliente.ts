/**
 * Aviso ao cliente pelo app do técnico ("A caminho" / "Cheguei") — o lado do SERVIDOR. Reaproveita o
 * que o sistema já usa para falar com o cliente: o e-mail sai pelo mesmo envio (`enviarEmail`: Resend
 * da empresa, modelo editável, registro em email_logs), para os mesmos contatos das comunicações de
 * Ordens (`getEmailsComunicacao`), e o registro fica no histórico da OS (`OsHistorico`). O que é
 * próprio daqui:
 *  - o toque fica gravado em `atividade_avisos`, um por atividade/evento/dia — a chave única é o que
 *    impede o segundo aviso quando o técnico toca de novo (ou dois aparelhos tocam juntos);
 *  - o aviso só sai se o toque chegou dentro da janela (lib/tecnico/aviso-cliente): o que subiu tarde
 *    da fila do aparelho registra o horário e NÃO avisa;
 *  - WhatsApp: o sistema não tem integração de envio — o app abre o WhatsApp do técnico com a mensagem
 *    pronta. O número só vai para o aparelho com "Exibir contatos do cliente" ligado.
 */
import { SELECT_ACESSO_DO_AVISO, acessoEncerrado } from "@/lib/portal/avisos-local";
import { CanalComunicacao, TipoComunicacao } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { marcarComparecimento } from "@/lib/atendimento/prazo-server";
import { chaveDiaBR, diaCivilDeChave } from "@/lib/fuso";
import { baseUrl, emailConfigAtiva, enviarEmail, getContatosComunicacao, getEmailsComunicacao, montarDestinatarios } from "@/lib/email";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { clienteDaOsEntraNoPortal } from "@/lib/portal/entrada-server";
import { linkDoPortal } from "@/lib/portal/senha-provisoria";
import {
  ACAO_HISTORICO, EVENTOS_AVISO, TEMPLATE_AVISO, decidirAviso, horarioDoToque, recadoAviso,
  type AvisoCliente, type AvisoClienteRetrato, type AvisosTela, type EventoAviso, type StatusAviso,
} from "@/lib/tecnico/aviso-cliente";
import { chegadasAbertas, fimDaVisitaNaoConcluida } from "@/lib/os/em-curso-server";
import { travaDiaFuturo, type ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { travaIniciarAtividade } from "@/lib/pedido-cliente/server";
import { travaDosFormularios } from "@/lib/formularios/tipo-os-server";
import { ACAO_LONGE, detalheLonge } from "@/lib/tecnico/chegada-longe";
import { gravarPosicaoDoLocal } from "@/lib/execucao/posicao-local";
import { DO_APP } from "@/lib/colaborador/app";
import { MOTIVO_CLIENTE_NAO_RECEBE, MOTIVO_CLIENTE_SEM_EMAIL, MOTIVO_LOCAL_SEM_CONTATO, MOTIVO_EMPRESA_SEM_EMAIL, PREFIXO_FALHA_ENVIO } from "@/lib/os/aviso-chegada";
import { CONTATO_DO_CLIENTE_INTEIRO } from "@/lib/portal/avisos-local";
import { horaBR } from "@/lib/fuso";

const ok = <T>(dados: T, status = 200): ResultadoAcao<T> => ({ ok: true, status, dados });
const limpo = (v: string | null | undefined) => (v ?? "").trim();

/** O relógio do aparelho: `em` = hora do toque; `agoraAparelho` = hora do envio (o mesmo relógio). */
export interface RelogioAparelho { em?: string | null; agoraAparelho?: string | null }

const SELECT_OS = {
  id: true, numero: true, chamadoNumero: true, status: true, clienteId: true, unidadeId: true,
  unidade: { select: { nome: true, contatoResponsavel: { select: { nome: true, whatsapp: true, ativo: true, ...SELECT_ACESSO_DO_AVISO } } } },
  cliente: { select: { id: true, nome: true, nomeFantasia: true, celular: true, emailReceberOs: true, emailsCopia: true } },
  contatoOrigem: { select: { email: true, whatsapp: true, ativo: true, ...SELECT_ACESSO_DO_AVISO } },
} as const;

/**
 * Quem recebe o e-mail: o contato que abriu o chamado (se a OS tem um, ativo e com e-mail) e os
 * contatos das comunicações de Ordens do cliente — a mesma resolução dos outros e-mails de OS. Avisos por local
 * (#607, item g): o Usuário de local só recebe se o local da OS é um dos dele, e quem saiu não recebe (lib/portal/avisos-local).
 */
export async function destinatariosDaOs(os: {
  /** O local da OS (obrigatório no tipo: sem ele, o aviso seria do cliente inteiro e o Usuário de local não receberia) */
  unidadeId: string | null;
  cliente: { id: string; emailReceberOs: boolean; emailsCopia: string[] };
  contatoOrigem: ({ email: string | null; ativo: boolean } & AcessoDoContato) | null;
}): Promise<{ para: string; cc: string[] } | { motivo: string }> {
  if (!os.cliente.emailReceberOs) return { motivo: MOTIVO_CLIENTE_NAO_RECEBE };
  const doChamado = os.contatoOrigem?.ativo && !acessoEncerrado(os.contatoOrigem) && limpo(os.contatoOrigem.email) ? [limpo(os.contatoOrigem.email)] : [];
  const dest = montarDestinatarios([...doChamado, ...await getEmailsComunicacao(os.cliente.id, TipoComunicacao.ORDENS, { unidadeId: os.unidadeId })], os.cliente);
  if (dest) return dest;
  // Há quem receba OS por e-mail neste cliente, só que de outros locais: o aviso diz isso, e não "sem e-mail"
  const deOutroLocal = await prisma.comunicacaoPreferencia.count({
    where: { clienteId: os.cliente.id, tipo: TipoComunicacao.ORDENS, canal: { in: [CanalComunicacao.EMAIL, CanalComunicacao.AMBOS] }, contato: { ativo: true, papelPortal: "LOCAL", NOT: [{ email: null }, { email: "" }] } },
  });
  return { motivo: deOutroLocal ? MOTIVO_LOCAL_SEM_CONTATO : MOTIVO_CLIENTE_SEM_EMAIL };
}

/**
 * O WhatsApp do cliente para o toque manual do técnico: o contato que abriu o chamado, depois o
 * contato das comunicações de Ordens que aceita WhatsApp, depois o responsável pelo local, depois o contato principal / celular do cadastro.
 */
export async function whatsappParaAviso(os: DadosDoDestino): Promise<string | null> {
  return (await destinoDoWhatsapp(os))?.whatsapp ?? null;
}

/** Quem saiu (acesso por local inativado ou bloqueado) não recebe nem o aviso do chamado que abriu */
type AcessoDoContato = { papelPortal?: string | null; senha?: string | null; acessoBloqueadoEm?: Date | null };
type DadosDoDestino = {
  clienteId: string; unidadeId: string | null; cliente: { celular: string | null };
  contatoOrigem: ({ nome?: string | null; whatsapp: string | null; ativo: boolean } & AcessoDoContato) | null;
  /** O contato responsável pelo local da OS (ficha do local): fala por ele antes do contato principal do cliente */
  unidade?: { contatoResponsavel?: ({ nome: string | null; whatsapp: string | null; ativo: boolean } & AcessoDoContato) | null } | null;
};

/**
 * G6 (teste de campo 19/12): o mesmo destino de `whatsappParaAviso`, com o NOME de quem recebe, para a mensagem
 * cumprimentar a pessoa ("Olá, Maria."). O celular do cadastro do cliente não tem nome: nome null.
 */
export async function destinoDoWhatsapp(os: DadosDoDestino): Promise<{ whatsapp: string; nome: string | null } | null> {
  if (os.contatoOrigem?.ativo && !acessoEncerrado(os.contatoOrigem) && limpo(os.contatoOrigem.whatsapp)) return { whatsapp: limpo(os.contatoOrigem.whatsapp), nome: limpo(os.contatoOrigem.nome) || null };
  const deOrdens = (await getContatosComunicacao(os.clienteId, TipoComunicacao.ORDENS, { unidadeId: os.unidadeId }))
    .find((c) => (c.canal === CanalComunicacao.WHATSAPP || c.canal === CanalComunicacao.AMBOS) && limpo(c.whatsapp));
  if (deOrdens) return { whatsapp: limpo(deOrdens.whatsapp), nome: limpo(deOrdens.nome) || null };
  const responsavel = os.unidade?.contatoResponsavel;
  if (responsavel?.ativo && !acessoEncerrado(responsavel) && limpo(responsavel.whatsapp)) return { whatsapp: limpo(responsavel.whatsapp), nome: limpo(responsavel.nome) || null };
  // o principal que só atende outros locais não recebe o recado desta OS
  // a ordem de whatsappContatoPrincipal (contato principal com WhatsApp, depois o celular do cadastro), com o nome
  const principal = await prisma.contatoCliente.findFirst({
    where: { clienteId: os.clienteId, ativo: true, principal: true, NOT: { whatsapp: null }, OR: [...CONTATO_DO_CLIENTE_INTEIRO.OR, ...(os.unidadeId ? [{ locaisPortal: { some: { unidadeId: os.unidadeId } } }] : [])] }, orderBy: { criadoEm: "asc" }, select: { nome: true, whatsapp: true },
  });
  if (limpo(principal?.whatsapp)) return { whatsapp: limpo(principal!.whatsapp), nome: limpo(principal!.nome) || null };
  const celular = limpo(os.cliente.celular);
  return celular ? { whatsapp: celular, nome: null } : null;
}

/** O WhatsApp do cliente desta OS (para o toque de 1 botão no topo da OS); só com "Exibir contatos do cliente". */
export async function whatsappDoCliente(empresaId: string, config: { exibirContatosCliente: boolean }, osId: string): Promise<string | null> {
  if (!config.exibirContatosCliente) return null;
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: SELECT_OS });
  return os ? whatsappParaAviso(os) : null;
}

/**
 * O que foi registrado HOJE (Brasília) em cada uma destas atividades, por evento. A chegada de outro dia que ainda está
 * aberta (chegou às 23:58, já são 00:02) vem junto: o app abre a OS sem pedir outro "Cheguei" (lib/os/em-curso-server).
 */
export async function avisosDeHojePorAtividade(atividadeIds: string[], agora: Date = new Date()): Promise<Map<string, AvisosTela>> {
  const porAtividade = new Map<string, AvisosTela>();
  if (!atividadeIds.length) return porAtividade;
  const dia = diaCivilDeChave(chaveDiaBR(agora))!;
  const [linhas, abertas, encerradas] = await Promise.all([
    prisma.atividadeAviso.findMany({
      where: { atividadeId: { in: atividadeIds }, dia }, select: { atividadeId: true, evento: true, registradoEm: true, avisoStatus: true },
    }),
    chegadasAbertas({ id: { in: atividadeIds } }, agora),
    fimDaVisitaNaoConcluida(atividadeIds),
  ]);
  for (const [id, c] of abertas) porAtividade.set(id, { CHEGOU: { em: c.em.toISOString(), status: c.status as StatusAviso } });
  for (const l of linhas) {
    if (!(EVENTOS_AVISO as readonly string[]).includes(l.evento)) continue;
    // O da visita encerrada sem concluir não vale no retorno
    if (l.registradoEm <= (encerradas.get(l.atividadeId) ?? 0)) continue;
    const avisos = porAtividade.get(l.atividadeId) ?? {};
    avisos[l.evento as EventoAviso] = { em: l.registradoEm.toISOString(), status: l.avisoStatus as StatusAviso };
    porAtividade.set(l.atividadeId, avisos);
  }
  return porAtividade;
}

/** O que foi registrado HOJE (Brasília) nesta atividade, por evento. */
export async function avisosDeHoje(atividadeId: string, agora: Date = new Date()): Promise<AvisosTela> {
  return (await avisosDeHojePorAtividade([atividadeId], agora)).get(atividadeId) ?? {};
}

/**
 * O que o retrato da atividade leva para o app: null com a permissão desligada (os botões não
 * aparecem). O número do WhatsApp só sai do servidor com "Exibir contatos do cliente" ligado.
 */
export async function avisoParaRetrato(
  empresaId: string, config: { avisarCliente: boolean; exibirContatosCliente: boolean }, osId: string,
): Promise<AvisoClienteRetrato | null> {
  if (!config.avisarCliente) return null;
  const [empresa, os] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true } }),
    config.exibirContatosCliente ? prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: SELECT_OS }) : null,
  ]);
  return {
    empresa: limpo(empresa?.nomeFantasia) || limpo(empresa?.nome),
    whatsapp: os ? await whatsappParaAviso(os) : null,
  };
}

/** Outro técnico da mesma visita que toca até este tempo depois não repete o e-mail; mais tarde, é outra chegada */
const JANELA_MESMA_VISITA_MS = 60 * 60_000;

/**
 * O mesmo aviso já saiu hoje por outra atividade desta OS? Duas atividades na mesma visita (preventiva e corretiva), ou
 * dois técnicos que chegam juntos, são um aviso só para o cliente. Devolve a hora do toque que o cliente recebeu.
 */
async function avisoDaMesmaVisita(o: { empresaId: string; osId: string; atividadeId: string; evento: EventoAviso; dia: Date; usuarioId: string | null; registradoEm: Date }): Promise<Date | null> {
  const recente = { registradoEm: { gte: new Date(o.registradoEm.getTime() - JANELA_MESMA_VISITA_MS) } };
  const ja = await prisma.atividadeAviso.findFirst({
    where: {
      empresaId: o.empresaId, evento: o.evento, dia: o.dia, avisoStatus: "ENVIADO", avisoPara: { not: null }, atividadeId: { not: o.atividadeId },
      atividade: { ordemServicoId: o.osId }, OR: [...(o.usuarioId ? [{ usuarioId: o.usuarioId }] : []), recente],
    },
    orderBy: { registradoEm: "desc" }, select: { registradoEm: true },
  });
  return ja?.registradoEm ?? null;
}

/**
 * O técnico tocou "A caminho" / "Cheguei": grava o horário (uma vez por dia), avisa o cliente por
 * e-mail se ainda estiver em tempo e deixa no histórico da OS. Repetir não é erro e não avisa de novo.
 * Nunca falha por causa do e-mail: o horário fica, e o motivo de o aviso não ter saído também.
 */
export async function avisarCliente(ctx: ContextoExecucao, d: AvisoCliente, relogio: RelogioAparelho = {}, agora: Date = new Date()) {
  const { empresaId, atividade } = ctx;
  const { registradoEm, atrasoMs } = horarioDoToque(relogio.em, agora.getTime(), relogio.agoraAparelho);
  // N4 (decisão do Edione): OS de dia futuro não tem "Cheguei" nem "A caminho" no app — nada é gravado, ninguém é avisado
  const futuro = await travaDiaFuturo(ctx, registradoEm, relogio);
  if (futuro) return { ok: false, status: 409, erro: futuro } as ResultadoAcao<never>;
  // "Cheguei" é começar: o cliente que exige o pedido dele ANTES da execução (lib/pedido-cliente) trava aqui, antes de
  // registrar a chegada — o técnico vê o motivo e o escritório informa o pedido (ou libera)
  if (d.evento === "CHEGOU") {
    const semPedido = await travaIniciarAtividade(empresaId, atividade.id);
    if (semPedido) return { ok: false, status: 409, erro: semPedido } as ResultadoAcao<never>;
  }
  const dia = diaCivilDeChave(chaveDiaBR(registradoEm))!;
  const chave = { atividadeId_evento_dia: { atividadeId: atividade.id, evento: d.evento, dia } };

  // A chave única decide quem é o primeiro: só ele segue para o aviso
  const { count } = await prisma.atividadeAviso.createMany({
    data: [{ empresaId, atividadeId: atividade.id, evento: d.evento, dia, registradoEm, usuarioId: ctx.usuarioId }], skipDuplicates: true,
  });
  const ja = count ? null : await prisma.atividadeAviso.findUnique({ where: chave, select: { registradoEm: true, avisoStatus: true } });
  // 23/12 (retorno no mesmo dia): o registro é da visita encerrada sem concluir. O toque de agora toma o lugar dele e
  // segue como uma chegada nova (começa a atividade e avisa o cliente); a chegada anterior fica no histórico da OS
  const encerrada = ja && (await fimDaVisitaNaoConcluida([atividade.id])).get(atividade.id);
  const tomouOLugar = !!ja && !!encerrada && ja.registradoEm <= encerrada && registradoEm > encerrada
    && (await prisma.atividadeAviso.updateMany({
      where: { atividadeId: atividade.id, evento: d.evento, dia, registradoEm: ja.registradoEm },
      data: { registradoEm, usuarioId: ctx.usuarioId, avisoStatus: "PENDENTE", avisoDetalhe: null, avisoPara: null, avisoEm: null, avisoCienteEm: null, avisoCientePorId: null },
    })).count > 0;
  if (!count && !tomouOLugar) {
    return ok({ evento: d.evento, em: (ja?.registradoEm ?? registradoEm).toISOString(), status: (ja?.avisoStatus ?? "PENDENTE") as StatusAviso, jaEstava: true, aviso: null });
  }

  // "Cheguei" é o comparecimento do prazo de atendimento: o primeiro da OS para o relógio
  if (d.evento === "CHEGOU") await marcarComparecimento(prisma, atividade.ordemServico.id, registradoEm);
  // G (Pronto pra janeiro 2): chegou = começou. A atividade Agendada passa a Em andamento (hora do toque) e a OS
  // segue para Em execução pelo status automático — o ajuste manual de status da OS é respeitado (sincronizarStatusOs)
  // import() tardio: acoes → sincronizar-status → aceite-server → este arquivo; importar acoes no topo fecharia o ciclo
  // Com formulário do tipo de OS obrigatório ao iniciar, a chegada fica registrada e a atividade começa quando ele é
  // respondido (o app manda o início depois das respostas)
  if (d.evento === "CHEGOU" && !(await travaDosFormularios(empresaId, atividade.id, "iniciar"))) await (await import("@/lib/execucao/acoes")).iniciarAtividade(ctx, relogio);

  const [config, os, chegada, tecnico, portal] = await Promise.all([
    carregarConfigApp(empresaId),
    prisma.ordemServico.findFirst({ where: { id: atividade.ordemServico.id, empresaId }, select: SELECT_OS }),
    d.evento === "A_CAMINHO" ? prisma.atividadeAviso.findUnique({ where: { atividadeId_evento_dia: { atividadeId: atividade.id, evento: "CHEGOU", dia } }, select: { id: true } }) : null,
    // Varredura 23/12: a portaria precisa do nome de quem chega e o síndico, de qual local; o botão, só com acesso ao portal
    atividade.tecnicoId ? prisma.tecnico.findFirst({ where: { id: atividade.tecnicoId, empresaId }, select: { nome: true } }) : null,
    clienteDaOsEntraNoPortal(empresaId, atividade.ordemServico.id).catch(() => false),
  ]);

  let status: StatusAviso;
  let detalhe: string | null = null;
  let para: string | null = null;
  let jaAvisado: Date | null = null;
  const decisao = decidirAviso({ ligado: config.avisarCliente, atrasoMs, evento: d.evento, chegadaRegistrada: !!chegada, osCancelada: os?.status === "CANCELADA" });
  if (!decisao.enviar) ({ status, detalhe } = decisao);
  else if (!os) { status = "INDISPONIVEL"; detalhe = "OS não encontrada. Atualize a página."; }
  else if ((jaAvisado = await avisoDaMesmaVisita({ empresaId, osId: os.id, atividadeId: atividade.id, evento: d.evento, dia, usuarioId: ctx.usuarioId, registradoEm }))) {
    status = "ENVIADO"; detalhe = `cliente já avisado às ${horaBR(jaAvisado)}, na mesma visita`;
  }
  else {
    const dest = await destinatariosDaOs(os);
    if ("motivo" in dest) { status = "SEM_DESTINO"; detalhe = dest.motivo; }
    else if (!(await emailConfigAtiva(empresaId))) { status = "INDISPONIVEL"; detalhe = MOTIVO_EMPRESA_SEM_EMAIL; }
    else {
      let envio: Awaited<ReturnType<typeof enviarEmail>>;
      try {
        envio = await enviarEmail(empresaId, {
          tipo: TEMPLATE_AVISO[d.evento], para: dest.para, cc: dest.cc, referenciaId: os.id, referenciaTipo: "OrdemServico",
          variaveis: { cliente_nome: limpo(os.cliente.nomeFantasia) || os.cliente.nome, numero_os: os.chamadoNumero || os.numero, link_portal: portal ? linkDoPortal(baseUrl(), `/portal/chamados/${os.id}`) : "" },
          dados: [{ rotulo: "Local", valor: os.unidade?.nome }, { rotulo: "Técnico", valor: tecnico?.nome }],
        });
      } catch (e) {
        console.error("[aviso ao cliente] falha ao enviar o e-mail", e);
        envio = { ok: false, erro: "erro inesperado" };
      }
      if (envio.ok) { status = "ENVIADO"; para = envio.para ?? dest.para; }
      else if (envio.semDestinatario) { status = "SEM_DESTINO"; detalhe = envio.erro ?? null; }
      else { status = "INDISPONIVEL"; detalhe = `${PREFIXO_FALHA_ENVIO}: ${envio.erro ?? "sem detalhe"}`; }
    }
  }

  await prisma.atividadeAviso.update({
    where: chave, data: { avisoStatus: status, avisoDetalhe: detalhe?.slice(0, 500) ?? null, avisoPara: para, avisoEm: para ? new Date() : null },
  });
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: ACAO_HISTORICO[d.evento], criadoEm: registradoEm,
      detalhes: `"${atividade.titulo}": ${jaAvisado ? `horário registrado; ${detalhe}` : status === "ENVIADO" ? `cliente avisado por e-mail (${para})` : `horário registrado; cliente não avisado: ${detalhe}`} ${DO_APP}`.slice(0, 1000),
    },
  });
  // Leva campo (item 18): "Cheguei" longe do endereço da OS, confirmado no app — fica para o escritório conferir
  if (d.evento === "CHEGOU" && d.longe) {
    await prisma.osHistorico.create({
      data: { ordemServicoId: atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: ACAO_LONGE, criadoEm: registradoEm, detalhes: detalheLonge(atividade.titulo, d.longe).slice(0, 1000) },
    });
  }
  // Chegada pelo GPS (segunda rodada, item 5): a unidade sem posição no cadastro fica com a do aparelho na chegada —
  // só com o rastreamento ligado e só se ela ainda estiver sem posição (lib/execucao/posicao-local)
  if (d.evento === "CHEGOU" && d.posicaoLocal) await gravarPosicaoDoLocal(ctx, d.posicaoLocal, registradoEm);

  return ok({ evento: d.evento, em: registradoEm.toISOString(), status, jaEstava: false, aviso: recadoAviso(d.evento, status) }, 201);
}
