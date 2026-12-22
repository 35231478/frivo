"use client";

import { FileText, X } from "lucide-react";
import type { ItemTabela } from "@/components/orcamento/itens-tabela";
import { ROTULO_FONTE } from "@/lib/ia/orcamento/preco";

/**
 * FRIVO IA, FASE 3 (Entrega B): no editor aberto por "Levar ao orçamento", o quadro das linhas que vieram da lista
 * dos documentos. Cada uma com a origem (documento e página, ou linha da planilha); a que ficou fora do cadastro entra
 * sem preço, marcada (o preço é da pessoa, nunca inventado). As linhas ficam nas tabelas, editáveis como qualquer
 * outra, e só entram no orçamento ao salvar; "Tirar estas linhas" tira de uma vez as que ainda estão lá.
 * Entrega C: para quem pode ver custo de compra, a linha diz se o preço veio do custo (e de onde), da tabela do
 * cliente ou se ficou sem custo (o preço do cadastro, ou em branco).
 */
export function ItensDosDocumentos({ linhas, onTirar }: { linhas: ItemTabela[]; onTirar: () => void }) {
  const vindas = linhas.filter((l) => l.daLista);
  if (!vindas.length) return null;
  const semPreco = vindas.filter((l) => (l.daLista!.foraDoCadastro || l.daLista!.custo) && !(Number(l.valorUnitario) > 0)).length;
  return (
    <div className="rounded-card border border-primary-200 bg-primary-50/50 p-4 space-y-2" data-itens-dos-documentos>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <FileText className="w-4 h-4 text-primary-600" aria-hidden /> Dos documentos do orçamento
        </p>
        <button type="button" onClick={onTirar} data-tirar-dos-documentos
          className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700">
          <X className="w-3.5 h-3.5" aria-hidden /> Tirar estas linhas
        </button>
      </div>
      <p className="text-xs text-ink-muted">
        Já estão nas tabelas abaixo. Confira e salve para manter no orçamento.
        {semPreco > 0 && <span className="text-atencao-texto"> {semPreco === 1 ? "1 linha está sem preço." : `${semPreco} linhas estão sem preço.`}</span>}
      </p>
      <ul className="space-y-1.5">
        {vindas.map((l) => {
          const d = l.daLista!;
          const titulo = l.descricao.split("\n")[0];
          return (
            <li key={l.id} className="text-sm" data-item-dos-documentos={d.iaItemId}>
              <span className="font-medium text-ink break-words">{titulo}</span>
              <span className="text-ink-muted"> · qtd. {Number(l.quantidade).toLocaleString("pt-BR", { maximumFractionDigits: 3 })}</span>
              {d.foraDoCadastro && !d.custo?.preco && (
                <span className="pill-atencao ml-1.5" data-fora-do-cadastro>
                  Fora do cadastro, sem preço
                </span>
              )}
              {d.custo && !(d.foraDoCadastro && d.custo.preco == null) && <OrigemDoPreco custo={d.custo} />}
              <span className="block text-xs text-ink-muted break-words">
                {d.origem}
                {d.textoDoDocumento && d.textoDoDocumento !== titulo && <> · no documento: {d.textoDoDocumento}</>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** De onde veio o preço da linha (só com o custo, para quem pode ver custo de compra) */
function OrigemDoPreco({ custo }: { custo: NonNullable<NonNullable<ItemTabela["daLista"]>["custo"]> }) {
  if (custo.tabelaDoCliente) return <span className="ml-1.5 text-xs text-ink-muted" data-origem-preco="tabela">· preço da tabela do cliente</span>;
  if (custo.preco != null && custo.fonte) return <span className="ml-1.5 text-xs text-ok-texto" data-origem-preco="custo">· preço pelo custo ({ROTULO_FONTE[custo.fonte]})</span>;
  return <span className="pill-atencao ml-1.5" data-origem-preco="sem-custo">Sem custo</span>;
}
