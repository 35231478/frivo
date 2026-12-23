"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { GrupoDuasColunas, type GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { useModulos } from "@/components/providers/modulos-provider";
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
  if (erro) return <p className="text-xs text-atrasado-texto" role="alert">Não foi possível carregar as quantidades em estoque.</p>;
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

/** A seção Estoque do formulário do produto: as quantidades (produto gravado) e os limites */
export function EstoqueDoProdutoSecao(props: GrupoFormProps) {
  return (
    <div className="space-y-4">
      {props.item && <QuantidadesDoProduto produtoId={props.item.id} />}
      <GrupoDuasColunas {...props} />
    </div>
  );
}
