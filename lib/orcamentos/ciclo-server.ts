/**
 * Ciclo do orçamento — servidor: linha do tempo (eventos), visualização pelo link público e o
 * aviso ao responsável quando o cliente responde. A empresa vem sempre do orçamento/sessão.
 */
import { valeOValorMensal, valorDaNegociacao, type OrcamentoComValor } from "@/lib/orcamentos/valor-da-negociacao";
import { textoDosDias } from "@/lib/orcamentos/dias-do-cliente";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { montarEmailHtml } from "@/lib/email-templates";
import { SELECT_EMPRESA_EMAIL, empresaDoEmail } from "@/lib/email-empresa";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { permissoesDoUsuario, pode } from "@/lib/permissoes";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { numeroFormalOrcamento } from "@/lib/orcamentos/proposta";
import { DIAS_ORCAMENTO_VENCENDO_PADRAO, ehRobo } from "@/lib/orcamentos/ciclo";
import { enviarEmailAoUsuario } from "@/lib/notificacoes-email/servidor";

type Cliente = Prisma.TransactionClient | typeof prisma;

export interface NovoEvento {
  empresaId: string;
  orcamentoId: string;
  tipo: string;
  detalhe?: string | null;
  usuarioId?: string | null;
  ip?: string | null;
}

export function registrarEvento(e: NovoEvento, db: Cliente = prisma) {
  return db.orcamentoEvento.create({
    data: {
      empresaId: e.empresaId, orcamentoId: e.orcamentoId, tipo: e.tipo,
      detalhe: e.detalhe?.slice(0, 500) ?? null, usuarioId: e.usuarioId ?? null, ip: e.ip ?? null,
    },
  });
}

/**
 * O valor mudou numa edição: a linha do tempo diz quem, quando, de quanto para quanto, com o número que o cliente lê.
 * Igual = nada. Na proposta com valor da cobrança, a linha é a do campo (registrarCampos): a soma dos itens não é o valor
 * dela. Devolve se gravou.
 */
export async function registrarMudancaDeTotal(o: { empresaId: string; orcamentoId: string; usuarioId?: string | null; antes: OrcamentoComValor; depois: OrcamentoComValor }, db: Cliente = prisma): Promise<boolean> {
  const a = Math.round(valorDaNegociacao(o.antes) * 100), d = Math.round(valorDaNegociacao(o.depois) * 100);
  if (a === d || valeOValorMensal(o.depois)) return false;
  await registrarEvento({ empresaId: o.empresaId, orcamentoId: o.orcamentoId, tipo: "VALOR", usuarioId: o.usuarioId, detalhe: `Total: ${formatarMoeda(a / 100)} → ${formatarMoeda(d / 100)}` }, db);
  return true;
}

/** Editado sem mudar o total: quem e quando, uma linha por pessoa e por hora (salvar várias vezes não enche a linha do tempo) */
export async function registrarEdicao(o: { empresaId: string; orcamentoId: string; usuarioId?: string | null }, db: Cliente = prisma) {
  const ultimo = await db.orcamentoEvento.findFirst({ where: { orcamentoId: o.orcamentoId }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true, tipo: true, usuarioId: true, criadoEm: true } });
  if (ultimo?.tipo === "EDITADO" && ultimo.usuarioId === (o.usuarioId ?? null) && ultimo.criadoEm > new Date(Date.now() - 3_600_000)) {
    await db.orcamentoEvento.update({ where: { id: ultimo.id }, data: { criadoEm: new Date() } });
    return;
  }
  await registrarEvento({ ...o, tipo: "EDITADO" }, db);
}

/**
 * O cliente abriu o link: conta a visualização e, na primeira, grava "Visualizado" (data + evento).
 * Só conta orçamento ENVIADO (rascunho/aprovado/recusado não mudam de etapa) e nunca quem é da
 * própria empresa conferindo o link logado (não é o cliente) nem robô de prévia de link.
 */
export async function registrarVisualizacao(
  o: { id: string; empresaId: string; status: string; visualizadoEm: Date | null },
  quem: { empresaIdSessao?: string | null; ip?: string | null; userAgent?: string | null },
) {
  if (o.status !== "ENVIADO") return false;
  if (ehRobo(quem.userAgent)) return false;
  if (quem.empresaIdSessao && quem.empresaIdSessao === o.empresaId) return false;
  const agora = new Date();
  // Primeira vez: grava a data só se ainda estiver vazia (duas abas ao mesmo tempo não duplicam o evento)
  const primeira = !o.visualizadoEm
    ? (await prisma.orcamento.updateMany({ where: { id: o.id, visualizadoEm: null }, data: { visualizadoEm: agora, visualizacoes: { increment: 1 } } })).count === 1
    : false;
  if (primeira) {
    const evento = await registrarEvento({ empresaId: o.empresaId, orcamentoId: o.id, tipo: "VISUALIZADO", ip: quem.ip });
    // O vendedor fica sabendo na hora, no sino e no celular (24/12)
    const { agendarPush, notificarOrcamentoAberto } = await import("@/lib/push/eventos");
    agendarPush(() => notificarOrcamentoAberto(o.empresaId, o.id, evento.id));
  } else {
    await prisma.orcamento.update({ where: { id: o.id }, data: { visualizacoes: { increment: 1 } } });
  }
  return primeira;
}

/**
 * Abrir o orçamento que o cliente respondeu (aprovou/recusou) = resposta vista: sai do sino.
 * Sempre pela empresa da sessão.
 */
