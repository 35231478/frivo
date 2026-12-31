/**
 * COMPARTILHAR A OS (parte 6): o "Link da OS" por e-mail ou WhatsApp, com o registro no histórico (para quem foi).
 * A regra de qual link é está em lib/os/ficha/compartilhar; o "Link de Assinatura" é o aceite (lib/os/aceite-server).
 */
import { SELECT_ACESSO_DO_AVISO, acessoEncerrado } from "@/lib/portal/avisos-local";
import { prisma } from "@/lib/prisma";
import { MSG_AGUARDA_RT } from "@/lib/relatorio-os/revisao-rt";
import { aguardaRt } from "@/lib/relatorio-os/revisao-rt-server";
import { whatsappLink } from "@/lib/utils";
import { emailConfigAtiva, enviarEmail } from "@/lib/email";
import { destinatariosDaOs, whatsappParaAviso } from "@/lib/execucao/aviso-cliente";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { clienteDaOsEntraNoPortal } from "@/lib/portal/entrada-server";
import { linkDoPortal } from "@/lib/portal/senha-provisoria";
import { ACAO_COMPARTILHADA, linkDaOs, mensagemLinkDaOs, textoVisitaAoCliente, type CanalCompartilhar, type LinkDaOs, type ParaQuemVai } from "@/lib/os/ficha/compartilhar";

export const TEMPLATE_LINK_OS = "OS_LINK";

const SELECT_OS = {
  id: true, numero: true, chamadoNumero: true, clienteId: true, unidadeId: true,
  cliente: { select: { id: true, nome: true, nomeFantasia: true, celular: true, emailReceberOs: true, emailsCopia: true } },
  contatoOrigem: { select: { nome: true, email: true, whatsapp: true, ativo: true, ...SELECT_ACESSO_DO_AVISO } },
  empresa: { select: { nome: true, nomeFantasia: true } },
} as const;

/** Lote 7 (auditoria Field): a próxima visita agendada da OS (não arquivada, de agora em diante), para a mensagem */
async function proximaVisita(empresaId: string, osId: string): Promise<string | null> {
  const a = await prisma.atividadeOs.findFirst({
    where: { empresaId, ordemServicoId: osId, status: "AGENDADA", arquivadaEm: null, dataAgendada: { gte: new Date() } },
    orderBy: { dataAgendada: "asc" }, select: { dataAgendada: true, semHorario: true },
  });
  return a?.dataAgendada ? textoVisitaAoCliente(a.dataAgendada, a.semHorario) : null;
}

const limpo = (s: string | null | undefined) => (s ?? "").trim();

/** O link da OS para o cliente (caminho; o portal vai pelo login dele) */
export async function linkDaOsNoServidor(empresaId: string, osId: string): Promise<LinkDaOs> {
  const [geral, portal] = await Promise.all([
    prisma.relatorioOs.findFirst({ where: { ordemServicoId: osId, empresaId, escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, select: { tokenPublico: true } }),
    clienteDaOsEntraNoPortal(empresaId, osId).catch(() => false),
  ]);
  const emRevisao = !!geral && (await aguardaRt(osId, empresaId));
  const link = linkDaOs({ tokenRelatorio: emRevisao ? null : geral?.tokenPublico ?? null, portal, osId });
  return emRevisao && link.tipo === "nenhum" ? { ...link, motivo: MSG_AGUARDA_RT } : link;
}

/** O endereço completo: o relatório abre direto; o chamado do Portal passa pelo login do cliente */
export const urlDoLink = (origem: string, l: Exclude<LinkDaOs, { tipo: "nenhum" }>) =>
  l.tipo === "portal" ? linkDoPortal(origem, l.caminho) : `${origem}${l.caminho}`;

/**
 * Para quem o "E-mail" da janela Compartilhar vai, antes do toque (24/12): ele sai na hora, e o endereço só aparecia
 * depois de enviado. A mesma resolução do envio; o técnico (restrito) não vê o e-mail do cliente.
 */
export async function paraQuemVai(ator: { empresaId: string; restrito: boolean }, osId: string): Promise<ParaQuemVai | null> {
  if (ator.restrito) return null;
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId: ator.empresaId }, select: SELECT_OS });
  if (!os) return null;
  const dest = await destinatariosDaOs(os);
  return { cliente: limpo(os.cliente.nomeFantasia) || os.cliente.nome, ...("motivo" in dest ? { emails: [], motivo: dest.motivo } : { emails: [dest.para, ...dest.cc], motivo: null }) };
}

