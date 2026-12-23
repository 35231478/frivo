"use client";

import { useEffect, useState } from "react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { CampoCadastro } from "@/components/cadastros/campo-cadastro";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { plural } from "@/lib/texto/plural";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { EDICAO_VAZIA, edicaoTemAlgo, type EdicaoEmLote } from "@/lib/financeiro/conciliacao-selecao";

/**
 * Editar em lote da conciliação, como no Conta Azul: a gaveta "Editar N selecionados" com Descrição, Categoria, Cliente
 * ou Fornecedor e Centro de custo. Aplicar preenche as linhas de lançamento novo (nada grava aqui: o Conciliar grava).
 * Com entradas e saídas juntas, a categoria e a pessoa são de cada lado. O campo vazio não muda nada.
 */
export function EditarEmLote({ aberto, entradas, saidas, comPar, categorias, centros, onFechar, onAplicar }: {
  aberto: boolean;
  /** Quantas linhas de lançamento novo, de cada lado, recebem os campos */
  entradas: number; saidas: number;
  /** Quantas selecionadas têm lançamento encontrado: ficam como estão */
  comPar: number;
  categorias: ItemCadastro[]; centros: ItemCadastro[];
  onFechar: () => void;
  onAplicar: (e: EdicaoEmLote) => void;
}) {
  const [e, setE] = useState<EdicaoEmLote>(EDICAO_VAZIA);
  useEffect(() => { if (aberto) setE(EDICAO_VAZIA); }, [aberto]);
  const n = entradas + saidas;
  const lados = [
    { chave: "entrada" as const, n: entradas, titulo: "Recebimentos", tipo: "RECEITA" as const },
    { chave: "saida" as const, n: saidas, titulo: "Pagamentos", tipo: "DESPESA" as const },
  ].filter((l) => l.n > 0);
  const doLado = (chave: "entrada" | "saida", m: Partial<EdicaoEmLote["entrada"]>) => setE((x) => ({ ...x, [chave]: { ...x[chave], ...m } }));
  const rotulo = "block text-sm font-medium text-ink mb-1";
  return (
    <Drawer aberto={aberto} onFechar={onFechar} tamanho="pequena" titulo={n === 1 ? "Editar 1 selecionado" : `Editar ${n} selecionados`}
      rodape={<>
        <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
        <Button onClick={() => onAplicar(e)} disabled={!edicaoTemAlgo(e)} data-aplicar-lote>Aplicar ({n})</Button>
      </>}>
      <div className="space-y-4" data-editar-lote>
        <label className="block">
          <span className={rotulo}>Descrição</span>
          <input value={e.descricao} onChange={(ev) => setE((x) => ({ ...x, descricao: ev.target.value }))} maxLength={300} placeholder="Não mudar" data-lote-descricao
            className="w-full h-10 px-3 rounded-lg border border-surface-border bg-white text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary-500" />
        </label>
        {lados.map((l) => (
          <fieldset key={l.chave} className="space-y-4" data-lote-lado={l.chave}>
            {lados.length > 1 && <legend className="mb-3 w-full border-b border-surface-linha pb-2 text-sm font-semibold text-ink">{l.titulo} ({l.n})</legend>}
            <div>
              <span className={rotulo}>Categoria</span>
              <SeletorCategoria tipo={l.tipo} valor={e[l.chave].categoriaId} onChange={(v) => doLado(l.chave, { categoriaId: v })} itens={categorias} vazio="Não mudar" nome={`lote-categoria-${l.chave}`} />
            </div>
            <div>
              <span className={rotulo}>{l.chave === "entrada" ? "Cliente" : "Fornecedor"}</span>
              {l.chave === "entrada"
                ? <ClienteCombobox value={e.entrada.contraparteId} onChange={(v) => doLado("entrada", { contraparteId: v })} />
                : <CampoCadastro papel="fornecedor" value={e.saida.contraparteId} onChange={(v) => doLado("saida", { contraparteId: v })} placeholder="Não mudar" nome="lote-fornecedor" />}
            </div>
          </fieldset>
        ))}
        <div>
          <span className={rotulo}>Centro de custo</span>
          <SeletorCadastro entidade="centros-custo" valor={e.centroCustoId} itens={centros} vazio="Não mudar" onChange={(v) => setE((x) => ({ ...x, centroCustoId: v }))} nome="lote-centro" />
        </div>
        {comPar > 0 && <p className="text-xs text-ink-muted" data-lote-com-par>{plural(comPar, "selecionado já tem", "selecionados já têm")} lançamento encontrado e não {comPar === 1 ? "muda" : "mudam"}.</p>}
      </div>
    </Drawer>
  );
}
