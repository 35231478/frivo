/**
 * ENVIO DO RELATÓRIO AO CLIENTE (leva "Teste de campo 05/12", PR R2): o lado do SERVIDOR. As regras puras estão em
 * lib/relatorio-envio/regras.ts.
 *
 *  - LINK CURTO (`relatorio_links`): /r/<código> leva ao relatório público da atividade. Cada envio tem o seu (a
 *    primeira abertura dele é o "aberto" do envio); o link "de copiar" da OS é o que não é de nenhum envio. Cancelar
 *    tira todos do ar (a mesma 404 do código que não existe) e troca o token do link comprido; renovar faz o mesmo e
 *    já cria o link novo de copiar.
 *  - DESTINATÁRIOS: os contatos marcados na aba Comunicação do cliente para "Ordens" (OS, agendamentos, PMOC,
 *    relatórios de serviço), pelo canal escolhido lá. O e-mail respeita o "Recebe relatórios" do cadastro do cliente.
 *    Sem ninguém marcado, valem o contato principal e o cadastro do cliente (o telefone e o e-mail que já estão lá).
 *    WhatsApp: até a integração oficial, quem envia é o escritório, pelo WhatsApp dele, com a mensagem pronta.
 *  - REGISTRO (`relatorio_envios`): a quem, canal, quando, situação e quem enviou; cada passo também na trilha da OS.
 *  - AUTOMÁTICO: `relatorioConcluido` é a função única de "relatório concluído → enviar se a empresa escolheu o
 *    automático". Um envio automático por atividade, contato e canal (a chave única decide). Nunca trava a conclusão.
 *
 * Tudo por empresa: atividade, OS, contato ou envio de outra empresa é tratado como inexistente (a mesma 404).
 */
import { randomBytes, randomUUID } from "node:crypto";
import { CanalComunicacao, Prisma, TipoComunicacao } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MSG_AGUARDA_RT } from "@/lib/relatorio-os/revisao-rt";
import { aguardaRt } from "@/lib/relatorio-os/revisao-rt-server";
import { baseUrl, emailConfigAtiva, enviarEmail, getContatosComunicacao } from "@/lib/email";
import { CONTATO_DO_CLIENTE_INTEIRO } from "@/lib/portal/avisos-local";
import { atividadeDoRelatorioCancelada, TITULO_CANCELADO } from "@/lib/publico/cancelado";
import { textoLinkVencido } from "@/lib/publico/textos-do-link";
import { atividadeVencidaNoLink } from "@/lib/publico/validade-server";
import { linkRelatorioAtividade, novoTokenRelatorio, tokenRelatorioNoFormato } from "@/lib/relatorio-atividade-link";
import { contarEquipamentosAtendidos } from "@/lib/os/equipamentos-atendidos";
import { ehAberturaDaPagina } from "@/lib/orcamentos/ciclo";
import { comEscopo } from "@/lib/escopo/proprios";
import { whatsappLink } from "@/lib/utils";
import {
  caminhoCurto, codigoDeBytes, codigoNoFormato, dataDoRelatorio, descricaoPrevia,
  mensagemParaHtml, modoEfetivo, montarMensagem, textoQuantidade, tituloPrevia,
  type CanalEnvio, type ConfigEnvio, type DadosMensagem, type SituacaoEnvio,
} from "@/lib/relatorio-envio/regras";
import { whereOsSemContatoRelatorio } from "@/lib/relatorio-envio/pendencia";
import { TEMPLATE_AUTOMATICO, TEMPLATE_RELATORIO, modeloDoAutomatico } from "@/lib/relatorio-envio/modelo";

export class ErroEnvio extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export { TEMPLATE_RELATORIO };
export const ACAO_ENVIADO = "Relatório enviado ao cliente";
export const ACAO_NAO_ENVIADO = "Relatório ao cliente não enviado";
export const ACAO_WHATSAPP = "Relatório preparado no WhatsApp";
export const ACAO_LINK_CANCELADO = "Link do relatório cancelado";
export const ACAO_LINK_RENOVADO = "Link do relatório renovado";
export const MSG_NAO_CONCLUIDA = "O relatório é enviado depois que a atividade é concluída.";
const NAO_ENCONTRADO = "Não encontrado";
const limpo = (v: string | null | undefined) => (v ?? "").trim();

/* ───────── configuração da empresa ───────── */

export async function configDoEnvio(empresaId: string): Promise<ConfigEnvio> {
  const [c, email] = await Promise.all([
    prisma.configuracao.findUnique({ where: { empresaId }, select: { relatorioEnvioModo: true, relatorioEnvioMensagem: true } }),
    // CF-06: a chave antiga "OS concluída" ligada vale como "Automático" (lib/relatorio-envio/regras › modoEfetivo)
    prisma.emailConfig.findUnique({ where: { empresaId }, select: { notifOsConcluida: true } }),
  ]);
  return { modo: modoEfetivo(c?.relatorioEnvioModo, email?.notifOsConcluida), mensagem: c?.relatorioEnvioMensagem ?? null };
}

