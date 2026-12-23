/**
 * Os formulários com que a empresa NOVA nasce: os cinco de split da biblioteca de climatização (o equipamento de todo
 * dia de quem começa). São cópias da empresa, iguais às do botão Importar: editar ou arquivar não mexe no modelo, e o
 * resto da biblioteca segue a um toque. Só em criarEmpresa: empresa que já existe não recebe nada.
 *
 * Gravação em lote (e não `criarFormulario`, que grava pergunta por pergunta): a criação da empresa é uma transação só.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { campoFormularioSchema } from "@/lib/formulario-schema";
import { modeloDaBiblioteca, origemDoModelo } from "@/lib/formularios/biblioteca";
import { comChave } from "@/lib/formularios/condicoes-server";
import { linhasDasPerguntas } from "@/lib/formularios/historico";

export const FORMULARIOS_DA_EMPRESA_NOVA = ["split/preventiva-mensal", "split/higienizacao", "split/corretiva", "split/instalacao", "split/vistoria"] as const;

export async function criarFormulariosPadrao(tx: Prisma.TransactionClient, empresaId: string) {
  const formularios: Prisma.FormularioTemplateCreateManyInput[] = [];
  const perguntas: Prisma.FormularioCampoCreateManyInput[] = [];
  const condicoes: Prisma.FormularioCondicaoCreateManyInput[] = [];
  const historico: Prisma.FormularioHistoricoCreateManyInput[] = [];
  for (const id of FORMULARIOS_DA_EMPRESA_NOVA) {
    const modelo = modeloDaBiblioteca(id);
    if (!modelo) continue;
    const formularioId = randomUUID();
    formularios.push({ id: formularioId, empresaId, nome: modelo.nome, descricao: modelo.descricao, origemBiblioteca: origemDoModelo(modelo) });
    const campos = comChave(modelo.perguntas.map(({ fonte: _f, ...p }) => campoFormularioSchema.parse(p)));
    const idDaChave = new Map(campos.map((c) => [c.chave, randomUUID() as string]));
    for (const { id: _id, chave, condicao, pontos, ...c } of campos) {
      const campoId = idDaChave.get(chave)!;
      perguntas.push({ ...c, ...(pontos ? { pontos } : {}), id: campoId, formularioId } as Prisma.FormularioCampoCreateManyInput);
      const campoOrigemId = condicao ? idDaChave.get(condicao.origem) : undefined;
      if (condicao && campoOrigemId) condicoes.push({ campoId, campoOrigemId, operador: condicao.operador, valor: condicao.valor });
    }
    historico.push({
      empresaId, formularioId, acao: "criado", descricao: "criou o formulário com a empresa",
      depois: linhasDasPerguntas(campos.map((c) => ({ label: c.label, tipo: c.tipo, obrigatorio: c.obrigatorio }))) as unknown as Prisma.InputJsonValue,
    });
  }
  await tx.formularioTemplate.createMany({ data: formularios });
  await tx.formularioCampo.createMany({ data: perguntas });
  await tx.formularioCondicao.createMany({ data: condicoes });
  await tx.formularioHistorico.createMany({ data: historico });
}