export async function marcarRespostaVista(o: { id: string; status: string; respostaVistaEm: Date | null }, empresaId: string) {
  if ((o.status !== "APROVADO" && o.status !== "REPROVADO") || o.respostaVistaEm) return false;
  const r = await prisma.orcamento.updateMany({ where: { id: o.id, empresaId, respostaVistaEm: null }, data: { respostaVistaEm: new Date() } });
  return r.count === 1;
}

function baseUrl(): string {
  return (process.env.NEXTAUTH_URL || process.env.APP_URL || "").replace(/\/$/, "");
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/**
 * Avisa o responsável (quem criou o orçamento) por e-mail (Resend da empresa) que o cliente
 * aprovou ou recusou. O sino acende sozinho (respostaVistaEm vazio). Falha de e-mail não derruba
 * a resposta do cliente. PC2-13: "AJUSTE" = o cliente pediu ajuste (o orçamento voltou para rascunho), com o comentário.
 */
export async function avisarResponsavel(orcamentoId: string, resposta: "APROVADO" | "RECUSADO" | "AJUSTE", ajuste?: { quem: string; comentario: string }) {
  try {
    const o = await prisma.orcamento.findUnique({
      where: { id: orcamentoId },
      select: {
        id: true, empresaId: true, codigo: true, nome: true, tipo: true, totalGeral: true, valorMensal: true, assinadoPor: true, recusadoPor: true, recusaMotivo: true, diasIndicados: true, periodoIndicado: true,
        criadoPor: { select: { id: true, email: true, nome: true, ativo: true, role: true, perfilAcesso: { select: { ativo: true, tipo: true, permissoes: true } } } },
        cliente: { select: { nome: true, nomeFantasia: true } },
        empresa: { select: SELECT_EMPRESA_EMAIL },
      },
    });
    if (!o?.criadoPor?.email || o.criadoPor.ativo === false) return { ok: false, erro: "Sem responsável com e-mail." };
    // O e-mail leva o cliente e o valor: quem perdeu o acesso a Orçamentos não vê na tela nem no e-mail
    if (!pode(permissoesDoUsuario(o.criadoPor), "orcamentos", "visualizar", o.criadoPor.role)) return { ok: false, erro: "O responsável não tem mais acesso a Orçamentos." };
    const numero = numeroFormalOrcamento(o.codigo);
    const cliente = nomeExibido(o.cliente);
    const aprovou = resposta === "APROVADO";
    const botao = { botaoLabel: "Abrir o orçamento", botaoUrl: `${baseUrl()}/orcamentos/${o.id}` };
    const empresa = empresaDoEmail(o.empresa);
    if (resposta === "AJUSTE") {
      const quemPediu = ajuste?.quem;
      const corpoAjuste = `<p>Olá, <strong>${esc(o.criadoPor.nome)}</strong>.</p><p><strong>${esc(cliente)}</strong> pediu ajuste no orçamento <strong>Nº ${esc(numero)}</strong> (${esc(o.nome)})${quemPediu ? `, por ${esc(quemPediu)}` : ""}.</p>${ajuste?.comentario ? `<p>Comentário: “${esc(ajuste.comentario)}”</p>` : ""}<p>O orçamento voltou para rascunho: ajuste e envie de novo.</p>`;
      return await enviarEmailAoUsuario(o.empresaId, { id: o.criadoPor.id, email: o.criadoPor.email }, "ORCAMENTO_RESPOSTA", `Ajuste pedido no orçamento Nº ${numero} · ${cliente}`, montarEmailHtml({ empresa, corpoHtml: corpoAjuste, ...botao }));
    }
    const quem = aprovou ? o.assinadoPor : o.recusadoPor, indicou = textoDosDias(o);
    const corpo = aprovou
      ? `<p>Olá, <strong>${esc(o.criadoPor.nome)}</strong>.</p><p><strong>${esc(cliente)}</strong> aprovou o orçamento <strong>Nº ${esc(numero)}</strong> (${esc(o.nome)}) no valor de <strong>${formatarMoeda(valorDaNegociacao(o))}</strong>${quem ? `, por ${esc(quem)}` : ""}, em ${formatarData(new Date(), "dd/MM/yyyy 'às' HH:mm")}.</p>${indicou ? `<p>Dias indicados pelo cliente: <strong>${esc(indicou)}</strong>.</p>` : ""}`
      : `<p>Olá, <strong>${esc(o.criadoPor.nome)}</strong>.</p><p><strong>${esc(cliente)}</strong> recusou o orçamento <strong>Nº ${esc(numero)}</strong> (${esc(o.nome)})${quem ? `, por ${esc(quem)}` : ""}.</p>${o.recusaMotivo ? `<p>Motivo: “${esc(o.recusaMotivo)}”</p>` : ""}`;
    const html = montarEmailHtml({ empresa, corpoHtml: corpo, ...botao });
    return await enviarEmailAoUsuario(o.empresaId, { id: o.criadoPor.id, email: o.criadoPor.email }, "ORCAMENTO_RESPOSTA", `Orçamento Nº ${numero} ${aprovou ? "aprovado" : "recusado"} · ${cliente}`, html);
  } catch {
    return { ok: false, erro: "Não foi possível avisar o responsável. Tente de novo." };
  }
}

/** Os dias do aviso "vence em X dias" da empresa (configuração dos lembretes de e-mail; sem ela, o padrão) */
export async function diasOrcamentoVencendo(empresaId: string): Promise<number> {
  const cfg = await prisma.emailConfig.findUnique({ where: { empresaId }, select: { diasLembreteOrcamentoVencendo: true } });
  return cfg?.diasLembreteOrcamentoVencendo ?? DIAS_ORCAMENTO_VENCENDO_PADRAO;
}