/** Grava a escolha única: a chave antiga "OS concluída" é desligada junto (daqui em diante vale só o que foi salvo aqui) */
export async function salvarConfigEnvio(empresaId: string, cfg: ConfigEnvio): Promise<ConfigEnvio> {
  const dados = { relatorioEnvioModo: cfg.modo, relatorioEnvioMensagem: cfg.mensagem };
  await prisma.$transaction([
    prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados }),
    prisma.emailConfig.updateMany({ where: { empresaId, notifOsConcluida: true }, data: { notifOsConcluida: false } }),
  ]);
  return configDoEnvio(empresaId);
}

/* ───────── a atividade e os dados da mensagem ───────── */

const SELECT_ATIVIDADE = {
  id: true, empresaId: true, status: true, titulo: true, tokenRelatorio: true, concluidaEm: true, dataAgendada: true, criadoEm: true,
  tipoOs: { select: { nome: true } },
  equipamentos: { select: { feito: true, equipamento: { select: { id: true } } } },
  ordemServico: {
    select: {
      id: true, numero: true, chamadoNumero: true, status: true, criadoPorId: true, unidadeId: true,
      unidade: { select: { nome: true } },
      cliente: { select: { id: true, nome: true, nomeFantasia: true, emailReceberRelatorios: true } },
      empresa: { select: { nome: true, nomeFantasia: true, logo: true } },
    },
  },
} satisfies Prisma.AtividadeOsSelect;
type Atividade = Prisma.AtividadeOsGetPayload<{ select: typeof SELECT_ATIVIDADE }>;

const nomeEmpresa = (e: { nome: string; nomeFantasia: string | null }) => limpo(e.nomeFantasia) || e.nome;

async function carregarAtividade(empresaId: string, atividadeId: string, osId?: string): Promise<Atividade | null> {
  return prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId, ...(osId && { ordemServicoId: osId }) }, select: SELECT_ATIVIDADE });
}

function dadosDaMensagem(a: Atividade, contatoNome: string | null, link: string): DadosMensagem {
  const os = a.ordemServico;
  return {
    contato_nome: limpo(contatoNome),
    servico: limpo(a.tipoOs?.nome) || limpo(a.titulo),
    quantidade_equipamentos: textoQuantidade(contarEquipamentosAtendidos([a])),
    localizacao: limpo(os.unidade?.nome),
    numero_os: limpo(os.chamadoNumero) || os.numero,
    link_relatorio: link,
    empresa_nome: nomeEmpresa(os.empresa),
  };
}

/* ───────── destinatários ───────── */

/** O destinatário que é o próprio cadastro do cliente, sem contato (no registro do envio, contato nulo) */
export const DO_CADASTRO = "CADASTRO";
const idDoContato = (d: Pick<Destinatario, "contatoId">) => (d.contatoId === DO_CADASTRO ? null : d.contatoId);

export interface Destinatario {
  contatoId: string; nome: string; email: string | null; whatsapp: string | null;
  /** Os canais por onde este contato recebe agora (vazio = marcado, mas sem e-mail/WhatsApp utilizável) */
  canais: CanalEnvio[];
  /** Ninguém marcado: veio do contato principal ou do cadastro do cliente */
  doCadastro?: boolean;
}

/**
 * Os contatos marcados para receber relatório (aba Comunicação › Ordens), com o canal escolhido para cada um. Avisos
 * por local (#607, item g): o Usuário de local só aparece se o local da OS é um dos dele.
 */
export async function destinatariosDoRelatorio(cliente: { id: string; emailReceberRelatorios: boolean }, unidadeId: string | null): Promise<Destinatario[]> {
  const contatos = await getContatosComunicacao(cliente.id, TipoComunicacao.ORDENS, { unidadeId });
  if (!contatos.length) return reservaDoCadastro(cliente);
  return contatos.map((c) => {
    const email = limpo(c.email) || null, whatsapp = limpo(c.whatsapp) || null;
    const porEmail = c.canal === CanalComunicacao.EMAIL || c.canal === CanalComunicacao.AMBOS;
    const porWhatsapp = c.canal === CanalComunicacao.WHATSAPP || c.canal === CanalComunicacao.AMBOS;
    const canais: CanalEnvio[] = [];
    if (porEmail && email && cliente.emailReceberRelatorios) canais.push("EMAIL");
    if (porWhatsapp && whatsapp) canais.push("WHATSAPP");
    return { contatoId: c.contatoId, nome: c.nome, email: porEmail ? email : null, whatsapp: porWhatsapp ? whatsapp : null, canais };
  });
}

