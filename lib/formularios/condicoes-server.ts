import type { Prisma } from "@prisma/client";
import type { CondicaoPergunta } from "@/lib/formularios/perguntas";
export { condicaoDoCampo } from "@/lib/formularios/perguntas";

/** O select da condição junto com cada campo (o construtor e o app leem igual) */
export const SELECT_CONDICOES = { select: { campoOrigemId: true, operador: true, valor: true }, take: 1 } as const;

/** Garante uma chave por campo enviado: a do corpo, o id ou a posição */
export const comChave = <T extends { chave?: string; id?: string | null }>(campos: T[]): (T & { chave: string })[] =>
  campos.map((c, i) => ({ ...c, chave: c.chave ?? c.id ?? `__${i}` }));

/**
 * Regrava as condições do formulário pelo envio: tira as que saíram e cria as novas (a que não mudou fica como está;
 * sem condição nenhuma, nada é escrito). `idDaChave` leva a chave de cada
 * campo enviado ao id gravado (o mesmo, ou o da versão nova). Condição sem origem conhecida ou apontando para o
 * próprio campo é ignorada (o construtor já trava esses casos).
 */
export async function gravarCondicoes(
  tx: Prisma.TransactionClient, formularioId: string,
  enviados: readonly { chave: string; condicao?: CondicaoPergunta | null }[], idDaChave: ReadonlyMap<string, string>,
) {
  const dados = enviados.flatMap((c) => {
    const campoId = idDaChave.get(c.chave);
    const campoOrigemId = c.condicao ? idDaChave.get(c.condicao.origem) : undefined;
    if (!c.condicao || !campoId || !campoOrigemId || campoId === campoOrigemId) return [];
    return [{ campoId, campoOrigemId, operador: c.condicao.operador, valor: c.condicao.valor }];
  });
  const chave = (x: { campoId: string; campoOrigemId: string; operador: string; valor: string }) => `${x.campoId}|${x.campoOrigemId}|${x.operador}|${x.valor}`;
  const existentes = await tx.formularioCondicao.findMany({ where: { campo: { formularioId } }, select: { id: true, campoId: true, campoOrigemId: true, operador: true, valor: true } });
  const queridas = new Set(dados.map(chave));
  const tirar = existentes.filter((e) => !queridas.has(chave(e))).map((e) => e.id);
  const ja = new Set(existentes.map(chave));
  const criar = dados.filter((d) => !ja.has(chave(d)));
  if (tirar.length) await tx.formularioCondicao.deleteMany({ where: { id: { in: tirar } } });
  if (criar.length) await tx.formularioCondicao.createMany({ data: criar });
}
