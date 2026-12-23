"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { toast } from "@/components/ui/avisos";
import { Input } from "@/components/ui/input";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { lerNumeroCampo, numeroParaCampo } from "@/lib/compras/pedido";
import type { LinhaEstoque } from "@/lib/estoque/servidor";
import { PLANILHA } from "@/lib/planilha";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";
import { cn } from "@/lib/utils";

interface Edicao { nome: string; visto: number; custoVisto: number | null; saldo: string; custo: number | null }

/**
 * A EDIÇÃO EM LOTE da Situação de estoque (padrão Conta Azul): o Disponível e o Custo médio viram campos nas linhas
 * marcadas, ou na página inteira sem nenhuma marcada, com Salvar e Cancelar. Só vai o que mudou, tudo ou nada.
 */
export function useEditarNaLista(itens: readonly LinhaEstoque[], localId: string | null) {
  const router = useRouter();
  const { selecionados, limpar } = useSelecaoLinhas();
  const [edicoes, setEdicoes] = useState<Record<string, Edicao> | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function comecar() {
    const alvo = selecionados.size ? itens.filter((i) => selecionados.has(i.id)) : itens;
    setErro(null);
    setEdicoes(Object.fromEntries(alvo.map((i) => [i.id, { nome: i.nome, visto: i.saldo, custoVisto: i.custoMedio ?? null, saldo: numeroParaCampo(i.saldo), custo: i.custoMedio ?? null }])));
  }
  function fechar() { marcarFormularioSalvo(); setEdicoes(null); setErro(null); }
  const mudar = (id: string, parte: Partial<Pick<Edicao, "saldo" | "custo">>) => setEdicoes((e) => (e?.[id] ? { ...e, [id]: { ...e[id], ...parte } } : e));

  async function salvar() {
    const envio: { produtoId: string; visto: number; saldo?: number; custo?: number }[] = [];
    for (const [produtoId, e] of Object.entries(edicoes ?? {})) {
      const saldo = lerNumeroCampo(e.saldo);
      if (saldo == null) { setErro(`${e.nome}: informe o disponível.`); return; }
      const custoMudou = e.custo !== e.custoVisto;
      if (custoMudou && e.custo == null) { setErro(`${e.nome}: informe o custo médio.`); return; }
      if (saldo === e.visto && !custoMudou) continue;
      envio.push({ produtoId, visto: e.visto, ...(saldo !== e.visto && { saldo }), ...(custoMudou && { custo: e.custo! }) });
    }
    if (!envio.length) { fechar(); toast("Nenhum valor mudou.", "info"); return; }
    setSalvando(true); setErro(null);
    try {
      const r = await fetch("/api/estoque/edicao-lote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ localId, itens: envio }) });
      if (!r.ok) { setErro((await r.json().catch(() => ({}))).erro ?? "Não foi possível salvar. Tente de novo."); return; }
      fechar(); limpar(); router.refresh();
      toast(envio.length === 1 ? "1 produto atualizado." : `${envio.length} produtos atualizados.`);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return {
    ativa: !!edicoes, quantos: Object.keys(edicoes ?? {}).length, salvando, erro, comecar, cancelar: fechar, salvar,
    /** O campo da linha em edição; null = a linha mostra o valor */
    campoSaldo: (id: string, className?: string) => {
      const e = edicoes?.[id];
      return e ? (
        <Input inputMode="decimal" autoComplete="off" aria-label={`Disponível de ${e.nome}`} className={cn(PLANILHA.numero, "h-8 px-2 text-right", className)}
          value={e.saldo} onChange={(ev) => mudar(id, { saldo: ev.target.value })} data-editar-saldo={id} />
      ) : null;
    },
    campoCusto: (id: string, className?: string) => {
      const e = edicoes?.[id];
      return e ? <InputDinheiro semPrefixo aria-label={`Custo médio de ${e.nome}`} className={cn("h-8 px-2", className)} valor={e.custo} onChange={(custo) => mudar(id, { custo })} data-editar-custo={id} /> : null;
    },
  };
}
export type EditarNaLista = ReturnType<typeof useEditarNaLista>;

/** Salvar e Cancelar no lugar da barra de seleção, enquanto a lista está em edição */
export function BarraEdicao({ edicao, aviso, celular }: { edicao: EditarNaLista; aviso?: string | null; celular?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm" data-barra-edicao={celular ? "celular" : ""}>
      <span className="text-ink whitespace-nowrap">{edicao.quantos === 1 ? "Editando 1 produto" : `Editando ${edicao.quantos} produtos`}</span>
      <button type="button" className="btn-primary h-8 py-0" onClick={edicao.salvar} disabled={edicao.salvando} data-salvar-edicao>{edicao.salvando ? "Salvando…" : "Salvar"}</button>
      <button type="button" className="btn-secondary h-8 py-0" onClick={edicao.cancelar} disabled={edicao.salvando} data-cancelar-edicao>Cancelar</button>
      {aviso && <span className="text-xs text-ink-muted" data-aviso-edicao>{aviso}</span>}
      {edicao.erro && <p role="alert" className="basis-full text-sm font-medium text-atrasado-texto" data-erro-edicao>{edicao.erro}</p>}
    </div>
  );
}