/**
 * Enquanto ninguém está marcado para Ordens: o contato principal, completado pelo e-mail e pelo celular do cadastro do
 * cliente. Com alguém marcado (mesmo que só de outro local), a escolha da aba Comunicação vale e não há reserva.
 * A mesma regra está em whereOsSemContatoRelatorio (lib/relatorio-envio/pendencia).
 */
async function reservaDoCadastro(cliente: { id: string; emailReceberRelatorios: boolean }): Promise<Destinatario[]> {
  // sem-empresa: o cliente vem da OS, lida com a empresa
  const c = await prisma.cliente.findUnique({
    where: { id: cliente.id },
    select: {
      nome: true, nomeFantasia: true, email: true, celular: true,
      contatosCliente: { where: { ativo: true, principal: true, ...CONTATO_DO_CLIENTE_INTEIRO }, orderBy: { criadoEm: "asc" }, take: 1, select: { id: true, nome: true, email: true, whatsapp: true } },
      comunicacaoPreferencias: { where: { tipo: TipoComunicacao.ORDENS, contato: { ativo: true } }, take: 1, select: { id: true } },
    },
  });
  if (!c || c.comunicacaoPreferencias.length) return [];
  const principal = c.contatosCliente[0];
  const email = limpo(principal?.email) || limpo(c.email) || null, whatsapp = limpo(principal?.whatsapp) || limpo(c.celular) || null;
  const canais: CanalEnvio[] = [];
  if (email && cliente.emailReceberRelatorios) canais.push("EMAIL");
  if (whatsapp) canais.push("WHATSAPP");
  if (!canais.length) return [];
  return [{ contatoId: principal?.id ?? DO_CADASTRO, nome: limpo(principal?.nome) || limpo(c.nomeFantasia) || c.nome, email, whatsapp, canais, doCadastro: true }];
}

/* ───────── link curto ───────── */

function novoCodigo(): string {
  for (;;) { const c = codigoDeBytes(randomBytes(32)); if (c) return c; }
}

type Tx = Prisma.TransactionClient;

