/**
 * O HISTÓRICO DO VEÍCULO: quem respondia por ele, a equipe, o veículo padrão de cada pessoa e a situação. Mora em
 * empresa_eventos, como o histórico de preço do produto: o id do veículo vai no tipo, e a ficha dele lê só o que é dele.
 */
import { prisma } from "@/lib/prisma";
import { mudou, textoDaTrilha, tipoDoGrupo } from "@/lib/auditoria/trilha";
import { linhaDaTrilha, nomesDaEmpresa } from "@/lib/auditoria/historico-server";
import type { LinhaHistorico } from "@/lib/financeiro/historico";
import { LABELS_STATUS_VEICULO } from "@/lib/veiculos/status";

export const tipoDoVeiculo = (veiculoId: string) => `${tipoDoGrupo("VEICULO")}:${veiculoId}`;
const LIMITE = 200;

const retrato = (empresaId: string, ids: string[]) => prisma.veiculo.findMany({
  where: { empresaId, id: { in: ids } },
  select: { id: true, placa: true, status: true, responsavel: { select: { nome: true } }, equipe: { select: { nome: true } }, colaboradoresPadrao: { select: { nome: true }, orderBy: { nome: "asc" } } },
});
type Retrato = Awaited<ReturnType<typeof retrato>>[number];

export function mudancasDoVeiculo(a: Retrato, d: Retrato): string[] {
  const padrao = (v: Retrato) => v.colaboradoresPadrao.map((c) => c.nome).join(", ");
  return [
    mudou("Placa", a.placa, d.placa), mudou("Status", LABELS_STATUS_VEICULO[a.status], LABELS_STATUS_VEICULO[d.status]),
    mudou("Responsável", a.responsavel?.nome, d.responsavel?.nome), mudou("Equipe", a.equipe?.nome, d.equipe?.nome), mudou("Veículo padrão de", padrao(a), padrao(d)),
  ].filter((m): m is string => !!m);
}

/**
 * Antes de gravar: `const trilha = await trilhaDoVeiculo(...)`. Depois de gravado: `await trilha.gravar()`. Compara o
 * veículo de antes com o de agora e registra só o que mudou. A falha da trilha não derruba o que a pessoa salvou.
 */
export async function trilhaDoVeiculo(ctx: { empresaId: string; usuarioId: string | null | undefined }, ids: readonly (string | null | undefined)[]) {
  const alvo = [...new Set(ids.filter((i): i is string => !!i))];
  const ler = () => (alvo.length ? retrato(ctx.empresaId, alvo).catch((e): Retrato[] => { console.error("[trilha] veículo", e); return []; }) : Promise.resolve<Retrato[]>([]));
  const antes = new Map((await ler()).map((v) => [v.id, v]));
  return {
    async gravar() {
      if (!antes.size) return;
      const linhas = (await ler()).flatMap((v) => {
        const a = antes.get(v.id), mudancas = a ? mudancasDoVeiculo(a, v) : [];
        return mudancas.length ? [{ empresaId: ctx.empresaId, usuarioId: ctx.usuarioId ?? null, tipo: tipoDoVeiculo(v.id), detalhe: textoDaTrilha("Alterou o veículo", null, mudancas) }] : [];
      });
      if (linhas.length) await prisma.empresaEvento.createMany({ data: linhas }).catch((e) => console.error("[trilha] veículo não gravou", e));
    },
  };
}

/** Da mais recente para a mais antiga; inclui Inativar, Reativar e Excluir, gravados com a placa no histórico de Configurações */
export async function alteracoesDoVeiculo(empresaId: string, v: { id: string; placa: string }): Promise<LinhaHistorico[]> {
  const eventos = await prisma.empresaEvento.findMany({
    where: { empresaId, OR: [{ tipo: tipoDoVeiculo(v.id) }, { tipo: tipoDoGrupo("VEICULO"), detalhe: { contains: `“${v.placa}”` } }] },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: LIMITE, select: { id: true, tipo: true, detalhe: true, usuarioId: true, criadoEm: true },
  });
  const nomes = await nomesDaEmpresa(empresaId, eventos.map((e) => e.usuarioId));
  return eventos.map((e) => linhaDaTrilha(e, nomes));
}
