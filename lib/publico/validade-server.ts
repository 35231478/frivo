import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getPortalSession } from "@/lib/auth-portal";
import { ACAO_COMPARTILHADA } from "@/lib/os/ficha/compartilhar";
import { NextResponse } from "next/server";
import { linkVencido, MSG_LINK_VENCIDO } from "@/lib/publico/validade";

/**
 * SEG-12, parte 2: o ÚLTIMO ENVIO de cada documento e a exceção de quem está logado (lib/publico/validade).
 *
 * O último envio vem do que já se registra a cada envio:
 *  - orçamento: os eventos de envio (e-mail, WhatsApp, e-mail do usuário, link copiado);
 *  - medição: `linkEnviadoEm`, regravado a cada envio (lib/faturamento/aprovar-medicao-server › marcarEnviada);
 *  - relatório da OS: a conclusão da OS, o "OS compartilhada", os envios do relatório e os links e a conclusão das
 *    atividades (relatório único: o link da atividade abre o da OS);
 *  - relatório da atividade: os links do relatório (um por envio) e a conclusão da atividade;
 *  - pedido de compra: os eventos de envio ao fornecedor;
 *  - aceite: o `enviadoEm`, regravado a cada pedido de confirmação;
 *  - obra: a medição e o aditivo, os eventos de envio (e a aprovação, porque o aprovado não se envia de novo); o termo, o
 *    `enviadoEm` e a assinatura; o relatório da obra, o histórico de envio;
 *  - cotação do fornecedor: o `enviadaEm`, regravado a cada envio.
 * Em todos, a criação conta como o primeiro envio (o documento que nunca foi enviado vence 180 dias depois de criado).
 */

type Doc = { empresaId: string; clienteId?: string | null };

/** Quem abre o link é o escritório (logado na empresa do documento)? Só ele vê os botões de enviar e o contato do cliente */
export async function escritorioLogado(empresaId: string): Promise<boolean> {
  const sessao = await auth().catch(() => null);
  return !!sessao?.user?.empresaId && sessao.user.empresaId === empresaId;
}

/** A pessoa logada no sistema (da empresa do documento) ou no portal (do cliente do documento) abre sem validade */
export async function abreSemValidade(doc: Doc): Promise<boolean> {
  if (await escritorioLogado(doc.empresaId)) return true;
  if (!doc.clienteId) return false;
  const portal = await getPortalSession().catch(() => null);
  return !!portal?.user && portal.user.empresaId === doc.empresaId && portal.user.clienteId === doc.clienteId;
}

const ENVIOS_ORCAMENTO = ["ENVIADO", "ENVIADO_EMAIL", "ENVIADO_WHATSAPP", "LINK_COPIADO"];
const ENVIOS_PEDIDO = ["ENVIADO_EMAIL", "ENVIADO_WHATSAPP"];
const maisRecente = { orderBy: { criadoEm: "desc" as const }, select: { criadoEm: true } };

export async function enviosDoOrcamento(o: { id: string; empresaId: string; enviadoEm: Date | null; criadoEm: Date }) {
  const ev = await prisma.orcamentoEvento.findFirst({ where: { orcamentoId: o.id, empresaId: o.empresaId, tipo: { in: ENVIOS_ORCAMENTO } }, ...maisRecente });
  return [o.criadoEm, o.enviadoEm, ev?.criadoEm];
}

export const enviosDaMedicao = (m: { criadoEm: Date; dataEnvio: Date | null; linkEnviadoEm: Date | null }) => [m.criadoEm, m.dataEnvio, m.linkEnviadoEm];

export async function enviosDoRelatorioOs(r: { criadoEm: Date; ordemServicoId: string; empresaId: string }) {
  const [os, compartilhada, envio, linkAtividade, atividade] = await Promise.all([
    prisma.ordemServico.findFirst({ where: { id: r.ordemServicoId, empresaId: r.empresaId }, select: { dataConclusao: true } }),
    prisma.osHistorico.findFirst({ where: { ordemServicoId: r.ordemServicoId, acao: ACAO_COMPARTILHADA }, ...maisRecente }),
    prisma.relatorioEnvio.findFirst({ where: { ordemServicoId: r.ordemServicoId, empresaId: r.empresaId }, ...maisRecente }),
    // Relatório único (c): o link de uma atividade abre o relatório da OS, então o envio dele e a conclusão dela contam
    prisma.relatorioLink.findFirst({ where: { empresaId: r.empresaId, canceladoEm: null, atividade: { ordemServicoId: r.ordemServicoId } }, ...maisRecente }),
    prisma.atividadeOs.findFirst({ where: { ordemServicoId: r.ordemServicoId, empresaId: r.empresaId, concluidaEm: { not: null } }, orderBy: { concluidaEm: "desc" }, select: { concluidaEm: true } }),
  ]);
  return [r.criadoEm, os?.dataConclusao, compartilhada?.criadoEm, envio?.criadoEm, linkAtividade?.criadoEm, atividade?.concluidaEm];
}