async function criarLink(db: Tx | typeof prisma, empresaId: string, atividadeId: string, usuarioId: string | null) {
  // 62^12 códigos: colisão é quase impossível, mas a chave única decide; numa colisão, sorteia de novo
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await db.relatorioLink.create({ data: { empresaId, atividadeId, codigo: novoCodigo(), criadoPorId: usuarioId }, select: { id: true, codigo: true } });
    } catch (e) {
      if (tentativa < 2 && e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
}

const urlCurta = (origem: string, codigo: string) => `${origem}${caminhoCurto(codigo)}`;

/** O link "de copiar" da atividade (o que não é de nenhum envio): o ativo, ou um novo */
export async function linkDeCopiar(ator: { empresaId: string; usuarioId: string }, osId: string, atividadeId: string, origem: string): Promise<{ link: string }> {
  const a = await carregarAtividade(ator.empresaId, atividadeId, osId);
  if (!a) throw new ErroEnvio(NAO_ENCONTRADO, 404);
  if (await aguardaRt(osId, ator.empresaId)) throw new ErroEnvio(MSG_AGUARDA_RT, 409);
  const ativo = await prisma.relatorioLink.findFirst({
    where: { empresaId: ator.empresaId, atividadeId, canceladoEm: null, envio: null }, orderBy: { criadoEm: "desc" }, select: { codigo: true },
  });
  const codigo = ativo?.codigo ?? (await criarLink(prisma, ator.empresaId, atividadeId, ator.usuarioId)).codigo;
  return { link: urlCurta(origem, codigo) };
}

/**
 * Cancela todos os links curtos da atividade (os dos envios também) e troca o token do link comprido: o que já foi
 * mandado deixa de abrir. `renovar`: já cria o link novo de copiar.
 * O link da atividade leva ao relatório da OS (lib/relatorio-os/destino-unico-server), e quem já abriu tem esse endereço:
 * o token dele troca junto (e o dos relatórios antigos desta atividade). Os links das outras atividades seguem valendo,
 * porque levam ao endereço novo. A medição completa (o documento do financeiro) não muda.
 */
export async function cancelarLinks(
  ator: { empresaId: string; usuarioId: string }, osId: string, atividadeId: string, op: { renovar: boolean; origem: string },
): Promise<{ link: string | null; linkComprido: string }> {
  const a = await carregarAtividade(ator.empresaId, atividadeId, osId);
  if (!a) throw new ErroEnvio(NAO_ENCONTRADO, 404);
  const agora = new Date();
  const tokenRelatorio = novoTokenRelatorio();
  const novo = await prisma.$transaction(async (tx) => {
    await tx.relatorioLink.updateMany({ where: { empresaId: ator.empresaId, atividadeId, canceladoEm: null }, data: { canceladoEm: agora, canceladoPorId: ator.usuarioId } });
    await tx.atividadeOs.update({ where: { id: atividadeId }, data: { tokenRelatorio } });
    const daOs = await tx.relatorioOs.findMany({
      where: { empresaId: ator.empresaId, ordemServicoId: osId, OR: [{ escopo: "GERAL" }, { escopo: "ATIVIDADE", atividadeId }] }, select: { id: true },
    });
    for (const r of daOs) await tx.relatorioOs.update({ where: { id: r.id }, data: { tokenPublico: randomUUID() } });
    await tx.osHistorico.create({
      data: { ordemServicoId: osId, usuarioId: ator.usuarioId, acao: op.renovar ? ACAO_LINK_RENOVADO : ACAO_LINK_CANCELADO, detalhes: `"${a.titulo}": o link anterior não abre mais`.slice(0, 500) },
    });
    return op.renovar ? criarLink(tx, ator.empresaId, atividadeId, ator.usuarioId) : null;
  });
  return { link: novo ? urlCurta(op.origem, novo.codigo) : null, linkComprido: linkRelatorioAtividade({ id: atividadeId, tokenRelatorio }) };
}

/* ───────── o link aberto pelo cliente ───────── */

const SELECT_PREVIA = {
  id: true, empresaId: true, status: true, titulo: true, tokenRelatorio: true, concluidaEm: true, dataAgendada: true, criadoEm: true,
  tipoOs: { select: { nome: true } },
  ordemServico: { select: { status: true, clienteId: true, unidade: { select: { nome: true } }, empresa: { select: { nome: true, nomeFantasia: true, logo: true } } } },
} satisfies Prisma.AtividadeOsSelect;
type AtividadePrevia = Prisma.AtividadeOsGetPayload<{ select: typeof SELECT_PREVIA }>;

export interface PreviaRelatorio { titulo: string; descricao: string; empresa: string; temLogo: boolean }

/** Cancelado ou vencido, a prévia diz o mesmo que a página: a empresa, e nada do serviço */
async function previa(a: AtividadePrevia): Promise<PreviaRelatorio> {
  const empresa = nomeEmpresa(a.ordemServico.empresa), temLogo = !!a.ordemServico.empresa.logo;
  if (atividadeDoRelatorioCancelada(a.ordemServico.status, a.status)) return { titulo: TITULO_CANCELADO, empresa, temLogo, descricao: "" };
  if (await atividadeVencidaNoLink(a)) return { titulo: textoLinkVencido().titulo, empresa, temLogo, descricao: "" };
  return {
    titulo: tituloPrevia(empresa), empresa, temLogo,
    descricao: descricaoPrevia({ tipoOs: limpo(a.tipoOs?.nome) || limpo(a.titulo), localizacao: a.ordemServico.unidade?.nome ?? null, data: dataDoRelatorio(a) }),
  };
}

/** O link curto ATIVO pelo código (cancelado, inexistente ou fora do formato: null, a mesma 404) */
export async function linkPorCodigo(codigo: unknown) {
  if (!codigoNoFormato(codigo)) return null;
  const l = await prisma.relatorioLink.findUnique({
    where: { codigo }, select: { id: true, empresaId: true, canceladoEm: true, atividade: { select: SELECT_PREVIA } },
  });
  if (!l || l.canceladoEm) return null;
  return { id: l.id, empresaId: l.empresaId, destino: linkRelatorioAtividade({ id: l.atividade.id, tokenRelatorio: l.atividade.tokenRelatorio }), previa: await previa(l.atividade), logo: l.atividade.ordemServico.empresa.logo };
}

/** A prévia do link comprido (/relatorio/atividade/<id>?t=<token>): sem o token certo, null */
export async function previaPorToken(atividadeId: string, token: unknown) {
  if (!tokenRelatorioNoFormato(token)) return null;
  const a = await prisma.atividadeOs.findUnique({ where: { tokenRelatorio: token }, select: SELECT_PREVIA });
  if (!a || a.id !== atividadeId) return null;
  return { previa: await previa(a), logo: a.ordemServico.empresa.logo };
}

/**
 * Abriram o link curto: conta a abertura e grava a primeira. Robô de prévia, pré-carregamento e quem é da própria
 * empresa conferindo o link logado não contam (o mesmo critério do orçamento: lib/orcamentos/ciclo).
 */
export async function registrarAbertura(link: { id: string; empresaId: string }, quem: { cabecalhos: { get(n: string): string | null }; empresaIdSessao?: string | null }, agora = new Date()): Promise<boolean> {
  if (!ehAberturaDaPagina(quem.cabecalhos)) return false;
  if (quem.empresaIdSessao && quem.empresaIdSessao === link.empresaId) return false;
  const primeira = (await prisma.relatorioLink.updateMany({ where: { id: link.id, abertoEm: null }, data: { abertoEm: agora, aberturas: { increment: 1 } } })).count === 1;
  if (!primeira) await prisma.relatorioLink.update({ where: { id: link.id }, data: { aberturas: { increment: 1 } } });
  return primeira;
}

/* ───────── o envio ───────── */

export interface ResultadoEnvio {
  envioId: string; canal: CanalEnvio; contatoId: string | null; destinatario: string | null; destino: string;
  situacao: SituacaoEnvio; erro: string | null;
  /** WhatsApp: abre o WhatsApp de quem clicou com a mensagem pronta; e a mensagem, para copiar */
  whatsappUrl: string | null; mensagem: string | null;
}

interface Alvo { contatoId: string | null; nome: string | null; destino: string }

/** Reserva o link e o registro de um envio (automático: a chave única impede o segundo; null = já existe) */
async function reservar(a: Atividade, canal: CanalEnvio, alvo: Alvo, quem: { usuarioId: string | null; automatico: boolean }) {
  try {
    return await prisma.$transaction(async (tx) => {
      const link = await criarLink(tx, a.empresaId, a.id, quem.usuarioId);
      const envio = await tx.relatorioEnvio.create({
        data: {
          empresaId: a.empresaId, ordemServicoId: a.ordemServico.id, atividadeId: a.id, linkId: link.id, canal,
          contatoId: alvo.contatoId, destinatarioNome: alvo.nome, destino: alvo.destino, automatico: quem.automatico,
          chaveAutomatica: quem.automatico ? `${a.id}:${alvo.contatoId ?? alvo.destino}:${canal}` : null, enviadoPorId: quem.usuarioId,
          situacao: canal === "WHATSAPP" ? "ENVIADO" : "ENVIANDO",
        },
        select: { id: true },
      });
      return { envioId: envio.id, codigo: link.codigo };
    });
  } catch (e) {
    if (quem.automatico && e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null;
    throw e;
  }
}

// Como no Field: o histórico guarda a atividade e, nos envios, para quem foi (os_historico.alteracoes)
const trilha = (a: Atividade, usuarioId: string | null, acao: string, detalhes: string, destinatarios: string[] = []) =>
  prisma.osHistorico.create({
    data: {
      ordemServicoId: a.ordemServico.id, usuarioId: usuarioId ?? a.ordemServico.criadoPorId, acao, detalhes: detalhes.slice(0, 500),
      alteracoes: { atividadeId: a.id, ...(destinatarios.length ? { destinatarios } : {}) },
    },
  });
const quemRecebe = (alvo: Alvo) => (alvo.nome ? `${alvo.nome} (${alvo.destino})` : alvo.destino);

/** Automático: o modelo OS concluída da empresa, quando vale (lib/relatorio-envio/modelo); o resto, o Relatório de serviço */
async function modeloDoEmail(empresaId: string, automatico: boolean): Promise<string> {
  if (!automatico) return TEMPLATE_RELATORIO;
  return modeloDoAutomatico(await prisma.emailTemplate.findMany({ where: { empresaId, tipo: { in: [TEMPLATE_RELATORIO, TEMPLATE_AUTOMATICO] } }, select: { tipo: true, assunto: true, corpo: true, ativo: true } }));
}

async function enviarUmEmail(a: Atividade, alvo: Alvo, quem: { usuarioId: string | null; automatico: boolean }, origem: string, modelo: string | null): Promise<ResultadoEnvio | null> {
  const r = await reservar(a, "EMAIL", alvo, quem);
  if (!r) return null;
  const url = urlCurta(origem, r.codigo);
  const texto = montarMensagem(modelo, dadosDaMensagem(a, alvo.nome, url));
  const cliente = a.ordemServico.cliente;
  let envio: { ok: boolean; erro?: string };
  try {
    envio = await enviarEmail(a.empresaId, {
      tipo: await modeloDoEmail(a.empresaId, quem.automatico), para: alvo.destino, referenciaId: a.ordemServico.id, referenciaTipo: "OrdemServico",
      variaveis: { cliente_nome: limpo(cliente.nomeFantasia) || cliente.nome, contato_nome: limpo(alvo.nome), numero_os: limpo(a.ordemServico.chamadoNumero) || a.ordemServico.numero, link_documento: url, mensagem_relatorio: mensagemParaHtml(texto, url) },
    });
  } catch (e) {
    console.error("[envio do relatório] falha ao enviar o e-mail", e);
    envio = { ok: false, erro: "erro inesperado" };
  }
  const situacao: SituacaoEnvio = envio.ok ? "ENVIADO" : "FALHOU";
  const erro = envio.ok ? null : (envio.erro ?? "sem detalhe").slice(0, 300);
  await prisma.relatorioEnvio.update({ where: { id: r.envioId }, data: { situacao, erro } });
  await trilha(a, quem.usuarioId, envio.ok ? ACAO_ENVIADO : ACAO_NAO_ENVIADO,
    `"${a.titulo}" por e-mail${quem.automatico ? " (automático)" : ""}: ${quemRecebe(alvo)}${erro ? `. Motivo: ${erro}` : ""}`, envio.ok ? [quemRecebe(alvo)] : []);
  return { envioId: r.envioId, canal: "EMAIL", contatoId: alvo.contatoId, destinatario: alvo.nome, destino: alvo.destino, situacao, erro, whatsappUrl: null, mensagem: null };
}

async function prepararWhatsapp(a: Atividade, alvo: Alvo, usuarioId: string, origem: string, modelo: string | null): Promise<ResultadoEnvio> {
  const r = (await reservar(a, "WHATSAPP", alvo, { usuarioId, automatico: false }))!;
  const mensagem = montarMensagem(modelo, dadosDaMensagem(a, alvo.nome, urlCurta(origem, r.codigo)));
  await trilha(a, usuarioId, ACAO_WHATSAPP, `"${a.titulo}": ${quemRecebe(alvo)}`, [quemRecebe(alvo)]);
  return { envioId: r.envioId, canal: "WHATSAPP", contatoId: alvo.contatoId, destinatario: alvo.nome, destino: alvo.destino, situacao: "ENVIADO", erro: null, whatsappUrl: whatsappLink(alvo.destino, mensagem), mensagem };
}

export type PedidoEnvio = { canal: CanalEnvio; contatoIds: string[] } | { reenviar: string };

/**
 * "Revisar e enviar" e "Reenviar": manda o relatório da atividade aos contatos escolhidos (só os marcados para
 * receber relatório, pelo canal deles) ou repete um envio (mesmo canal, mesmo destino, link novo). E-mail sai pelo
 * envio da empresa; WhatsApp volta com o link que abre o WhatsApp de quem clicou, com a mensagem pronta.
 */
export async function enviarRelatorio(
  ator: { empresaId: string; usuarioId: string }, osId: string, atividadeId: string, pedido: PedidoEnvio, origem: string,
): Promise<ResultadoEnvio[]> {
  const a = await carregarAtividade(ator.empresaId, atividadeId, osId);
  if (!a) throw new ErroEnvio(NAO_ENCONTRADO, 404);
  if (a.status !== "CONCLUIDA") throw new ErroEnvio(MSG_NAO_CONCLUIDA, 409);
  if (await aguardaRt(osId, ator.empresaId)) throw new ErroEnvio(MSG_AGUARDA_RT, 409);
  const { mensagem: modelo } = await configDoEnvio(ator.empresaId);

  let canal: CanalEnvio, alvos: Alvo[];
  if ("reenviar" in pedido) {
    const anterior = await prisma.relatorioEnvio.findFirst({ where: { id: pedido.reenviar, empresaId: ator.empresaId, atividadeId }, select: { canal: true, contatoId: true, destinatarioNome: true, destino: true } });
    if (!anterior) throw new ErroEnvio(NAO_ENCONTRADO, 404);
    canal = anterior.canal === "WHATSAPP" ? "WHATSAPP" : "EMAIL";
    alvos = [{ contatoId: anterior.contatoId, nome: anterior.destinatarioNome, destino: anterior.destino }];
  } else {
    canal = pedido.canal;
    const destinatarios = await destinatariosDoRelatorio(a.ordemServico.cliente, a.ordemServico.unidadeId);
    const escolhidos = [...new Set(pedido.contatoIds)].map((id) => destinatarios.find((d) => d.contatoId === id));
    if (!escolhidos.length || escolhidos.some((d) => !d || !d.canais.includes(canal))) {
      throw new ErroEnvio(canal === "EMAIL" ? "Escolha contatos marcados para receber o relatório por e-mail." : "Escolha um contato marcado para receber o relatório por WhatsApp.", 422);
    }
    alvos = escolhidos.map((d) => ({ contatoId: idDoContato(d!), nome: d!.nome, destino: (canal === "EMAIL" ? d!.email : d!.whatsapp)! }));
  }

  if (canal === "WHATSAPP") {
    if (alvos.length !== 1) throw new ErroEnvio("O WhatsApp abre um contato por vez.", 422);
    return [await prepararWhatsapp(a, alvos[0], ator.usuarioId, origem, modelo)];
  }
  if (!(await emailConfigAtiva(ator.empresaId))) throw new ErroEnvio("O e-mail da empresa não está configurado (Configurações › E-mails automáticos).", 409);
  const resultados: ResultadoEnvio[] = [];
  for (const alvo of alvos) {
    const r = await enviarUmEmail(a, alvo, { usuarioId: ator.usuarioId, automatico: false }, origem, modelo);
    if (r) resultados.push(r);
  }
  return resultados;
}

/* ───────── automático ───────── */

export type ResultadoAutomatico = { enviados: number; motivo: string | null };

/**
 * A função ÚNICA de "relatório concluído → enviar se a empresa escolheu o automático". Pode ser chamada de qualquer
 * caminho de conclusão (escritório, app, status automático da OS), quantas vezes for: cada contato recebe o
 * automático de uma atividade uma vez só. Só e-mail (o WhatsApp oficial ainda não existe). Não lança erro: quem
 * chama não precisa tratar, e o motivo de não ter saído fica na trilha da OS.
 */
export async function relatorioConcluido(empresaId: string, atividadeId: string, usuarioId: string | null = null): Promise<ResultadoAutomatico> {
  try {
    const { modo, mensagem: modelo } = await configDoEnvio(empresaId);
    if (modo !== "AUTOMATICO") return { enviados: 0, motivo: "a empresa confere antes de enviar" };
    const a = await carregarAtividade(empresaId, atividadeId);
    // "Automático ao concluir a OS": a atividade concluída numa OS ainda aberta espera a OS (quem conclui a OS chama de novo)
    if (!a || a.status !== "CONCLUIDA") return { enviados: 0, motivo: "atividade não concluída" };
    if (a.ordemServico.status !== "CONCLUIDA") return { enviados: 0, motivo: "OS ainda não concluída" };
    // A assinatura chama de novo (api/ordens/[id]/relatorio-rt)
    if (await aguardaRt(a.ordemServico.id, empresaId)) return { enviados: 0, motivo: "aguarda o responsável técnico" };
    const porEmail = (await destinatariosDoRelatorio(a.ordemServico.cliente, a.ordemServico.unidadeId)).filter((d) => d.canais.includes("EMAIL"));
    const site = baseUrl();
    const motivo = !porEmail.length ? "nenhum contato marcado para receber relatório por e-mail (aba Comunicação do cliente)"
      : !(await emailConfigAtiva(empresaId)) ? "e-mail da empresa não configurado"
      : !site ? "endereço do sistema não configurado" : null;
    if (motivo) {
      // Uma vez só por atividade: a conclusão repetida não enche a trilha
      const ja = await prisma.osHistorico.count({ where: { ordemServicoId: a.ordemServico.id, acao: ACAO_NAO_ENVIADO, detalhes: { startsWith: `"${a.titulo}" automático` } } });
      if (!ja) await trilha(a, usuarioId, ACAO_NAO_ENVIADO, `"${a.titulo}" automático: ${motivo}`);
      return { enviados: 0, motivo };
    }
    let enviados = 0;
    // Dois contatos com o mesmo e-mail (o financeiro que também é o síndico): um relatório só
    const enderecos = new Set<string>();
    for (const d of porEmail) {
      const endereco = d.email!.trim().toLowerCase();
      if (enderecos.has(endereco)) continue;
      enderecos.add(endereco);
      const r = await enviarUmEmail(a, { contatoId: idDoContato(d), nome: d.nome, destino: d.email! }, { usuarioId, automatico: true }, site, modelo);
      if (r?.situacao === "ENVIADO") enviados++;
    }
    return { enviados, motivo: null };
  } catch (e) {
    console.error("[envio do relatório] automático falhou", e);
    return { enviados: 0, motivo: "erro inesperado" };
  }
}

/**
 * A OS concluiu: o relatório automático (lib/os/ao-concluir-server). O relatório é um por OS, com todas as atividades:
 * cada contato recebe um e-mail, não um por atividade. A OS reaberta manda de novo só se concluiu atividade depois do
 * último envio; sem isso, vale a atividade já enviada (só o contato marcado depois recebe).
 */
export async function relatoriosDaOsConcluida(osId: string, empresaId: string, usuarioId: string | null): Promise<number> {
  const { modo } = await configDoEnvio(empresaId);
  if (modo !== "AUTOMATICO") return 0;
  const atividades = await prisma.atividadeOs.findMany({ where: { ordemServicoId: osId, empresaId, status: "CONCLUIDA" }, select: { id: true, concluidaEm: true }, orderBy: [{ concluidaEm: { sort: "asc", nulls: "first" } }, { criadoEm: "asc" }, { id: "asc" }] });
  const ultimo = await prisma.relatorioEnvio.findFirst({ where: { empresaId, ordemServicoId: osId, automatico: true }, orderBy: { criadoEm: "desc" }, select: { atividadeId: true, criadoEm: true } });
  const nova = atividades.filter((a) => !ultimo || (a.concluidaEm && a.concluidaEm > ultimo.criadoEm && a.id !== ultimo.atividadeId)).at(-1);
  const alvo = nova ?? atividades.find((a) => a.id === ultimo?.atividadeId);
  return alvo ? (await relatorioConcluido(empresaId, alvo.id, usuarioId)).enviados : 0;
}

/* ───────── o que a OS mostra ───────── */

export interface EnvioTela {
  id: string; canal: CanalEnvio; destinatario: string | null; destino: string; situacao: SituacaoEnvio; erro: string | null;
  automatico: boolean; enviadoPor: string | null; em: string; abertoEm: string | null; aberturas: number;
  /** O link deste envio ainda abre (cancelar/renovar tira do ar) */
  linkAtivo: boolean;
}

/** O registro dos envios de cada atividade da OS e o link de copiar ativo de cada uma */
export async function enviosDaOs(empresaId: string, osId: string, origem: string) {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true } });
  if (!os) throw new ErroEnvio(NAO_ENCONTRADO, 404);
  const [envios, deCopiar, cfg] = await Promise.all([
    prisma.relatorioEnvio.findMany({
      where: { empresaId, ordemServicoId: osId }, orderBy: { criadoEm: "desc" },
      select: {
        id: true, atividadeId: true, canal: true, destinatarioNome: true, destino: true, situacao: true, erro: true, automatico: true, criadoEm: true,
        enviadoPor: { select: { nome: true } }, link: { select: { abertoEm: true, aberturas: true, canceladoEm: true } },
      },
    }),
    prisma.relatorioLink.findMany({
      where: { empresaId, canceladoEm: null, envio: null, atividade: { ordemServicoId: osId } }, orderBy: { criadoEm: "desc" }, select: { atividadeId: true, codigo: true },
    }),
    configDoEnvio(empresaId),
  ]);
  const atividades: Record<string, { envios: EnvioTela[]; linkCurto: string | null }> = {};
  const da = (id: string) => (atividades[id] ??= { envios: [], linkCurto: null });
  for (const e of envios) {
    da(e.atividadeId).envios.push({
      id: e.id, canal: e.canal === "WHATSAPP" ? "WHATSAPP" : "EMAIL", destinatario: e.destinatarioNome, destino: e.destino,
      situacao: e.situacao as SituacaoEnvio, erro: e.erro, automatico: e.automatico, enviadoPor: e.enviadoPor?.nome ?? null,
      em: e.criadoEm.toISOString(), abertoEm: e.link.abertoEm?.toISOString() ?? null, aberturas: e.link.aberturas, linkAtivo: !e.link.canceladoEm,
    });
  }
  for (const l of deCopiar) if (!da(l.atividadeId).linkCurto) da(l.atividadeId).linkCurto = urlCurta(origem, l.codigo);
  return { modo: cfg.modo, atividades };
}

