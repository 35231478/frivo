import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { telefoneBuscado } from "./busca-telefone";

/** Um trecho de número é de poucos cadastros; o teto é só proteção */
const TETO = 500;

/**
 * Os clientes da empresa com o telefone digitado: o do cadastro (celular, telefone e WhatsApp de faturamento), o dos
 * contatos ativos e o dos locais. O número é gravado com máscara, então a comparação é só pelos dígitos. Só leitura.
 */
export async function idsPorTelefone(empresaId: string, q: string | null | undefined): Promise<string[]> {
  const b = telefoneBuscado(q);
  if (!b) return [];
  const digitos = Prisma.sql`regexp_replace(COALESCE(n."numero", ''), '[^0-9]', '', 'g')`;
  const combina = Prisma.join(b.formas.map((f) => Prisma.sql`${digitos} LIKE ${b.final ? `%${f}` : `%${f}%`}`), " OR ");
  const linhas = await prisma.$queryRaw<{ id: string }[]>`
    SELECT c."id" FROM "clientes" c
      CROSS JOIN LATERAL (VALUES (c."celular"), (c."telefone"), (c."whatsapp_faturamento")) AS n("numero")
     WHERE c."empresa_id" = ${empresaId} AND (${combina})
    UNION
    SELECT k."cliente_id" FROM "contatos_cliente" k
      CROSS JOIN LATERAL (VALUES (k."whatsapp"), (k."telefone")) AS n("numero")
     WHERE k."empresa_id" = ${empresaId} AND k."ativo" AND (${combina})
    UNION
    SELECT u."cliente_id" FROM "unidades" u
      CROSS JOIN LATERAL (VALUES (u."telefone")) AS n("numero")
     WHERE u."empresa_id" = ${empresaId} AND (${combina})
     LIMIT ${TETO}`;
  return linhas.map((l) => l.id);
}
