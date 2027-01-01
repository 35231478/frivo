"use client";

import { useState } from "react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { toast } from "@/components/ui/avisos";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { PERMISSOES_GRAVAR_PRODUTOS } from "@/lib/estoque/produtos-acesso";
import { precoParaOCadastro, type LinhaDoPreco } from "@/lib/orcamentos/preco-cadastro";
import { formatarMoeda } from "@/lib/utils";

const FALHA = "Não foi possível salvar o preço no cadastro. Tente de novo.";

/** O preço digitado volta para o cadastro só quando a pessoa pede, e só para quem edita o preço lá (o servidor confere) */
export function SalvarPrecoNoCadastro({ linha, grupo, cadastro, onSalvo }: {
  linha: LinhaDoPreco & { descricao: string };
  grupo: "SERVICO" | "PRODUTO";
  cadastro?: { id: string; nome: string; valorPadrao?: unknown } | null;
  onSalvo: (preco: number) => void;
}) {
  const { pode, somenteLeitura } = usePermissoes();
  const [salvando, setSalvando] = useState(false);
  const podeEditar = !somenteLeitura && (grupo === "PRODUTO" ? PERMISSOES_GRAVAR_PRODUTOS.some(([m, a]) => pode(m, a)) : pode("configuracoes", "gerenciar"));
  const preco = cadastro && podeEditar ? precoParaOCadastro(linha, cadastro.valorPadrao) : null;
  if (preco === null || !cadastro) return null;
  const atual = cadastro.valorPadrao == null ? null : Number(cadastro.valorPadrao);

  async function salvar() {
    setSalvando(true);
    try {
      const res = await gravarConferindoMudanca(`/api/${grupo === "PRODUTO" ? "produtos" : "servicos"}/${cadastro!.id}`, { valorPadrao: preco, antes: { valorPadrao: atual } }, "PATCH");
      const d = await res.json().catch(() => null);
      if (res.ok) { onSalvo(preco!); toast(`Valor de venda no cadastro: ${formatarMoeda(preco!)}.`); }
      // Recusado na pergunta "Alterado por outra pessoa": nada a avisar
      else if (!d?.mudou) toast(d?.erro ?? FALHA, "erro");
    } catch { toast(FALHA, "erro"); }
    finally { setSalvando(false); }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2 px-3 pb-1.5 text-[11px] text-ink-muted" data-preco-digitado>
      <span className="tabular-nums">{atual ? `No cadastro: ${formatarMoeda(atual)}` : "Sem preço no cadastro"}</span>
      <button type="button" onClick={salvar} disabled={salvando} aria-label={`Salvar no cadastro o preço de ${cadastro.nome}`}
        className="inline-flex items-center font-medium text-primary-600 hover:text-primary-700 disabled:opacity-50 max-md:min-h-11" data-salvar-no-cadastro>
        {salvando ? "Salvando..." : "Salvar no cadastro"}
      </button>
    </div>
  );
}
