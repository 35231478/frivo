"use client";

import { Plus, Trash2 } from "lucide-react";
import type { ItemTabela } from "@/components/orcamento/itens-tabela";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { itensDeLocalFora, locaisSemItem } from "@/lib/contratos/itens-do-local";
import { formatarMoeda } from "@/lib/utils";

/**
 * Embaixo dos locais do contrato: o item do local que saiu e continua na cobrança, e o local que entrou sem item. Um
 * clique acerta a lista de itens ali mesmo; o valor de cada cobrança acompanha. Quem não quiser mexer, só salva.
 */
export function ItensDosLocais({ itens, locais, noContrato, onChange }: {
  itens: ItemTabela[]; locais: { id: string; nome: string }[]; noContrato: string[]; onChange: (itens: ItemTabela[]) => void;
}) {
  const fora = itensDeLocalFora(itens, locais, noContrato), sem = locaisSemItem(itens, locais, noContrato);
  if (!fora.length && !sem.length) return null;
  const total = (i: ItemTabela) => i.valorTotal ?? i.quantidade * i.valorUnitario;
  const caixa = "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto";

  function adicionar() {
    onChange([...itens, ...sem.map((s) => {
      const modelo = itens.find((i) => i.id === s.modeloId)!;
      return { id: crypto.randomUUID(), catalogoId: modelo.catalogoId ?? null, descricao: s.descricao, quantidade: s.quantidade, valorUnitario: s.valor ?? 0 };
    })]);
  }

  return (
    <div className="space-y-2" data-itens-dos-locais>
      {fora.length > 0 && (
        <div className={caixa} data-itens-de-local-fora={fora.length}>
          <p className="min-w-0">
            {fora.length === 1
              ? <>O item <strong>{fora[0].item.descricao}</strong> ({formatarMoeda(total(fora[0].item))}) continua na cobrança.</>
              : <>{fora.length} itens de locais que saíram ({formatarMoeda(fora.reduce((s, f) => s + total(f.item), 0))}) continuam na cobrança.</>}
          </p>
          <Button type="button" size="sm" variant="secondary" onClick={() => onChange(itens.filter((i) => !fora.some((f) => f.item.id === i.id)))} data-excluir-itens-do-local>
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> {fora.length === 1 ? "Excluir o item" : `Excluir os ${fora.length} itens`}
          </Button>
        </div>
      )}
      {sem.length > 0 && (
        <div className={caixa} data-locais-sem-item={sem.length}>
          <p className="flex min-w-0 items-center gap-1.5">
            <span className="min-w-0">{sem.length === 1 ? `${sem[0].local.nome} não tem item: entra sem cobrança.` : `${sem.length} locais não têm item: entram sem cobrança.`}</span>
            <Dica rotulo="Item do local" texto="Os outros locais têm um item cada. O item novo copia a descrição, o serviço e o valor deles; com valores diferentes, digite o valor." />
          </p>
          <Button type="button" size="sm" variant="secondary" onClick={adicionar} data-adicionar-itens-do-local>
            <Plus className="h-3.5 w-3.5" aria-hidden /> {sem.length === 1 ? "Adicionar o item" : `Adicionar os ${sem.length} itens`}{sem[0].valor != null ? ` (${formatarMoeda(sem[0].valor * sem[0].quantidade)}${sem.length > 1 ? " cada" : ""})` : ""}
          </Button>
        </div>
      )}
    </div>
  );
}
