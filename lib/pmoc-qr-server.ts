/**
 * PMOC PR C (C2) — a situação do PMOC na página pública do QR do equipamento: quem escaneia (o cliente, a
 * fiscalização) vê se ESTE equipamento está coberto por um plano em vigor hoje, até quando, o responsável técnico (nome e
 * registro) e a última e a próxima manutenção DO PLANO para ele. Sem valores, sem o nome do plano e sem nada de outros
 * equipamentos. Sem plano em vigor, nada (null).
 *
 * A cobertura é a mesma do plano (lib/pmoc › situacaoNoPlano): equipamento ativo e do MESMO cliente do plano; o plano
 * publicado, ativo, já começado e ainda não expirado.
 */
import { chaveDiaCivil } from "@/lib/fuso";
import { prisma } from "@/lib/prisma";
import { dataISO, hojeISO, situacaoNoPlano } from "@/lib/pmoc";
import { registroCompletoRt } from "@/lib/rt/registro";

export interface PmocDoQr {
  /** O plano em vigor, para o link do documento de quem pode abrir */
  pmocId: string;
  /** Vigente até (AAAA-MM-DD) */
  vigenteAte: string;
  rtNome: string | null;
  /** O registro do RT sem prefixo repetido ("CREA-GO 12345") */
  rtRegistro: string | null;
  /** A última manutenção do plano feita neste equipamento (data da conclusão da OS) */
  ultima: string | null;
  /** A próxima prevista pelo plano para este equipamento (não feita nem cancelada) */
  proxima: string | null;
}

export async function pmocDoEquipamento(
  empresaId: string, equip: { id: string; ativo: boolean; unidade: { clienteId: string } | null }, agora = new Date(),
): Promise<PmocDoQr | null> {
  if (!equip.unidade) return null;
  const hoje = new Date(`${hojeISO(agora)}T00:00:00Z`);
  const ligacoes = await prisma.pmocEquipamento.findMany({
    where: { equipamentoId: equip.id, pmoc: { empresaId, ativo: true, status: "PUBLICADO", dataInicio: { lte: hoje }, dataExpiracao: { gte: hoje } } },
    select: { pmoc: { select: { id: true, clienteId: true, dataExpiracao: true, rtNome: true, rtCrea: true, responsavelTecnico: { select: { registroUf: true, rnp: true } } } } },
  });
  // Coberto: o equipamento ativo e do cliente do plano (o levado para outro cliente não conta)
  const planos = ligacoes.map((l) => l.pmoc)
    .filter((p) => situacaoNoPlano({ ativo: equip.ativo, unidade: { clienteId: equip.unidade!.clienteId } }, p.clienteId) === "COBERTO")
    .sort((a, b) => b.dataExpiracao.getTime() - a.dataExpiracao.getTime());
  const plano = planos[0];
  if (!plano) return null;
  const [feita, prevista] = await Promise.all([
    prisma.pmocExecucao.findFirst({
      where: { pmocId: plano.id, equipamentoId: equip.id, ordemServico: { empresaId, status: "CONCLUIDA" } },
      orderBy: [{ ordemServico: { dataConclusao: "desc" } }, { dataPrevista: "desc" }],
      select: { dataPrevista: true, ordemServico: { select: { dataConclusao: true } } },
    }),
    prisma.pmocExecucao.findFirst({
      where: { pmocId: plano.id, equipamentoId: equip.id, dataPrevista: { gte: hoje },
        OR: [{ ordemServicoId: null }, { ordemServico: { status: { notIn: ["CONCLUIDA", "CANCELADA"] } } }] },
      orderBy: { dataPrevista: "asc" },
      select: { dataPrevista: true },
    }),
  ]);
  return {
    pmocId: plano.id,
    vigenteAte: dataISO(plano.dataExpiracao)!,
    rtNome: plano.rtNome,
    rtRegistro: registroCompletoRt({ crea: plano.rtCrea, registroUf: plano.responsavelTecnico?.registroUf, rnp: plano.responsavelTecnico?.rnp }),
    ultima: feita ? (feita.ordemServico?.dataConclusao ? chaveDiaCivil(feita.ordemServico.dataConclusao) : dataISO(feita.dataPrevista)) : null,
    proxima: prevista ? dataISO(prevista.dataPrevista) : null,
  };
}
