"use client";

import { useEffect, useMemo, useState } from "react";
import { BuscaSelect, type OpcaoBusca } from "@/components/ui/busca-select";
import { Input } from "@/components/ui/input";
import { formatarCnae, normalizarCnae } from "@/lib/nfse/servico";

type Atividade = { codigo: string; descricao: string };
const valida = (a: unknown): a is Atividade => !!a && typeof (a as Atividade).codigo === "string" && typeof (a as Atividade).descricao === "string";

/** A lista, uma vez por página (o navegador guarda a resposta por um dia) */
let guardada: Promise<Atividade[]> | null = null;
function carregar(): Promise<Atividade[]> {
  guardada ??= fetch("/api/cnaes")
    .then((r) => (r.ok ? r.json() : []))
    .then((l: unknown) => (Array.isArray(l) ? l.filter(valida) : []))
    .catch(() => [])
    .then((l) => { if (!l.length) guardada = null; return l; });
  return guardada;
}
/** Só para os testes: esquece a lista guardada */
export const _esquecerCnaes = () => { guardada = null; };

/**
 * CNAE com busca por código ou por nome da atividade (como no Conta Azul). O código gravado que não está na lista
 * continua aparecendo como está. Sem a lista (sem rede), o campo volta a ser o texto de antes.
 */
export function CampoCnae({ id, value, onChange, disabled }: { /** Vem do FormField: liga o rótulo ao campo */ id?: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const [lista, setLista] = useState<Atividade[] | null>(null);
  useEffect(() => { let vivo = true; void carregar().then((l) => { if (vivo) setLista(l); }); return () => { vivo = false; }; }, []);
  const codigo = normalizarCnae(value).cnae ?? "";
  const opcoes = useMemo<OpcaoBusca[]>(() => {
    // O código aparece com a máscara e também se acha só pelos números
    const ops = (lista ?? []).map((a) => ({ value: a.codigo, label: `${formatarCnae(a.codigo)} ${a.descricao}`, busca: a.codigo }));
    return value && !ops.some((o) => o.value === codigo) ? [{ value: codigo || value, label: value, inativo: true, busca: codigo }, ...ops] : ops;
  }, [lista, value, codigo]);

  if (!lista?.length || disabled) {
    const nome = lista?.find((a) => a.codigo === codigo)?.descricao;
    return (
      <>
        <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} maxLength={12} inputMode="numeric" placeholder="Ex.: 4322-3/02" data-campo="cnae-principal" />
        {nome && <p className="mt-1 text-xs text-ink-muted">{nome}</p>}
      </>
    );
  }
  return (
    <BuscaSelect id={id} nome="cnaePrincipal" rotulo="CNAE principal" value={codigo || value} options={opcoes} placeholder="Pesquisar por código ou atividade…"
      atributos={{ "data-campo": "cnae-principal" }} onChange={(v) => onChange(formatarCnae(v))} />
  );
}
