"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Dica } from "@/components/ui/dica";
import { PilulaComportamento } from "@/components/estoque/categoria-produto";
import { comportamentoDoProduto, LABEL_COMPORTAMENTO } from "@/lib/estoque/categoria";
import { custoDosMateriais, type MaterialEfetivo, type ProdutoDaComposicao } from "@/lib/estoque/composicao";
import { formatarQtd } from "@/lib/estoque/regras";
import { totalDaConta } from "@/lib/arredondar";
import { formatarMoeda } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { podeVerCustoDeCompra } from "@/lib/estoque/custo-acesso";

/**
 * Peças compartilhadas da composição (E3.2): o kit e a seção "Materiais padrão" do serviço usam o mesmo
 * custo de referência (GET /api/estoque/custos) e o mesmo resumo.
 */

/**
 * Custo de referência dos produtos, o médio do estoque (Map produtoId → custo); busca de novo só quando a lista de ids muda.
 * `custos === null`: a pessoa não pode ver custo de compra (lib/estoque/custo-acesso) — nada é buscado e as
 * peças abaixo não mostram custo nenhum (o servidor também responde 403).
 */
export function useCustosProdutos(ids: readonly string[]) {
  const { pode } = usePermissoes();
  const permitido = podeVerCustoDeCompra(pode);
  const chave = useMemo(() => [...new Set(ids)].sort().join(","), [ids]);
  const [custos, setCustos] = useState<Map<string, number>>(new Map());
  const [negado, setNegado] = useState(false);
  // De quais produtos é o custo na tela: enquanto não for o da lista atual, está carregando (e não "sem custo")
  const [carregada, setCarregada] = useState("");
  const [erro, setErro] = useState(false);
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  useEffect(() => {
    if (!permitido || !chave) { setCustos(new Map()); setCarregada(chave); return; }
    let vivo = true;
    fetch(`/api/estoque/custos?ids=${encodeURIComponent(chave)}`, { cache: "no-store" })
      .then((r) => { if (r.status === 403 && vivo) setNegado(true); if (!r.ok && r.status !== 403) throw new Error(String(r.status)); return r.ok ? r.json() : null; })
      .then((d) => { if (!vivo) return; setErro(false); if (d?.custos) setCustos(new Map(Object.entries(d.custos as Record<string, number>).map(([k, v]) => [k, Number(v)]))); })
      .catch(() => { if (vivo) setErro(true); })
      .finally(() => { if (vivo) setCarregada(chave); });
    return () => { vivo = false; };
  }, [chave, permitido, versao]);
  return { custos: permitido && !negado ? custos : null, carregando: permitido && carregada !== chave, erro, recarregar };
}

/** Pílula "Peça"/"Material" de um produto da composição (pelo Uso do cadastro; a exceção do serviço vence) */
export function ComportamentoDoProduto({ produto, override }: { produto: ProdutoDaComposicao | null | undefined; override?: string | null }) {
  const c = override === "VENDA_A_PARTE" || override === "INCLUSO_NO_SERVICO" ? override : comportamentoDoProduto(produto);
  return <PilulaComportamento comportamento={c} className={override ? "ring-1 ring-acento/40" : undefined} />;
}

/** Linha "custo × quantidade" de um material (ou "sem custo" quando nunca comprado com custo). Sem permissão: nada. */
export function CustoDoMaterial({ produtoId, quantidade, custos }: { produtoId: string; quantidade: number; custos: ReadonlyMap<string, number> | null }) {
  if (!custos) return null;
  const c = custos.get(produtoId);
  if (c == null) return <span className="text-[11px] text-ink-subtle italic whitespace-nowrap" data-sem-custo>sem custo de compra</span>;
  return <span className="text-xs tabular-nums text-ink-muted whitespace-nowrap" title={`${formatarMoeda(c)} × ${formatarQtd(quantidade)}`}>{formatarMoeda(totalDaConta(quantidade, c))}</span>;
}

/**
 * Ajuda de precificação: custo somado dos materiais INCLUSOS (o que sai do bolso sem cobrar à parte) e, como
 * referência, dos cobrados à parte. Só informativo: não mexe no preço do serviço.
 */
export function ResumoCustoMateriais({ materiais, custos, carregando }: { materiais: readonly MaterialEfetivo[]; custos: ReadonlyMap<string, number> | null; carregando?: boolean }) {
  if (!materiais.length || !custos) return null;
  const r = custoDosMateriais(materiais, custos);
  const aParte = materiais.filter((m) => m.comportamento === "VENDA_A_PARTE").length;
  return (
    <div className="rounded-lg border border-surface-border bg-surface-page px-3 py-2 text-sm flex flex-wrap items-center gap-x-4 gap-y-1" data-resumo-custo data-inclusos={r.inclusos} data-a-parte={r.aParte}>
      <span className="flex items-center gap-1">
        <span className="text-ink-muted">Custo dos materiais inclusos:</span>{" "}
        <strong className="tabular-nums" data-custo-inclusos>{carregando && !custos.size ? "…" : formatarMoeda(r.inclusos)}</strong>
        <Dica rotulo="Custo dos materiais inclusos" texto={`Soma do custo × quantidade dos materiais “${LABEL_COMPORTAMENTO.INCLUSO_NO_SERVICO}”: o custo de cada serviço que não é cobrado à parte. Ajuda a conferir a margem; não altera o preço do serviço.`} />
      </span>
      {aParte > 0 && (
        <span className="text-ink-muted">
          Peças cobradas à parte: <span className="tabular-nums" data-custo-a-parte>{formatarMoeda(r.aParte)}</span> ({aParte} {aParte === 1 ? "item" : "itens"})
        </span>
      )}
      {r.semCusto.length > 0 && (
        <span className="text-[11px] text-atencao-texto" data-sem-custo-total={r.semCusto.length}>
          {r.semCusto.length === 1 ? "1 produto sem custo de compra" : `${r.semCusto.length} produtos sem custo de compra`} (soma incompleta)
        </span>
      )}
    </div>
  );
}
