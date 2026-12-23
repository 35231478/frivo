"use client";

import { useId, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { numeroDigitado } from "@/lib/forms/erros";
import { MAX_CONVERSOES } from "@/lib/produtos/conversao-compra";

interface Linha { _id: string; fornecedorId: string; unidade: string; fator: string }
interface Gravada { fornecedorId?: string | null; unidade: string; fator: unknown }

/** Siglas comuns nas notas dos fornecedores; vale qualquer outra, como vem na nota */
const SUGESTOES = [["cx", "Caixa"], ["pct", "Pacote"], ["rl", "Rolo"], ["br", "Barra"], ["fd", "Fardo"], ["kit", "Kit"], ["par", "Par"], ["gl", "Galão"], ["cil", "Cilindro"], ["m", "Metro"], ["kg", "Quilograma"], ["un", "Unidade"]] as const;

const uid = () => Math.random().toString(36).slice(2);
const daLista = (v: unknown): Linha[] => (Array.isArray(v) ? (v as Gravada[]) : []).map((c) => ({
  _id: uid(), fornecedorId: c.fornecedorId ?? "", unidade: c.unidade, fator: String(Number(c.fator)).replace(".", ","),
}));
const paraGravar = (ls: Linha[]) => ls.filter((l) => l.unidade.trim() || l.fator.trim() || l.fornecedorId)
  .map((l) => ({ fornecedorId: l.fornecedorId || null, unidade: l.unidade.trim(), fator: numeroDigitado(l.fator) ?? l.fator.trim() }));

/**
 * Conversão de unidade na compra (como no Conta Azul): fornecedor, unidade em que ele vende e quanto ela vale na unidade do
 * produto. A conferência da nota de compra já abre com esta quantidade. Grava junto com o produto (`conversoesCompra`).
 */
export function ConversaoNaCompraSecao({ item, copiaDe, valores, mudar, bloqueado, campos }: GrupoFormProps) {
  const somenteLeitura = campos.some(bloqueado);
  const [linhas, setLinhas] = useState<Linha[]>(() => daLista((item ?? copiaDe)?.conversoesCompra));
  const fornecedores = useCadastro("fornecedores");
  const un = valores.unidade || "un";
  const trocar = (ls: Linha[]) => { setLinhas(ls); mudar("conversoesCompra", JSON.stringify(paraGravar(ls))); };
  const patch = (id: string, p: Partial<Linha>) => trocar(linhas.map((l) => (l._id === id ? { ...l, ...p } : l)));
  const idLista = useId();

  return (
    <div className="space-y-3" data-secao-conversao>
      <datalist id={idLista}>{SUGESTOES.map(([v, r]) => <option key={v} value={v}>{r}</option>)}</datalist>
      {!linhas.length && <p className="text-sm text-ink-muted">Para produto comprado em uma unidade e estocado em outra.</p>}
      {linhas.map((l) => (
        <div key={l._id} className="border border-surface-border rounded-lg p-3 bg-white grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_170px_170px_auto] gap-x-3 gap-y-2 items-end" data-linha-conversao>
          <FormField label="Fornecedor" className="col-span-2 sm:col-span-1">
            <SeletorCadastro entidade="fornecedores" itens={fornecedores.itens} valor={l.fornecedorId} onChange={(v) => patch(l._id, { fornecedorId: v })} vazio="Qualquer fornecedor" disabled={somenteLeitura} />
          </FormField>
          <FormField label="Unidade da compra" required>
            <Input value={l.unidade} maxLength={20} list={idLista} autoComplete="off" onChange={(e) => patch(l._id, { unidade: e.target.value })} placeholder="Ex.: cx" disabled={somenteLeitura} data-unidade-compra />
          </FormField>
          <FormField label={`Quantidade em ${un}`} required>
            <Input inputMode="decimal" value={l.fator} onChange={(e) => patch(l._id, { fator: e.target.value })} placeholder="Ex.: 12" disabled={somenteLeitura} data-fator-compra />
          </FormField>
          {!somenteLeitura && (
            <button type="button" onClick={() => trocar(linhas.filter((x) => x._id !== l._id))} className="justify-self-end p-2.5 text-ink-muted hover:text-atrasado col-span-2 sm:col-span-1" aria-label={`Remover a conversão ${l.unidade || "sem unidade"}`}>
              <Trash2 className="w-4 h-4" aria-hidden />
            </button>
          )}
        </div>
      ))}
      {!somenteLeitura && linhas.length < MAX_CONVERSOES && (
        <Button type="button" variant="outline" size="sm" onClick={() => trocar([...linhas, { _id: uid(), fornecedorId: "", unidade: "", fator: "" }])} data-nova-conversao>
          <Plus className="w-4 h-4" aria-hidden /> Adicionar conversão
        </Button>
      )}
    </div>
  );
}
