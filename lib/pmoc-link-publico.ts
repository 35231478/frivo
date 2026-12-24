import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { ReferenciaDoPlano } from "@/lib/pmoc-documento-server";

/**
 * O link público do PMOC (documento e relatório mensal) tem dois formatos:
 *  - o do PLANO INTEIRO, a chave aleatória gravada no plano: vai ao contato principal do cliente;
 *  - o de UM LOCAL, "plano.local.assinatura": vai ao responsável por aquele local. A assinatura é um HMAC do plano, do local
 *    e da chave do plano, com o segredo do Auth (o molde do pacote do contador, lib/contador/pacote-link). A chave do plano
 *    não vai no endereço: sem o final, ou com outro local, o link não abre.
 */
function segredo(): string {
  const s = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET não configurado: o link do local não pode ser gerado.");
  return s;
}

const assinatura = (pmocId: string, unidadeId: string, chaveDoPlano: string) =>
  createHmac("sha256", segredo()).update(`pmoc-local:${pmocId}:${unidadeId}:${chaveDoPlano}`).digest("base64url");

/** O final do link de um local; `chaveDoPlano` é a do link do plano inteiro (tokenDoPlano), que fica fora do endereço */
export const tokenDoLocal = (pmocId: string, unidadeId: string, chaveDoPlano: string) => `${pmocId}.${unidadeId}.${assinatura(pmocId, unidadeId, chaveDoPlano)}`;

const FORMATO_PLANO = /^[A-Za-z0-9_-]{20,80}$/;
const FORMATO_LOCAL = /^([\w-]{1,64})\.([\w-]{1,64})\.([\w-]{43})$/;
const PUBLICADO = { ativo: true, status: "PUBLICADO" } as const;

/**
 * O que o link abre: o plano e, no link de um local, só ele. null = não abre.
 * SEG-30 (varredura de segurança 18/12): só com o plano publicado e ativo. Antes, o PDF era montado (e guardado no cache por
 * versão) e só depois a situação era conferida: quem tinha o link de um plano em rascunho ou inativado fazia o servidor gerar
 * o PDF a cada chamada, para receber 404. Esta consulta curta vem antes de gerar; a conferência depois de gerar continua (o
 * plano pode mudar no meio).
 * O local só vale assinado: o endereço do plano inteiro com "?local=" também não abre.
 */
export async function abrirLinkDoPlano(token: string, localNoEndereco?: string | null): Promise<{ ref: ReferenciaDoPlano; local: string | null } | null> {
  if (localNoEndereco != null) return null;
  const m = FORMATO_LOCAL.exec(token);
  if (m) {
    const [, id, local, veio] = m;
    // sem-empresa: link público; a empresa sai do plano, e o link só abre com a assinatura conferida abaixo
    const p = await prisma.pmoc.findFirst({ where: { id, ...PUBLICADO }, select: { empresaId: true, tokenPublico: true } });
    if (!p?.tokenPublico) return null;
    const esperado = Buffer.from(assinatura(id, local, p.tokenPublico)), recebido = Buffer.from(veio);
    return esperado.length === recebido.length && timingSafeEqual(esperado, recebido) ? { ref: { id, empresaId: p.empresaId }, local } : null;
  }
  if (!FORMATO_PLANO.test(token)) return null;
  const p = await prisma.pmoc.findFirst({ where: { tokenPublico: token, ...PUBLICADO }, select: { id: true } });
  return p ? { ref: { tokenPublico: token }, local: null } : null;
}