/** "Revisar e enviar": o que a tela mostra antes de enviar (prévia, destinatários e a mensagem) */
export async function conferencia(empresaId: string, osId: string, atividadeId: string, origem: string) {
  const a = await carregarAtividade(empresaId, atividadeId, osId);
  if (!a) throw new ErroEnvio(NAO_ENCONTRADO, 404);
  const cliente = a.ordemServico.cliente;
  const [destinatarios, cfg, emailAtivo] = await Promise.all([destinatariosDoRelatorio(cliente, a.ordemServico.unidadeId), configDoEnvio(empresaId), emailConfigAtiva(empresaId)]);
  const primeiro = destinatarios.find((d) => d.canais.length) ?? null;
  return {
    concluida: a.status === "CONCLUIDA",
    titulo: a.titulo,
    clienteId: cliente.id, clienteNome: limpo(cliente.nomeFantasia) || cliente.nome, recebeEmail: cliente.emailReceberRelatorios,
    emailAtivo,
    linkRelatorio: linkRelatorioAtividade({ id: a.id, tokenRelatorio: a.tokenRelatorio }),
    destinatarios,
    // A prévia com o nome do primeiro contato; cada envio leva o nome do contato e um link próprio
    mensagem: montarMensagem(cfg.mensagem, dadosDaMensagem(a, primeiro?.nome ?? null, `${origem}/r/…`)),
  };
}

/* ───────── pendência ───────── */

export const SEM_RELATORIOS_SEM_CONTATO = { relatoriosSemContato: 0, relatorioSemContatoClienteId: null as string | null, relatorioSemContatoCliente: null as string | null };

/**
 * Clientes com OS concluída (nos últimos dias da regra) esperando o envio do relatório e nenhum contato marcado
 * para receber relatório: o escritório marca o contato na aba Comunicação. Respeita o "Ver só os próprios".
 */
export async function contarRelatoriosSemContato(empresaId: string, agora: Date = new Date(), eo: Prisma.OrdemServicoWhereInput = {}) {
  const where = whereOsSemContatoRelatorio(empresaId, agora, eo);
  const clientes = await prisma.ordemServico.findMany({
    where, distinct: ["clienteId"], orderBy: [{ clienteId: "asc" }, { dataConclusao: "desc" }],
    select: { clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } } },
  });
  const um = clientes.length === 1 ? clientes[0] : null;
  return {
    relatoriosSemContato: clientes.length,
    relatorioSemContatoClienteId: clientes[0]?.clienteId ?? null,
    relatorioSemContatoCliente: um ? limpo(um.cliente.nomeFantasia) || um.cliente.nome : null,
  };
}
