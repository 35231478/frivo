/**
 * DESPESAS DE CAMPO: a categoria é gravada pelo código (COMBUSTIVEL). Um registro antigo ou trazido de fora pode ter o
 * nome ("Combustível") no lugar. Quem lê junta os dois no código; o dado gravado não muda.
 */
import { Prisma } from "@prisma/client";
import { tirarAcento } from "@/lib/busca-sem-acento";
import { CATEGORIAS_DESPESA } from "@/lib/tecnico/despesas";

const COM_ACENTO = "áàâãäåéèêëíìîïóòôõöúùûüçñýÿÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝ";
const SEM_ACENTO = "aaaaaaeeeeiiiiooooouuuucnyyaaaaaaeeeeiiiiooooouuuucny";

/**
 * A categoria no SQL, já pelo código. Código e nome comparam sem acento, caixa nem espaço nas pontas; o que não é de
 * nenhuma categoria fica como está.
 */
export const categoriaNoSql = (coluna: Prisma.Sql) => Prisma.sql`CASE translate(lower(btrim(${coluna})), ${COM_ACENTO}, ${SEM_ACENTO}) ${Prisma.join(
  CATEGORIAS_DESPESA.flatMap((c) => [c.id, c.nome].map((t) => Prisma.sql`WHEN ${tirarAcento(t)} THEN ${c.id}`)), " ")} ELSE ${coluna} END`;

/** As formas em que a categoria pode estar gravada, para o filtro do Prisma (que compara o texto igual) */
export const formasDaCategoria = (id: string): string[] => {
  const c = CATEGORIAS_DESPESA.find((x) => x.id === id);
  return c ? [...new Set([c.id, c.nome, c.nome.toUpperCase(), c.nome.toLowerCase(), c.id.toLowerCase()])] : [id];
};
