import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { telefoneBuscado, type TelefoneBuscado } from "@/lib/clientes/busca-telefone";

/** Um trecho de número é de poucos cadastros; o teto é só proteção */
const TETO = 500;

/** O dono de cada número: o cliente (o cadastro ou um contato dele) ou, com `unidadeId`, o local do cliente */
interface DonoDoNumero { clienteId: string; unidadeId: string | null }

/**
 * De quem é o telefone digitado, na empresa: o do cadastro (celular, telefone e WhatsApp de faturamento), o dos contatos
 * ativos e o dos locais. O número é gravado com máscara, então a comparação é só pelos dígitos. A regra é uma só
 * (lib/clientes/busca-telefone) para a lista de clientes, a pesquisa do topo e as listas de OS e de atividades. Só leitura.
 */
async function donosDoNumero(empresaId: string, b: TelefoneBuscado): Promise<DonoDoNumero[]> {
  const digitos = Prisma.sql`regexp_replace(COALESCE(n."numero", ''), '[^0-9]', '', 'g')`;
  const combina = Prisma.join([
    ...b.formas.map((f) => Prisma.sql`${digitos} LIKE ${b.final ? `%${f}` : `%${f}%`}`),
    ...b.semDdd.map((f) => Prisma.sql`${digitos} = ${f}`),
  ], " OR ");
  return prisma.$queryRaw<DonoDoNumero[]>`
    SELECT c."id" AS "clienteId", NULL::text AS "unidadeId" FROM "clientes" c
      CROSS JOIN LATERAL (VALUES (c."celular"), (c."telefone"), (c."whatsapp_faturamento")) AS n("numero")
     WHERE c."empresa_id" = ${empresaId} AND (${combina})
    UNION
    SELECT k."cliente_id", NULL FROM "contatos_cliente" k
      CROSS JOIN LATERAL (VALUES (k."whatsapp"), (k."telefone")) AS n("numero")
     WHERE k."empresa_id" = ${empresaId} AND k."ativo" AND (${combina})
    UNION
    SELECT u."cliente_id", u."id" FROM "unidades" u
      CROSS JOIN LATERAL (VALUES (u."telefone")) AS n("numero")
     WHERE u."empresa_id" = ${empresaId} AND (${combina})
     LIMIT ${TETO}`;
}

/** Os clientes com o telefone digitado, também pelo número de um local */
export async function idsPorTelefone(empresaId: string, q: string | null | undefined): Promise<string[]> {
  const b = telefoneBuscado(q);
  return b ? [...new Set((await donosDoNumero(empresaId, b)).map((d) => d.clienteId))] : [];
}

export interface DonosDoTelefone { clientes: string[]; locais: string[] }
/** Nas listas de OS e de atividades, número curto ("12", "1044") é da OS: o telefone vale a partir de 8 algarismos */
const MINIMO_NAS_ORDENS = 8;

/** Os clientes e, à parte, os locais com o telefone digitado: a OS achada pelo número do local é só a daquele local */
export async function donosDoTelefone(empresaId: string, texto: string | null | undefined): Promise<DonosDoTelefone> {
  const b = telefoneBuscado(texto);
  if (!b || b.formas[0].length < MINIMO_NAS_ORDENS) return { clientes: [], locais: [] };
  const donos = await donosDoNumero(empresaId, b);
  return {
    clientes: [...new Set(donos.filter((d) => !d.unidadeId).map((d) => d.clienteId))],
    locais: donos.flatMap((d) => (d.unidadeId ? [d.unidadeId] : [])),
  };
}
