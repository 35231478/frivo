/**
 * Grava o histórico de alterações do formulário (`formulario_historico`, #1233).
 * Roda dentro da transação da alteração: a entrada só existe se a alteração foi gravada.
 */
import type { Prisma } from "@prisma/client";
import type { EntradaHistorico, VinculoHistorico } from "@/lib/formularios/historico";

type Tx = Prisma.TransactionClient;

export async function registrarHistorico(
  tx: Tx, ctx: { empresaId: string; formularioId: string; usuarioId?: string | null }, entradas: readonly (EntradaHistorico | null)[],
) {
  const validas = entradas.filter((e): e is EntradaHistorico => !!e);
  if (!validas.length) return;
  // o autor só entra se for um usuário desta empresa (sessão de outro sistema ou usuário removido: sem autor)
  const usuario = ctx.usuarioId
    ? await tx.usuario.findFirst({ where: { id: ctx.usuarioId, empresaId: ctx.empresaId }, select: { id: true } })
    : null;
  await tx.formularioHistorico.createMany({
    data: validas.map((e) => ({
      empresaId: ctx.empresaId, formularioId: ctx.formularioId, usuarioId: usuario?.id ?? null,
      acao: e.acao, descricao: e.descricao,
      antes: (e.antes ?? undefined) as Prisma.InputJsonValue | undefined,
      depois: (e.depois ?? undefined) as Prisma.InputJsonValue | undefined,
    })),
  });
}

/** O vínculo (tipo de equipamento × tipo de OS) com os nomes, para o histórico */
export const SELECT_VINCULO_HISTORICO = {
  formularioTemplateId: true, obrigatorioConcluir: true, obrigatorioImpedimento: true,
  tipoEquipamento: { select: { nome: true } }, tipoOs: { select: { nome: true } },
} as const;

export const vinculoParaHistorico = (m: {
  obrigatorioConcluir: boolean; obrigatorioImpedimento: boolean; tipoEquipamento: { nome: string }; tipoOs: { nome: string };
}): VinculoHistorico => ({
  tipoEquipamento: m.tipoEquipamento.nome, tipoOs: m.tipoOs.nome,
  obrigatorioConcluir: m.obrigatorioConcluir, obrigatorioImpedimento: m.obrigatorioImpedimento,
});
