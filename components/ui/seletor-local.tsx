"use client";

import { Select } from "@/components/ui/select";
import { BuscaSelect } from "@/components/ui/busca-select";
import { nomeComSituacao } from "@/lib/cadastros/manter";
import { LOCAIS_SEM_BUSCA, enderecoDoLocal, outrosTermosDoLocal, type LocalParaBuscar } from "@/lib/locais/busca";

/**
 * Escolher um local do cliente. Poucos locais: a lista simples de sempre; mais de 6: o mesmo seletor com pesquisa pelo
 * nome, endereço, bairro, cidade, CEP ou CNPJ. `vazio`: a primeira opção, sem local escolhido.
 */
export function SeletorLocal({ value, onChange, locais, vazio, disabled, rotulo = "Local", atributos }: {
  value: string; onChange: (id: string) => void; locais: readonly LocalParaBuscar[]; vazio: string; disabled?: boolean; rotulo?: string;
  atributos?: Record<string, string | undefined>;
}) {
  const rotuloDe = (u: LocalParaBuscar) => { const e = enderecoDoLocal(u); return `${nomeComSituacao(u)}${e ? ` — ${e}` : ""}`; };
  // O local gravado que não veio na lista (ainda carregando, ou de antes)
  const atual = value && !locais.some((u) => u.id === value) ? [{ value, label: "Unidade atual" }] : [];
  if (locais.length <= LOCAIS_SEM_BUSCA) {
    return (
      <Select value={value} onChange={(e) => onChange(e.target.value)} placeholder={vazio} disabled={disabled} aria-label={rotulo} {...atributos}>
        {atual.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        {locais.map((u) => <option key={u.id} value={u.id}>{rotuloDe(u)}</option>)}
      </Select>
    );
  }
  return (
    <BuscaSelect value={value} onChange={onChange} placeholder={vazio} disabled={disabled} rotulo={rotulo} atributos={atributos}
      options={[...atual, ...locais.map((u) => ({ value: u.id, label: rotuloDe(u), busca: outrosTermosDoLocal(u), titulo: rotuloDe(u) }))]} />
  );
}
