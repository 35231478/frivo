/**
 * ATENDIMENTO WHATSAPP — achar o cliente pelo telefone da conversa (banco). As regras estão em cliente.ts.
 * Só leitura, só da empresa, só cadastros ativos. Usado pelo webhook (a conversa que nasce) e pelo painel.
 */
import { prisma } from "@/lib/prisma";
import { candidatosDoTelefone, finalDaChave, identificacaoUnica, type Achado, type Candidato } from "./cliente";
import { chaveDoWaId } from "./telefone";

/** O teto do que o banco devolve (um número em dezenas de cadastros já é "vários": ninguém é escolhido sozinho) */
const TETO = 60;

/**
 * Os cadastros com o mesmo telefone: o banco filtra pelos 8 últimos dígitos (barato) e a regra pura confere o DDD.
 * Campos: celular, telefone e WhatsApp de faturamento do cliente; WhatsApp e telefone dos contatos.
 */
export async function candidatosPorTelefone(empresaId: string, telefone: string): Promise<Candidato[]> {
  const chave = chaveDoWaId(telefone);
  if (!chave) return [];
  const fim = finalDaChave(chave);
  const achados = await prisma.$queryRaw<Achado[]>`
    SELECT c."id" AS "clienteId", c."nome" AS "clienteNome", c."nome_fantasia" AS "clienteFantasia",
           NULL::text AS "contatoId", NULL::text AS "contatoNome", n."numero"
      FROM "clientes" c
      CROSS JOIN LATERAL (VALUES (c."celular"), (c."telefone"), (c."whatsapp_faturamento")) AS n("numero")
     WHERE c."empresa_id" = ${empresaId} AND c."ativo"
       AND right(regexp_replace(COALESCE(n."numero", ''), '[^0-9]', '', 'g'), 8) = ${fim}
    UNION ALL
    SELECT c."id", c."nome", c."nome_fantasia", k."id", k."nome", n."numero"
      FROM "contatos_cliente" k
      JOIN "clientes" c ON c."id" = k."cliente_id" AND c."empresa_id" = ${empresaId} AND c."ativo"
      CROSS JOIN LATERAL (VALUES (k."whatsapp"), (k."telefone")) AS n("numero")
     WHERE k."empresa_id" = ${empresaId} AND k."ativo"
       AND right(regexp_replace(COALESCE(n."numero", ''), '[^0-9]', '', 'g'), 8) = ${fim}
     LIMIT ${TETO}`;
  return candidatosDoTelefone(telefone, achados);
}

/**
 * Para a conversa que NASCE: o cliente, se o telefone é de exatamente um. Nunca derruba o recebimento — se a
 * busca falhar, a conversa nasce sem cliente (quem atende vincula no painel).
 */
export async function identificarParaNovaConversa(empresaId: string, telefone: string) {
  try {
    const c = await candidatosPorTelefone(empresaId, telefone);
    const unico = identificacaoUnica(c);
    return unico ? { ...unico, nome: c[0].nome } : null;
  } catch (e) {
    console.error("[whatsapp] identificar o cliente pelo telefone falhou", (e as Error)?.message);
    return null;
  }
}
