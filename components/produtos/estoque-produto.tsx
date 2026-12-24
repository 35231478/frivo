"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { GrupoDuasColunas, type GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { formatoDoForm } from "@/components/produtos/formato-produto";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { podeVerCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { formatarQtd } from "@/lib/estoque/regras";
import type { QuantidadesProduto } from "@/lib/estoque/quantidades-produto";
import { formatarMoeda } from "@/lib/utils";

/** Disponível, Reservada, Total e Custo médio do produto (só leitura), como no Conta Azul. Some sem o módulo Estoque. */
export function QuantidadesDoProduto({ produtoId }: { produtoId: string }) {
  const temEstoque = useModulos().tem("estoque");
  const [q, setQ] = useState<QuantidadesProduto | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    if (!temEstoque) return;
    let vivo = true;
    fetch(`/api/produtos/${produtoId}/quantidades`, { cache: "no-store" })
      .then(async (r) => { if (!vivo) return; if (r.ok) setQ(await r.json()); else setErro(true); })
      .catch(() => vivo && setErro(true));
    return () => { vivo = false; };
  }, [produtoId, temEstoque]);
  if (!temEstoque || (q && !q.controlaEstoque)) return null;
  if (erro) return <p className="text-xs text-atrasado-texto" role="alert">Não foi possível carregar as quantidades em estoque. Tente de novo.</p>;
  const qtd = (n: number | undefined) => (q && n != null ? `${formatarQtd(n)} ${q.unidade}` : "…");
  const itens: [string, string][] = [
    ["Quantidade disponível", qtd(q?.disponivel)], ["Quantidade reservada", qtd(q?.reservado)], ["Quantidade total", qtd(q?.total)],
    ...(q && "custoMedio" in q ? [["Custo médio", q.custoMedio == null ? "—" : formatarMoeda(q.custoMedio)] as [string, string]] : []),
  ];
  return (
    <div className="bg-surface-page border border-surface-border rounded-lg px-3 py-2.5" data-quantidades-produto>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        {itens.map(([rotulo, valor]) => (
          <div key={rotulo}><dt className="text-xs text-ink-muted">{rotulo}</dt><dd className="text-sm font-medium text-ink tabular-nums">{valor}</dd></div>
        ))}
      </dl>
      <Link href={`/estoque/${produtoId}`} className="inline-block mt-2 text-xs font-medium text-primary-600 hover:text-primary-700" data-abrir-extrato-estoque>Abrir estoque do produto</Link>
    </div>
  );
}

/** A quantidade que já existe e o custo médio dela, no cadastro novo: viram a primeira entrada do produto, com o saldo pronto */
function EstoqueInicial({ valores, mudar }: GrupoFormProps) {
  const { pode } = usePermissoes();
  if (!useModulos().tem("estoque") || !pode("estoque", "gerenciar") || valores.controlaEstoque === "false") return null;
  if (formatoDoForm(valores, null) === "COM_VARIACAO") return <p className="text-xs text-ink-muted" data-estoque-por-variacao>A quantidade de cada variação fica na seção Variações.</p>;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3" data-grupo-colunas data-estoque-inicial>
      <FormField label={`Quantidade em estoque${valores.unidade ? ` (${valores.unidade})` : ""}`} name="quantidadeInicial">
        <Input inputMode="decimal" value={valores.quantidadeInicial ?? ""} onChange={(e) => mudar("quantidadeInicial", e.target.value)} placeholder="0" data-quantidade-inicial />
      </FormField>
      {podeVerCustoDeCompra(pode) && (
        <FormField label="Custo médio (R$)" name="custoInicial" dica="Por unidade. Vale junto com a quantidade; depois, cada entrada com custo refaz a média.">
          <Input inputMode="decimal" value={valores.custoInicial ?? ""} onChange={(e) => mudar("custoInicial", e.target.value)} placeholder="0,00" data-custo-inicial />
        </FormField>
      )}
    </div>
  );
}

/** A seção Estoque do formulário do produto: as quantidades (gravadas ou iniciais) e os limites */
export function EstoqueDoProdutoSecao(props: GrupoFormProps) {
  return (
    <div className="space-y-4">
      {!props.item && <EstoqueInicial {...props} />}
      {props.item && <QuantidadesDoProduto produtoId={props.item.id} />}
      <GrupoDuasColunas {...props} />
    </div>
  );
}
