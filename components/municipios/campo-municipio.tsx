"use client";

import { useEffect, useMemo, useState } from "react";
import { BuscaSelect, type OpcaoBusca } from "@/components/ui/busca-select";
import { Input } from "@/components/ui/input";
import { normalizarNome } from "@/lib/nfse/municipio";
import { ufDaBusca } from "@/lib/municipios/municipios";

interface MunicipioLista { codigoIbge: string; nome: string; uf: string }

const municipioValido = (m: unknown): m is MunicipioLista => {
  const x = m as Partial<MunicipioLista> | null;
  return !!x && typeof x.codigoIbge === "string" && typeof x.nome === "string" && typeof x.uf === "string";
};

/** A lista nacional, uma vez por página (o navegador ainda guarda a resposta por um dia) */
let listaNacional: Promise<MunicipioLista[]> | null = null;
function carregarLista(): Promise<MunicipioLista[]> {
  listaNacional ??= fetch("/api/municipios")
    .then((r) => (r.ok ? r.json() : []))
    .then((l: unknown) => (Array.isArray(l) ? (l as MunicipioLista[]).filter(municipioValido) : []))
    .catch(() => [])
    .then((l) => { if (!l.length) listaNacional = null; return l; }); // vazia (sem rede, erro no servidor): tenta de novo depois
  return listaNacional;
}

/** Só para os testes: esquece a lista guardada */
export const _esquecerListaMunicipios = () => { listaNacional = null; };

const FORA = "__fora_da_lista";

/**
 * O CAMPO DE CIDADE de todo endereço (empresa, cliente, local) e da regra de ISS: busca na lista nacional de
 * municípios do IBGE. Com a UF escolhida, só as cidades dela; sem UF, todas ("Campinas/SP"), e escolher preenche a UF
 * também. O código IBGE é gravado pelo servidor a partir da cidade e da UF (lib/municipios/municipios-server.ts).
 * Cidade gravada antes da lista, com outra grafia, aparece marcada "fora da lista" até a pessoa escolher.
 * Sem a lista (sem rede, erro no servidor), o campo volta a ser o texto livre de antes.
 */
export function CampoMunicipio({ cidade: cidadeRecebida, uf: ufRecebida, onChange, nome = "cidade", id, atributos }: {
  cidade: string | null | undefined;
  uf: string | null | undefined;
  onChange: (v: { cidade: string; uf: string }) => void;
  nome?: string;
  id?: string;
  atributos?: Record<string, string | boolean | undefined>;
}) {
  const cidade = cidadeRecebida ?? "";
  const uf = ufRecebida ?? "";
  const [lista, setLista] = useState<MunicipioLista[] | null>(null);
  useEffect(() => { let vivo = true; carregarLista().then((l) => { if (vivo) setLista(l); }); return () => { vivo = false; }; }, []);

  const ufFiltro = ufDaBusca(uf);
  const { opcoes, valor } = useMemo(() => {
    const daUf = (lista ?? []).filter((m) => !ufFiltro || m.uf === ufFiltro);
    const ops: OpcaoBusca[] = daUf.map((m) => ({
      value: m.codigoIbge, label: ufFiltro ? m.nome : `${m.nome}/${m.uf}`, atributos: { "data-municipio": m.codigoIbge },
    }));
    const n = normalizarNome(cidade);
    if (!n) return { opcoes: ops, valor: "" };
    const atual = daUf.find((m) => normalizarNome(m.nome) === n);
    if (atual) return { opcoes: ops, valor: atual.codigoIbge };
    // A cidade gravada não está na lista da UF: aparece como está, marcada, até a pessoa escolher
    return { opcoes: [{ value: FORA, label: `${cidade} (fora da lista do IBGE)`, inativo: true }, ...ops], valor: FORA };
  }, [lista, ufFiltro, cidade]);

  // Sem a lista: o texto livre de antes (nada trava)
  if (!lista || lista.length === 0) {
    return <Input id={id} name={nome} aria-label="Cidade" value={cidade} onChange={(e) => onChange({ cidade: e.target.value, uf })} caixa="cidade" maxLength={80} {...atributos} />;
  }

  return (
    <BuscaSelect
      id={id} nome={nome} value={valor} options={opcoes} rotulo="Cidade"
      placeholder={ufFiltro ? "Pesquisar a cidade…" : "Pesquisar a cidade (todas as UFs)…"}
      atributos={{ "data-campo-municipio": true, ...atributos }}
      onChange={(codigo) => {
        if (!codigo) return onChange({ cidade: "", uf });
        if (codigo === FORA) return;
        const m = lista.find((x) => x.codigoIbge === codigo);
        if (m) onChange({ cidade: m.nome, uf: m.uf });
      }}
    />
  );
}
