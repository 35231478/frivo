"use client";

/**
 * IMPORTAÇÕES › Criar despesa ou Criar receita (auditoria de 23/12, linha 259): o formulário inteiro da Nova despesa e da
 * Nova receita ao lado do documento, já preenchido com o que foi lido e com a regra que casou. Salvar cria a conta com o
 * arquivo anexado; "Pago" e "Recebido" são os do próprio formulário, com a baixa na mesma gravação (linha 723).
 */
import { NovaDespesa, type DocumentoNoFormulario } from "@/components/financeiro/lancamento/nova-despesa";
import { NovaReceita } from "@/components/financeiro/lancamento/nova-receita";
import type { LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";
import type { LeituraReceitaCompleta } from "@/lib/financeiro/documento-receita-server";
import type { DetalheFila } from "@/lib/importacoes/servidor";

export function FormularioDocumento({ d, contaPadraoId, onVoltar, onCriada }: { d: DetalheFila; contaPadraoId: string | null; onVoltar: () => void; onCriada: () => void }) {
  const receita = d.tipoLancamento === "RECEITA";
  const comum = {
    id: d.id, painel: { onVoltar, onCriada, inteira: true, estreito: true },
    campos: {
      descricao: d.dados.descricao, valor: d.dados.valor, vencimento: d.dados.vencimento, categoriaId: d.dados.categoriaId ?? undefined,
      centroCustoId: d.regra?.centroCustoId ?? undefined, contraparteId: d.fornecedor?.id ?? d.cliente?.id ?? d.regra?.contraparteId ?? undefined,
    },
  };
  return receita
    ? <NovaReceita contaPadraoId={contaPadraoId} categoriaInicial="" importacao={{ ...comum, leitura: d.completa as LeituraReceitaCompleta | null } satisfies DocumentoNoFormulario<LeituraReceitaCompleta>} />
    : <NovaDespesa contaPadraoId={contaPadraoId} importacao={{ ...comum, leitura: d.completa as LeituraCompleta | null } satisfies DocumentoNoFormulario<LeituraCompleta>} />;
}
