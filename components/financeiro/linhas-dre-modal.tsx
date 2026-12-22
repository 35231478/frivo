"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import type { SecaoDre } from "@/lib/financeiro/dre";
import {
  API_LINHAS_DRE, OPCOES_LINHA_DRE, TITULO_LINHAS_DRE, alteracoes, linhaQueVale, planoDasLinhas, rotuloLinha,
  type ItemLinhaDre,
} from "@/lib/financeiro/linhas-dre";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { TITULO_GRUPOS_DRE, type GrupoDreProprio } from "@/lib/financeiro/grupos-dre";

export interface LinhasDreModalProps {
  aberto: boolean;
  onFechar: () => void;
  categorias: CategoriaFinanceiraOpcao[];
  /** DRE gerencial: a categoria num grupo próprio segue a linha do grupo (o seletor dela dá lugar ao nome do grupo) */
  gruposDre?: GrupoDreProprio[];
}

/**
 * DRE › Linhas da DRE (DRE configurável, Relatórios item 3): cada grupo do plano e cada categoria com a linha da DRE em
 * que entra. "Automático" segue o código do grupo (o grupo) ou a linha do grupo (a categoria). Grava só o que mudou e
 * recarrega a DRE.
 */
export function LinhasDreModal(p: LinhasDreModalProps) {
  const router = useRouter();
  const [rascunho, setRascunho] = useState<Map<string, SecaoDre | null>>(new Map());
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const lados = useMemo(() => planoDasLinhas(p.categorias, rascunho), [p.categorias, rascunho]);
  const mudancas = alteracoes(p.categorias, rascunho);
  const fechar = () => { setRascunho(new Map()); setErro(null); p.onFechar(); };
  const grupoDreDe = useMemo(() => {
    const nomes = new Map((p.gruposDre ?? []).map((g) => [g.id, g]));
    return new Map(p.categorias.flatMap((c) => (c.dreGrupoId && nomes.has(c.dreGrupoId) ? [[c.id, nomes.get(c.dreGrupoId)!] as const] : [])));
  }, [p.categorias, p.gruposDre]);
  const escolher = (id: string, v: string) => setRascunho((r) => new Map(r).set(id, v ? (v as SecaoDre) : null));

  async function salvar() {
    if (!mudancas.length) { fechar(); return; }
    setSalvando(true); setErro(null);
    try {
      const r = await fetch(API_LINHAS_DRE, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itens: mudancas }) });
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(corpo.erro ?? "Não foi possível salvar."); return; }
      toast(mudancas.length === 1 ? "Linha da DRE salva." : `${mudancas.length} linhas da DRE salvas.`);
      fechar();
      router.refresh();
    } finally { setSalvando(false); }
  }

  const seletor = (i: ItemLinhaDre, grupo: boolean) => {
    const atual = rascunho.has(i.id) ? rascunho.get(i.id)! : i.linhaDre;
    const automatico = i.automatica ? `${grupo ? "Automático" : "Como o grupo"}: ${rotuloLinha(i.automatica)}` : "Automático: pelo lançamento (Outras receitas ou despesas)";
    return (
      <select value={atual ?? ""} onChange={(e) => escolher(i.id, e.target.value)} aria-label={`Linha da DRE de ${i.nome}`}
        className={cn("h-9 w-full sm:w-[26rem] rounded-lg border bg-white px-2 text-sm", atual ? "border-acento text-ink font-medium" : "border-surface-border text-ink-muted")}
        data-linha-dre={i.id}>
        <option value="">{automatico}</option>
        {OPCOES_LINHA_DRE.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
      </select>
    );
  };
  const linha = (i: ItemLinhaDre, grupo: boolean) => {
    const vale = linhaQueVale(i, rascunho.get(i.id));
    return (
      <div key={i.id} className={cn("flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 py-2", grupo ? "font-semibold" : "sm:pl-6")} data-item-linha-dre={i.id} data-vale={vale ?? ""}>
        <span className={cn("flex-1 min-w-0 text-sm", grupo ? "text-ink" : "text-ink-muted", !i.ativo && "opacity-60")}>
          {grupo && i.codigo ? `${i.codigo} ` : ""}{i.nome}{!i.ativo && <span className="ml-1.5 text-xs font-normal">(inativa)</span>}
        </span>
        {!grupo && grupoDreDe.has(i.id) ? (
          <span className="h-9 w-full sm:w-[26rem] inline-flex items-center px-2 text-sm text-ink-muted" data-no-grupo-dre={i.id}>
            {`No grupo "${grupoDreDe.get(i.id)!.nome}" (${TITULO_GRUPOS_DRE}): ${rotuloLinha(grupoDreDe.get(i.id)!.secao)}`}
          </span>
        ) : seletor(i, grupo)}
      </div>
    );
  };

  return (
    <Modal aberto={p.aberto} onFechar={fechar} titulo={TITULO_LINHAS_DRE} tamanho="xl">
      <div className="space-y-4" data-linhas-dre>
        <p className="flex items-center gap-1.5 text-sm text-ink-muted" data-ajuda-linhas>
          A linha da DRE de cada grupo do plano e, se quiser, de uma categoria sozinha.
          <Dica rotulo="Como funciona" texto="Sem escolha, o grupo segue o código dele (4.02 = Custos) e a categoria segue o grupo. A escolha vale para a DRE, a Visão de caixa e a DRE por centro de custo, em todos os anos. Só muda a linha em que o valor aparece: o resultado líquido é o mesmo." />
        </p>
        {lados.map((l) => (
          <section key={l.tipo} data-lado-linhas={l.tipo}>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted border-b border-surface-border pb-1">{l.rotulo}</h4>
            <div className="divide-y divide-surface-border">
              {l.grupos.map((g) => (
                <div key={g.id} data-grupo-linhas={g.id}>
                  {linha(g, true)}
                  {g.categorias.map((c) => linha(c, false))}
                </div>
              ))}
              {l.soltas.length > 0 && (
                <div data-soltas-linhas>
                  <p className="pt-2 text-xs text-ink-muted">Sem grupo</p>
                  {l.soltas.map((c) => linha(c, false))}
                </div>
              )}
            </div>
          </section>
        ))}
        {erro && <p className="text-sm text-atrasado" role="alert" data-erro-linhas>{erro}</p>}
        <div className="flex justify-end gap-2 sticky bottom-0 -mx-5 -mb-5 px-5 py-3 border-t border-surface-border bg-white">
          <Button variant="secondary" onClick={fechar} disabled={salvando}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando} data-salvar-linhas>
            {salvando ? "Salvando…" : mudancas.length ? `Salvar (${mudancas.length})` : "Salvar"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