export async function enviosDaAtividade(a: { id: string; empresaId: string; criadoEm: Date; concluidaEm: Date | null }) {
  const link = await prisma.relatorioLink.findFirst({ where: { atividadeId: a.id, empresaId: a.empresaId, canceladoEm: null }, ...maisRecente });
  return [a.criadoEm, a.concluidaEm, link?.criadoEm];
}

export async function enviosDoPedidoCompra(p: { id: string; empresaId: string; criadoEm: Date }) {
  const ev = await prisma.pedidoCompraEvento.findFirst({ where: { pedidoId: p.id, empresaId: p.empresaId, tipo: { in: ENVIOS_PEDIDO } }, ...maisRecente });
  return [p.criadoEm, ev?.criadoEm];
}

export const enviosDoAceite = (a: { criadoEm: Date; enviadoEm: Date | null }, os?: { dataConclusao?: Date | null } | null) =>
  [a.criadoEm, a.enviadoEm, os?.dataConclusao];

/** O link venceu para QUEM ABRE agora: logado (empresa ou portal do cliente) nunca vence */
export async function linkVencidoParaQuemAbre(doc: Doc, datas: Promise<readonly (Date | null | undefined)[]> | readonly (Date | null | undefined)[]) {
  if (!linkVencido(await datas)) return false;
  return !(await abreSemValidade(doc));
}

/** As rotas do link público respondem 410 com a mesma mensagem da página */
export const respostaLinkVencido = () => NextResponse.json({ erro: MSG_LINK_VENCIDO }, { status: 410 });

type OrcamentoDoLink = { id: string; empresaId: string; clienteId: string | null; enviadoEm: Date | null; criadoEm: Date };
export const orcamentoVencidoNoLink = (o: OrcamentoDoLink) => linkVencidoParaQuemAbre(o, enviosDoOrcamento(o));
type MedicaoDoLink = { empresaId: string; clienteId: string | null; criadoEm: Date; dataEnvio: Date | null; linkEnviadoEm: Date | null };
export const medicaoVencidaNoLink = (m: MedicaoDoLink) => linkVencidoParaQuemAbre(m, enviosDaMedicao(m));

/** Relatório da OS pelo token (/relatorio/<token> e /relatorio/os/<token>); token inexistente = não venceu (a página dá 404) */
export async function relatorioVencidoNoLink(token: string) {
  const r = await prisma.relatorioOs.findUnique({ where: { tokenPublico: token }, select: { criadoEm: true, ordemServicoId: true, empresaId: true } });
  if (!r || !linkVencido(await enviosDoRelatorioOs(r))) return false;
  // Só o vencido pergunta quem abre (e o cliente da OS)
  const os = await prisma.ordemServico.findFirst({ where: { id: r.ordemServicoId, empresaId: r.empresaId }, select: { clienteId: true } });
  return !(await abreSemValidade({ empresaId: r.empresaId, clienteId: os?.clienteId }));
}

/**
 * Relatório da atividade (/relatorio/atividade/<id>?t=<token>, e o /r/<código> que leva até ele), já carregado pelo
 * token (lib/relatorio-server › carregarAtividade): o banco continua consultado uma vez só pelo token.
 */
type AtividadeDoLink = { id: string; empresaId: string; criadoEm: Date; concluidaEm: Date | null; ordemServico: { clienteId: string } };
export const atividadeVencidaNoLink = (a: AtividadeDoLink) =>
  linkVencidoParaQuemAbre({ empresaId: a.empresaId, clienteId: a.ordemServico.clienteId }, enviosDaAtividade(a));

/** Aceite da OS pelo token (/relatorio/aceite/<token>) */
export async function aceiteVencidoNoLink(token: string) {
  const a = await prisma.osAceite.findUnique({
    where: { token },
    select: { empresaId: true, criadoEm: true, enviadoEm: true, ordemServico: { select: { clienteId: true, dataConclusao: true } } },
  });
  return !!a && linkVencidoParaQuemAbre({ empresaId: a.empresaId, clienteId: a.ordemServico.clienteId }, enviosDoAceite(a, a.ordemServico));
}

/** O select mínimo para conferir a validade do orçamento */
export const SELECT_VALIDADE_ORCAMENTO = { id: true, empresaId: true, clienteId: true, enviadoEm: true, criadoEm: true } as const;

