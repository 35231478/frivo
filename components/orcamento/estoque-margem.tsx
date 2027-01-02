"use client";

/**
 * Orçamento, leva B — o que o Editar orçamento mostra de estoque e margem (regras em lib/orcamentos/estoque-margem):
 *  - por produto/material: "Disponível N un" (só com o módulo Estoque ligado) e, se a quantidade passa do disponível,
 *    "faltam N" em tom de atenção — discreto, não bloqueia;
 *  - por produto (só com "Orçamentos › Ver custo e margem"): custo, lucro e margem da linha;
 *  - no fim: o resumo de custo, lucro bruto e margem do orçamento.
 * Tudo numa linha que QUEBRA (flex-wrap): no celular desce para baixo da linha, sem rolagem horizontal.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { cn, formatarMoeda } from "@/lib/utils";
import { formatarQtd } from "@/lib/estoque/regras";
import { formatarPct } from "@/lib/estoque/preco";
import { faltaNoEstoque, margemDoItem, margemSemCusto, tomDaMargem, type ResumoMargem, type SituacaoProduto } from "@/lib/orcamentos/estoque-margem";

export interface SituacaoTela {
  estoque: boolean;
  verCusto: boolean;
  produtos: Record<string, SituacaoProduto>;
}

const COR_TOM = { atrasado: "text-atrasado-texto", atencao: "text-atencao-texto", ok: "text-ok-texto", neutro: "text-ink-muted" } as const;

/**
 * Disponível e custo dos produtos do orçamento, da rota do servidor (que decide o que pode vir). Pede de novo quando
 * o conjunto de produtos muda (com uma pequena espera, para não chamar a cada tecla).
 */
