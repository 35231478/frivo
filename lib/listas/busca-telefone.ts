/**
 * PESQUISA POR TELEFONE: quem atende costuma ter só o número que ligou. Acha o cliente (telefone, celular, WhatsApp de
 * faturamento e contatos dele) e o local, com ou sem máscara, DDI, DDD e o 9 da frente. Só leitura, sempre na empresa.
 */
import { prisma } from "@/lib/prisma";
import { chaveTelefone, soDigitos } from "@/lib/whatsapp/telefone";

export interface DonosDoTelefone { clientes: string[]; locais: string[] }
const NINGUEM: DonosDoTelefone = { clientes: [], locais: [] };
const TETO = 200;

/** O que foi digitado parece telefone? Só número e pontuação de telefone, com 8 a 13 algarismos ("12" e "OS-12" são da OS) */
export function finalDoTelefone(texto: string | null | undefined): string | null {
  const t = (texto ?? "").trim();
  if (!/^\+?[\d\s().-]+$/.test(t)) return null;
  const d = soDigitos(t);
  return d.length >= 8 && d.length <= 13 ? d.slice(-8) : null;
}

export async function donosDoTelefone(empresaId: string, texto: string | null | undefined): Promise<DonosDoTelefone> {
  const fim = finalDoTelefone(texto);
  if (!fim) return NINGUEM;
  const achados = await prisma.$queryRaw<{ clienteId: string | null; unidadeId: string | null; numero: string }[]>`
    SELECT c."id" AS "clienteId", NULL::text AS "unidadeId", n."numero"
      FROM "clientes" c
      CROSS JOIN LATERAL (VALUES (c."telefone"), (c."celular"), (c."whatsapp_faturamento")) AS n("numero")
     WHERE c."empresa_id" = ${empresaId} AND right(regexp_replace(COALESCE(n."numero", ''), '[^0-9]', '', 'g'), 8) = ${fim}
    UNION ALL
    SELECT k."cliente_id", NULL, n."numero"
      FROM "contatos_cliente" k
      CROSS JOIN LATERAL (VALUES (k."telefone"), (k."whatsapp")) AS n("numero")
     WHERE k."empresa_id" = ${empresaId} AND k."ativo" AND right(regexp_replace(COALESCE(n."numero", ''), '[^0-9]', '', 'g'), 8) = ${fim}
    UNION ALL
    SELECT NULL, u."id", u."telefone"
      FROM "unidades" u
     WHERE u."empresa_id" = ${empresaId} AND right(regexp_replace(COALESCE(u."telefone", ''), '[^0-9]', '', 'g'), 8) = ${fim}
     LIMIT ${TETO}`;
  // Com o DDD digitado, o de outra cidade com o mesmo final não entra; cadastro sem DDD continua valendo
  const chave = chaveTelefone(texto);
  const servem = achados.filter((a) => { const k = chaveTelefone(a.numero); return !chave || !k || k === chave; });
  const unicos = (ids: (string | null)[]) => [...new Set(ids.filter((i): i is string => !!i))];
  return { clientes: unicos(servem.map((a) => a.clienteId)), locais: unicos(servem.map((a) => a.unidadeId)) };
}
