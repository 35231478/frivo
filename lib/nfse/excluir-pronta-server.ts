import { prisma } from "@/lib/prisma";
import { MSG_EXCLUIR_PRONTA, whereFaturaEmAberto } from "@/lib/nfse/central";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { liberarCobrancasDaMedicao } from "@/lib/financeiro/parcelas-server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import type { ResultadoExcluirNota } from "@/lib/nfse/excluir-nota-server";

/**
 * "Excluir nota" da linha pronta para envio (CSV do Conta Azul, linha 425). A linha em aberto é a própria fatura sem
 * NFS-e, então nada é apagado: a fatura ganha a marca no rascunho da nota (nfse_rascunhos.excluida_em) e deixa de
 * contar como nota a emitir (lista, cards, sino e filtro "sem nota" usam a mesma regra, whereMedicaoSemNota).
 *
 * A conta a receber continua e fica liberada: a conta que esperava a NFS-e (Previsto) passa a "A receber", senão ela
 * esperaria para sempre uma nota que não vem. O boleto não é emitido por aqui, nem sozinho.
 *
 * Volta atrás pela fatura: "Emitir NFS-e" ou "Salvar rascunho" limpam a marca. Multiempresa: a fatura é procurada pela
 * empresa de quem chama (de outra empresa = não encontrada).
 */
export async function excluirNotaPronta(empresaId: string, medicaoId: string, usuarioId: string): Promise<ResultadoExcluirNota> {
  return prisma.$transaction(async (tx): Promise<ResultadoExcluirNota> => {
    // A mesma trava da emissão: quem emite ao mesmo tempo espera, e a conferência abaixo vê a nota dela
    const [achou] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM medicoes WHERE id = ${medicaoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    if (!achou) return { ok: false, status: 404, erro: "Fatura não encontrada. Atualize a página." };
    const m = await tx.medicao.findFirst({
      where: { id: medicaoId, ...whereFaturaEmAberto(empresaId) },
      select: { numero: true, avulsa: true, contratoId: true, cliente: { select: { nome: true } } },
    });
    if (!m) return { ok: false, status: 409, erro: MSG_EXCLUIR_PRONTA.naoPronta };
    const marca = { excluidaEm: new Date(), excluidaPorId: usuarioId };
    await tx.nfseRascunho.upsert({
      where: { medicaoId },
      create: { empresaId, medicaoId, ...marca },
      update: { discriminacoes: {}, emails: [], ...marca },
    });
    const { count } = await liberarCobrancasDaMedicao(medicaoId, tx);
    await registrarTrilha({
      empresaId, usuarioId, grupo: "NOTA", acao: "Excluiu a NFS-e não enviada de", nome: m.cliente.nome,
      mudancas: [`${rotuloMedicao(m)}: a conta a receber continua${count ? " e foi liberada para receber" : ""}.`],
    }, tx);
    return { ok: true };
  });
}