export interface ResultadoCompartilhar {
  url: string; mensagem: string; whatsappUrl: string | null;
  emailEnviado: boolean; emailPara: string | null; erroEmail: string | null;
}

export class ErroCompartilhar extends Error { constructor(msg: string, readonly status: number) { super(msg); } }

export async function compartilharOs(
  ator: { empresaId: string; usuarioId: string; restrito: boolean }, osId: string, origem: string, canal: CanalCompartilhar,
): Promise<ResultadoCompartilhar> {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId: ator.empresaId }, select: SELECT_OS });
  if (!os) throw new ErroCompartilhar("OS não encontrada. Atualize a página.", 404);
  const link = await linkDaOsNoServidor(ator.empresaId, os.id);
  if (link.tipo === "nenhum") throw new ErroCompartilhar(link.motivo, 409);

  const url = urlDoLink(origem, link);
  const empresa = limpo(os.empresa.nomeFantasia) || os.empresa.nome;
  const numeroOs = os.chamadoNumero ?? os.numero;
  const visita = await proximaVisita(ator.empresaId, os.id);
  const mensagem = mensagemLinkDaOs({ contato: os.contatoOrigem?.ativo && !acessoEncerrado(os.contatoOrigem) ? os.contatoOrigem.nome : null, numeroOs, empresa, url, tipo: link.tipo, visita });
  const r: ResultadoCompartilhar = { url, mensagem, whatsappUrl: null, emailEnviado: false, emailPara: null, erroEmail: null };

  if (canal === "whatsapp") {
    const numero = await whatsappParaAviso(os);
    const liberado = !ator.restrito || (await carregarConfigApp(ator.empresaId)).exibirContatosCliente;
    r.whatsappUrl = numero && liberado ? whatsappLink(numero, mensagem) : null;
    if (r.whatsappUrl) await registrar(os.id, ator.usuarioId, "WhatsApp", [`WhatsApp ${numero}`]);
    return r;
  }

  const dest = await destinatariosDaOs(os);
  if ("motivo" in dest) r.erroEmail = dest.motivo;
  else if (!(await emailConfigAtiva(ator.empresaId))) r.erroEmail = "e-mail da empresa não configurado";
  else {
    let envio: { ok: boolean; erro?: string };
    try {
      envio = await enviarEmail(ator.empresaId, {
        tipo: TEMPLATE_LINK_OS, para: dest.para, cc: dest.cc, referenciaId: os.id, referenciaTipo: "OrdemServico",
        variaveis: { cliente_nome: limpo(os.cliente.nomeFantasia) || os.cliente.nome, numero_os: numeroOs, link_documento: url },
      });
    } catch (e) {
      console.error("[compartilhar a OS] falha ao enviar o e-mail", e);
      envio = { ok: false, erro: "erro inesperado" };
    }
    // App de campo, item 2: o técnico (restrito) não vê o e-mail do cliente; o histórico guarda para o escritório
    if (envio.ok) { r.emailEnviado = true; r.emailPara = ator.restrito ? null : dest.para; await registrar(os.id, ator.usuarioId, "e-mail", [dest.para, ...dest.cc]); }
    else r.erroEmail = `falha no envio: ${envio.erro ?? "sem detalhe"}`;
  }
  return r;
}

const registrar = (osId: string, usuarioId: string, canal: string, destinatarios: string[]) =>
  prisma.osHistorico.create({
    data: { ordemServicoId: osId, usuarioId, acao: ACAO_COMPARTILHADA, detalhes: `Link da OS por ${canal}`, alteracoes: { destinatarios } },
  });
