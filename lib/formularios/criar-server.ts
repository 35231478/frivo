/**
 * Cria um formulário da empresa com as perguntas, as condições e a primeira entrada do histórico. É o mesmo caminho
 * do "Novo formulário" e do "Importar" da biblioteca. Roda dentro da transação de quem chama.
 */
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import type { campoFormularioSchema } from "@/lib/formulario-schema";
import { SELECT_CONDICOES, comChave, gravarCondicoes } from "@/lib/formularios/condicoes-server";
import { linhasDasPerguntas } from "@/lib/formularios/historico";
import { registrarHistorico } from "@/lib/formularios/historico-server";

type CampoEnviado = z.infer<typeof campoFormularioSchema>;

export async function criarFormulario(
  tx: Prisma.TransactionClient, ctx: { empresaId: string; usuarioId?: string | null },
  dados: Omit<Prisma.FormularioTemplateUncheckedCreateInput, "empresaId" | "campos">, campos: readonly CampoEnviado[], descricaoHistorico = "criou o formulário",
) {
  const enviados = comChave([...campos]);
  const f = await tx.formularioTemplate.create({ data: { ...dados, empresaId: ctx.empresaId } });
  // um a um, para saber o id de cada chave (a condição de uma pergunta aponta para outra)
  const idDaChave = new Map<string, string>();
  for (const { id: _id, chave, condicao: _c, pontos, ...c } of enviados) {
    const criado = await tx.formularioCampo.create({ data: { ...c, ...(pontos ? { pontos } : {}), formularioId: f.id }, select: { id: true } });
    idDaChave.set(chave, criado.id);
  }
  await gravarCondicoes(tx, f.id, enviados, idDaChave);
  await registrarHistorico(tx, { empresaId: ctx.empresaId, formularioId: f.id, usuarioId: ctx.usuarioId }, [
    { acao: "criado", descricao: descricaoHistorico, depois: linhasDasPerguntas([...enviados].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map((c) => ({ label: c.label, tipo: c.tipo, obrigatorio: c.obrigatorio ?? false }))) },
  ]);
  return tx.formularioTemplate.findUniqueOrThrow({
    where: { id: f.id },
    include: { campos: { orderBy: { ordem: "asc" }, include: { condicoes: SELECT_CONDICOES } } },
  });
}