export function useSituacaoProdutos(ids: readonly string[]): SituacaoTela | null {
  const chave = useMemo(() => [...new Set(ids.filter(Boolean))].sort().join(","), [ids]);
  const [estado, setEstado] = useState<SituacaoTela | null>(null);
  const pedido = useRef(0);
  useEffect(() => {
    if (!chave) { setEstado((e) => (e ? { ...e, produtos: {} } : e)); return; }
    const meu = ++pedido.current;
    const t = setTimeout(() => {
      fetch(`/api/orcamentos/situacao-produtos?ids=${encodeURIComponent(chave)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d && meu === pedido.current) setEstado({ estoque: !!d.estoque, verCusto: !!d.verCusto, produtos: d.produtos ?? {} }); })
        .catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [chave]);
  return estado;
}

/**
 * "Disponível 4 un" e, se não cobre, "faltam 2" em atenção. Sem o dado (Estoque desligado / produto sem controle): nada.
 * Anotações 01/12: `mostrarFalta=false` (orçamento ainda não aprovado pelo cliente) mostra só o disponível, discreto —
 * o "faltam" e a compra dos faltantes aparecem depois da aprovação. `semRotulo`: só o número (coluna "Disp." da planilha).
 */
export function Disponivel({ quantidade, situacao, compacto = false, mostrarFalta = true, semRotulo = false }: {
  quantidade: unknown; situacao?: SituacaoProduto | null; compacto?: boolean; mostrarFalta?: boolean; semRotulo?: boolean;
}) {
  if (!situacao || situacao.disponivel === undefined || situacao.disponivel === null) return null;
  const falta = mostrarFalta ? faltaNoEstoque(quantidade, situacao.disponivel) ?? 0 : 0;
  const un = situacao.unidade ? ` ${situacao.unidade}` : "";
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap tabular-nums", falta > 0 ? "text-atencao-texto" : "text-ink-muted")}
      data-disponivel={situacao.disponivel} data-falta={falta > 0 ? falta : undefined}
      title={falta > 0 && semRotulo ? `Faltam ${formatarQtd(falta)}${un} no estoque` : undefined}>
      {falta > 0 && <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden />}
      {!semRotulo && <>{compacto ? "Disp." : "Disponível"} </>}{formatarQtd(situacao.disponivel)}{un}
      {falta > 0 && !semRotulo && <> · faltam {formatarQtd(falta)}</>}
    </span>
  );
}

/** Custo, lucro e margem de uma linha (só renderizado para quem tem a permissão). */
export function CustoMargemLinha({ venda, custoUnit, quantidade, doCadastro }: { venda: number; custoUnit: number | null | undefined; quantidade: unknown; doCadastro?: boolean }) {
  if (custoUnit === undefined) return null;
  const m = margemDoItem(venda, custoUnit, quantidade);
  if (!m) return <span className="text-ink-subtle whitespace-nowrap" data-sem-custo>Sem custo</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 tabular-nums" data-custo-linha={m.custo}>
      <span className="text-ink-muted whitespace-nowrap">Custo {formatarMoeda(m.custo)}{doCadastro && <span data-custo-do-cadastro> (informado no cadastro)</span>}</span>
      <span className="text-ink-muted whitespace-nowrap">Lucro <span className={COR_TOM[tomDaMargem(m.margem)]}>{formatarMoeda(m.lucro)}</span></span>
      <span className={cn("whitespace-nowrap font-semibold", COR_TOM[tomDaMargem(m.margem)])} data-margem-linha={m.margem == null ? "" : m.margem.toFixed(1)}>Margem {formatarPct(m.margem)}</span>
    </span>
  );
}

/** A linha de informação sob o produto: disponível (Estoque) e, com a permissão, custo/lucro/margem. */
export function InfoProduto({ quantidade, venda, situacao, custoUnit, verCusto, mostrarFalta = true }: {
  quantidade: unknown; venda: number; situacao?: SituacaoProduto | null;
  /** Anotações 01/12: antes da aprovação do cliente, só o disponível (sem "faltam") */
  mostrarFalta?: boolean;
  /** Custo unitário desta linha (peça: o copiado no material; produto: o custo médio). undefined = sem permissão */
  custoUnit?: number | null; verCusto: boolean;
}) {
  const disp = <Disponivel quantidade={quantidade} situacao={situacao} mostrarFalta={mostrarFalta} />;
  const temDisp = !!situacao && situacao.disponivel !== undefined && situacao.disponivel !== null;
  const temCusto = verCusto && custoUnit !== undefined;
  if (!temDisp && !temCusto) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 pb-1.5 -mt-0.5 text-[11px]" data-info-produto>
      {disp}
      {temCusto && <CustoMargemLinha venda={venda} custoUnit={custoUnit} quantidade={quantidade} doCadastro={situacao?.custoDoCadastro && situacao.custo === custoUnit} />}
    </div>
  );
}

/** O resumo de custo e margem do orçamento (no bloco de totais; só para quem tem a permissão). */
export function ResumoCustoMargem({ resumo }: { resumo: ResumoMargem }) {
  // Faltando custo, o lucro é só parte da conta: a porcentagem enganaria (100% num item nunca comprado)
  const falta = margemSemCusto(resumo);
  const tom = falta ? "neutro" : tomDaMargem(resumo.margem);
  return (
    <section className="space-y-2 pt-3 border-t border-surface-border" aria-label="Custo e margem" data-resumo-margem>
      <h4 className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
        Custo e margem
        <Dica rotulo="Custo e margem" lado="direita" texto="Visível só com permissão, nunca ao cliente. Lucro bruto é o total sem ISS e sem frete, menos o custo dos produtos, sem mão de obra nem impostos. Produto sem compra usa o custo informado no cadastro." />
      </h4>
      <div className="flex justify-between gap-3 text-sm"><span className="text-ink-muted">Custo (produtos e materiais)</span><span className="tabular-nums" data-valor="custo-total">{formatarMoeda(resumo.custo)}</span></div>
      <div className="flex justify-between gap-3 text-sm"><span className="text-ink-muted">Lucro bruto</span><span className={cn("tabular-nums font-semibold", COR_TOM[tom])} data-valor="lucro-total">{formatarMoeda(resumo.lucro)}</span></div>
      <div className="flex justify-between gap-3 text-sm"><span className="text-ink-muted">Margem</span><span className={cn("tabular-nums font-bold", COR_TOM[tom])} data-valor="margem-total">{falta ? "—" : formatarPct(resumo.margem)}</span></div>
      {resumo.semCusto > 0 && (
        <p className="flex items-center gap-1 text-[11px] text-atencao-texto" data-itens-sem-custo={resumo.semCusto}>
          <AlertTriangle className="w-3 h-3" aria-hidden /> {resumo.semCusto} {resumo.semCusto === 1 ? "item sem custo (fora da conta)" : "itens sem custo (fora da conta)"}
        </p>
      )}
    </section>
  );
}
