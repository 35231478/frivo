/**
 * Para quem vai o que a empresa envia pelo botão (orçamento por WhatsApp, PMOC, fatura e carta de reajuste): os contatos
 * marcados no assunto (aba Comunicação do cliente), pelo canal de cada um; sem nenhum, o contato principal. Os dois
 * passam pelo filtro de avisos por local (lib/portal/avisos-local): o Usuário de local nunca recebe o que é de outro
 * local, do cliente inteiro ou do Financeiro. O cadastro do cliente, última reserva, é de quem chama.
 */
import type { CanalComunicacao, Prisma, TipoComunicacao } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { recebeAvisoDoLocal, type AlvoDoAviso } from "@/lib/portal/avisos-local";

const limpo = (v: string | null | undefined) => (v ?? "").trim() || null;
const SELECT = { nome: true, email: true, whatsapp: true, telefone: true, papelPortal: true, locaisPortal: { select: { unidadeId: true } } } as const;
const recebe = (c: { papelPortal: string | null; locaisPortal: { unidadeId: string }[] }, tipo: TipoComunicacao, alvo: AlvoDoAviso) =>
  recebeAvisoDoLocal({ papelPortal: c.papelPortal, locais: c.locaisPortal.map((l) => l.unidadeId) }, tipo, alvo);

export interface ContatosDoAssunto {
  /** Os marcados que recebem por e-mail (E-mail ou Ambos), sem repetir */
  emails: string[];
  /** O primeiro marcado que recebe por WhatsApp (WhatsApp ou Ambos), com o nome para a saudação */
  whatsapp: { nome: string | null; numero: string } | null;
  /** O contato principal, a reserva de quem não marcou ninguém */
  principal: { nome: string | null; email: string | null; whatsapp: string | null; telefone: string | null } | null;
}

type Contato = Prisma.ContatoClienteGetPayload<{ select: typeof SELECT }>;
function escolher(prefs: { canal: CanalComunicacao; contato: Contato }[], principais: Contato[], tipo: TipoComunicacao, alvo: AlvoDoAviso): ContatosDoAssunto {
  const marcados = prefs.filter((p) => recebe(p.contato, tipo, alvo));
  const emails = [...new Set(marcados.filter((p) => p.canal !== "WHATSAPP").map((p) => limpo(p.contato.email)).filter((e): e is string => !!e))];
  const zap = marcados.find((p) => p.canal !== "EMAIL" && limpo(p.contato.whatsapp))?.contato;
  const principal = principais.find((c) => recebe(c, tipo, alvo));
  return {
    emails, whatsapp: zap ? { nome: limpo(zap.nome), numero: limpo(zap.whatsapp)! } : null,
    principal: principal ? { nome: limpo(principal.nome), email: limpo(principal.email), whatsapp: limpo(principal.whatsapp), telefone: limpo(principal.telefone) } : null,
  };
}

export async function contatosDoAssunto(clienteId: string, tipo: TipoComunicacao, alvo: AlvoDoAviso): Promise<ContatosDoAssunto> {
  const [prefs, principais] = await Promise.all([
    // sem-empresa: o cliente vem de quem chama, lido com a empresa
    prisma.comunicacaoPreferencia.findMany({
      where: { clienteId, tipo, contato: { ativo: true } }, orderBy: [{ contato: { principal: "desc" } }, { criadoEm: "asc" }],
      select: { canal: true, contato: { select: SELECT } },
    }),
    // sem-empresa: o cliente vem de quem chama, lido com a empresa
    prisma.contatoCliente.findMany({ where: { clienteId, ativo: true, principal: true }, orderBy: { criadoEm: "asc" }, select: SELECT }),
  ]);
  return escolher(prefs, principais, tipo, alvo);
}

/** O mesmo, para vários clientes numa leitura só (listas): devolve quem escolhe o contato de cada cliente */
export async function contatosDoAssuntoEmLote(clienteIds: string[], tipo: TipoComunicacao): Promise<(clienteId: string, alvo: AlvoDoAviso) => ContatosDoAssunto> {
  const [prefs, principais] = await Promise.all([
    // sem-empresa: os clientes vêm de quem chama, lidos com a empresa
    prisma.comunicacaoPreferencia.findMany({
      where: { clienteId: { in: clienteIds }, tipo, contato: { ativo: true } }, orderBy: [{ contato: { principal: "desc" } }, { criadoEm: "asc" }],
      select: { clienteId: true, canal: true, contato: { select: SELECT } },
    }),
    // sem-empresa: os clientes vêm de quem chama, lidos com a empresa
    prisma.contatoCliente.findMany({ where: { clienteId: { in: clienteIds }, ativo: true, principal: true }, orderBy: { criadoEm: "asc" }, select: { clienteId: true, ...SELECT } }),
  ]);
  return (clienteId, alvo) => escolher(prefs.filter((p) => p.clienteId === clienteId), principais.filter((c) => c.clienteId === clienteId), tipo, alvo);
}

/**
 * Fatura e carta de reajuste: o e-mail e o WhatsApp de cobrança do cliente; sem eles, os contatos marcados no
 * Financeiro, o contato principal e o cadastro.
 */
export async function destinoFinanceiro(c: {
  id: string; email?: string | null; celular?: string | null; emailsFaturamento?: string[] | null; whatsappFaturamento?: string | null;
}): Promise<{ emails: string[]; whatsapp: string | null }> {
  const a = await contatosDoAssunto(c.id, "FINANCEIRO", "CLIENTE");
  // O e-mail de cobrança continua um só (o primeiro), como antes
  const dedicado = (c.emailsFaturamento ?? []).map(limpo).find(Boolean);
  const reserva = a.principal?.email ?? limpo(c.email);
  return {
    emails: dedicado ? [dedicado] : a.emails.length ? a.emails : reserva ? [reserva] : [],
    whatsapp: limpo(c.whatsappFaturamento) ?? a.whatsapp?.numero ?? a.principal?.whatsapp ?? limpo(c.celular),
  };
}

/** O endereço do mailto com mais de um destinatário (a vírgula separa; cada um codificado) */
export const paraDoMailto = (emails: string[]) => emails.map((e) => encodeURIComponent(e)).join(",");