/* ───────── Obras e cotação: a mesma regra dos outros documentos ───────── */

/** As ações de envio gravadas nos eventos da medição e do aditivo (ACAO_ENVIO_MEDICAO e ACAO_ENVIO_ADITIVO) */
export const ENVIOS_OBRA = ["Enviou por WhatsApp", "Enviou por e-mail", "Copiou o link"];

/** O último envio do relatório da obra pelo histórico (o novo link conta: nasce para ser enviado) */
const ultimoEnvioDoRelatorioDaObra = (projetoId: string, empresaId: string) => prisma.projetoHistorico.findFirst({
  where: { projetoId, empresaId, acao: "RELATORIO", OR: [{ detalhes: { startsWith: "Enviou" } }, { detalhes: { startsWith: "Gerou novo link" } }] }, ...maisRecente,
});

/** Medição da obra (/obra/medicao/<token>); token inexistente = não venceu (quem chama dá a 404) */
export async function medicaoObraVencidaNoLink(token: string) {
  const m = await prisma.projetoMedicao.findUnique({
    where: { tokenPublico: token },
    select: { id: true, empresaId: true, projetoId: true, criadoEm: true, enviadaEm: true, aprovadaEm: true, projeto: { select: { clienteId: true, relatorioFinanceiro: true } } },
  });
  if (!m || !linkVencido([m.criadoEm, m.enviadaEm, m.aprovadaEm])) return false;
  const [envio, relatorio] = await Promise.all([
    prisma.projetoMedicaoEvento.findFirst({ where: { medicaoId: m.id, acao: { in: ENVIOS_OBRA } }, ...maisRecente }),
    // O relatório da obra que mostra as medições traz o link de cada uma: enviado há pouco, elas abrem
    m.projeto.relatorioFinanceiro ? ultimoEnvioDoRelatorioDaObra(m.projetoId, m.empresaId) : null,
  ]);
  return linkVencidoParaQuemAbre({ empresaId: m.empresaId, clienteId: m.projeto.clienteId }, [m.criadoEm, m.enviadaEm, m.aprovadaEm, envio?.criadoEm, relatorio?.criadoEm]);
}

/** Aditivo da obra (/obra/aditivo/<token>) */
export async function aditivoVencidoNoLink(token: string) {
  const a = await prisma.projetoAditivo.findUnique({
    where: { tokenPublico: token }, select: { id: true, empresaId: true, criadoEm: true, enviadoEm: true, aprovadoEm: true, projeto: { select: { clienteId: true } } },
  });
  if (!a || !linkVencido([a.criadoEm, a.enviadoEm, a.aprovadoEm])) return false;
  const envio = await prisma.projetoAditivoEvento.findFirst({ where: { aditivoId: a.id, acao: { in: ENVIOS_OBRA } }, ...maisRecente });
  return linkVencidoParaQuemAbre({ empresaId: a.empresaId, clienteId: a.projeto.clienteId }, [a.criadoEm, a.enviadoEm, a.aprovadoEm, envio?.criadoEm]);
}

/** Termo de entrega da obra (/obra/termo/<token>) */
export async function termoVencidoNoLink(token: string) {
  const t = await prisma.projetoTermoEntrega.findUnique({
    where: { token }, select: { empresaId: true, criadoEm: true, enviadoEm: true, assinadoEm: true, projeto: { select: { clienteId: true } } },
  });
  return !!t && linkVencidoParaQuemAbre({ empresaId: t.empresaId, clienteId: t.projeto.clienteId }, [t.criadoEm, t.enviadoEm, t.assinadoEm]);
}

/** Relatório da obra (/obra/relatorio/<token>) */
export async function relatorioObraVencidoNoLink(token: string) {
  const p = await prisma.projeto.findFirst({ where: { relatorioToken: token }, select: { id: true, empresaId: true, clienteId: true, criadoEm: true } });
  if (!p || !linkVencido([p.criadoEm])) return false;
  const envio = await ultimoEnvioDoRelatorioDaObra(p.id, p.empresaId);
  return linkVencidoParaQuemAbre(p, [p.criadoEm, envio?.criadoEm]);
}

/** Cotação do fornecedor (/cotacao/<token>): não é de cliente, então só o escritório abre a vencida */
export async function cotacaoVencidaNoLink(token: string) {
  const c = await prisma.cotacaoCompra.findUnique({ where: { tokenPublico: token }, select: { empresaId: true, criadoEm: true, enviadaEm: true } });
  return !!c && linkVencidoParaQuemAbre({ empresaId: c.empresaId }, [c.criadoEm, c.enviadaEm]);
}
