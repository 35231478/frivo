import { prisma } from "@/lib/prisma";
import { emitirNotas, ErroEmissao, previaEmissao } from "@/lib/nfse/emissao-server";
import { textoPendenciaNfse } from "@/lib/faturamento/rotina-contratos";
import { falha, ok, type ContextoItem, type ResultadoItem } from "@/lib/acoes-massa/regras";

/**
 * "Emitir NFS-e" em lote na lista de Faturas (lacuna do Conta Azul: "Gerar notas fiscais" na lista de vendas de
 * serviço). Cada fatura marcada passa pela MESMA emissão do botão "Emitir NFS-e" da fatura (lib/nfse/emissao-server):
 * as mesmas pendências (empresa, cliente, serviço, medição aprovada), a mesma trava contra nota em dobro e o mesmo
 * ambiente do emitente (homologação até a produção ser liberada). Nada novo é enviado ao PlugNotas além do que o botão
 * de cada fatura enviaria.
 *
 * O resultado de cada fatura vai para o resumo do lote: "2 notas enviadas", ou o motivo de não ter saído (as pendências
 * no texto de sempre, "Para a NFS-e sair: ..."). Fatura sem nada a emitir (já tem nota, ou NF registrada à mão) não é
 * erro de dado: volta como "bloqueado", com o motivo.
 */
export async function emitirNfseDaFatura(medicaoId: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const medicao = await prisma.medicao.findFirst({ where: { id: medicaoId, empresaId: ctx.empresaId }, select: { id: true } });
  if (!medicao) return falha("nao_encontrado", "Registro não encontrado. Atualize a página.");
  try {
    const previa = await previaEmissao(ctx.empresaId, medicaoId);
    if (previa.pendencias.length) return falha("bloqueado", textoPendenciaNfse(previa.pendencias));
    if (!previa.grupos.length) return falha("bloqueado", MSG_EMITIR_LOTE.nadaAEmitir);
    const notas = await emitirNotas({ id: ctx.usuarioId, empresaId: ctx.empresaId }, medicaoId, { origem: "MEDICAO" });
    const n = Array.isArray(notas) ? notas.length : 1;
    return ok(n === 1 ? "1 nota enviada" : `${n} notas enviadas`);
  } catch (e) {
    if (!(e instanceof ErroEmissao)) throw e;
    return falha(e.status >= 500 ? "erro" : "bloqueado", e.pendencias?.length ? textoPendenciaNfse(e.pendencias) : `A NFS-e não saiu: ${e.message}`);
  }
}

export const MSG_EMITIR_LOTE = {
  nadaAEmitir: "Nada a emitir: os serviços desta fatura já estão em notas (ou não há serviço com valor).",
} as const;
