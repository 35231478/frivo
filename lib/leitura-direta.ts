/**
 * As peças da LEITURA DIRETA de listas grandes (velocidade, 24/12): o filtro continua o do Prisma, que devolve só os ids
 * na ordem da tela, e as colunas desses ids vêm numa consulta só. Montar dez mil linhas com as relações pelo Prisma leva
 * de quatro a oito vezes o tempo do banco. Quem usa prova a igualdade com o `select` do Prisma num teste com PostgreSQL.
 */
import { Prisma } from "@prisma/client";

/** Os ids que a consulta do Prisma achou */
export const idsDe = async (consulta: Promise<{ id: string }[]>): Promise<string[]> => (await consulta).map((x) => x.id);

/** Os ids num parâmetro só (a lista não esbarra no limite de parâmetros do PostgreSQL) */
export const dosIds = (coluna: Prisma.Sql, ids: readonly string[]) => Prisma.sql`${coluna} = ANY(${ids as string[]}::text[])`;

/** Na ordem dos ids: a consulta direta não promete ordem */
export function naOrdem<T extends { id: string }>(ids: readonly string[], linhas: readonly T[]): T[] {
  const porId = new Map(linhas.map((l) => [l.id, l]));
  return ids.flatMap((id) => porId.get(id) ?? []);
}

/** O valor em reais como número (as colunas têm no máximo 4 casas) */
export const reais = (coluna: string) => `${coluna}::float8`;

/** As colunas da consulta: o nome que o código usa e de onde vem. Textos fixos do código, nunca da pessoa */
export const colunas = (mapa: Record<string, string>) => Prisma.raw(Object.entries(mapa).map(([nome, de]) => `${de} AS "${nome}"`).join(", "));
