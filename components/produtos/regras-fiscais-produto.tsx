"use client";

import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { FormularioCadastro, GrupoDuasColunas, type GrupoFormProps, type ItemCadastroTela } from "@/components/cadastros/cadastro-padrao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { Button } from "@/components/ui/button";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";
import { CADASTROS } from "@/lib/cadastros/registro";
import { especificidade, formatarNcm, regraServe, type RegraFiscal } from "@/lib/nfe/fiscal-produto";

type Regra = RegraFiscal & ItemCadastroTela;
const DEF = CADASTROS["regras-fiscais"];
const so = (v: string | undefined) => (v ?? "").replace(/\D/g, "");
const valePara = (r: Regra) => (r.produtoId ? "Este produto" : r.ncm ? `NCM ${r.ncm.length === 8 ? formatarNcm(r.ncm) : `${r.ncm}…`}` : "Todos os produtos");
const nomeDe = (v: unknown) => (v && typeof v === "object" ? String((v as { nome?: string }).nome ?? "") : "");

/** As regras que alcançam o produto, da que vale primeiro para a última (a mesma ordem da emissão) */
export const regrasDoProduto = <R extends RegraFiscal>(regras: R[], produto: { id: string; nome: string; ncm: string }): R[] =>
  regras.filter((r) => regraServe(r, produto, r.naturezaId ?? ""))
    .sort((a, b) => b.prioridade - a.prioridade || especificidade(b) - especificidade(a) || a.nome.localeCompare(b.nome, "pt-BR"));

/**
 * Dados fiscais do produto: NCM, tipo, CEST, origem e, embaixo, as regras fiscais que valem para ele (deste produto, do NCM
 * e gerais). As mesmas regras de Configurações › NF-e de produto, criadas e editadas aqui.
 */
export function DadosFiscaisDoProdutoSecao(props: GrupoFormProps) {
  const { item, valores, campos, bloqueado } = props;
  const { pode } = usePermissoes();
  const podeCriar = pode("financeiro", "fiscal") && !campos.some(bloqueado);
  const [regras, setRegras] = useState<Regra[] | null>(null);
  const [erro, setErro] = useState(false);
  const [editando, setEditando] = useState<Regra | "novo" | null>(null);
  const [inicio, setInicio] = useState<Record<string, string>>({});
  const carregar = useCallback(async () => {
    try {
      const r = await fetch("/api/cadastros/regras-fiscais", { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (r.ok && Array.isArray(d)) { setRegras(d as Regra[]); setErro(false); } else setErro(true);
    } catch { setErro(true); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  const ncm = so(valores.ncm);
  const produto = { id: item?.id ?? "", nome: valores.nome ?? "", ncm };
  const lista = regrasDoProduto(regras ?? [], produto);
  const nova = (v: Record<string, string>) => { setInicio(v); setEditando("novo"); };

  return (
    <div className="space-y-4">
      <GrupoDuasColunas {...props} />
      <div className="pt-3 border-t border-surface-border" data-regras-do-produto>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <p className="text-sm font-medium text-ink">Regras fiscais</p>
          {podeCriar && (
            <div className="flex flex-wrap gap-2">
              {item && <Button type="button" variant="outline" size="sm" onClick={() => nova({ nome: String(item.nome).slice(0, 80), produtoId: item.id })} data-nova-regra="produto"><Plus className="w-4 h-4" aria-hidden /> Regra do produto</Button>}
              <Button type="button" variant="outline" size="sm" disabled={ncm.length < 2 || ncm.length > 8} onClick={() => nova({ nome: `NCM ${formatarNcm(ncm)}`, ncm: formatarNcm(ncm) })} data-nova-regra="ncm"><Plus className="w-4 h-4" aria-hidden /> Regra do NCM</Button>
            </div>
          )}
        </div>
        {erro ? <ErroAoCarregar compacto oque="as regras fiscais" onTentar={() => void carregar()} />
          : !regras ? <p className="text-sm text-ink-muted">Carregando…</p>
          : !lista.length ? <PrimeiraVez compacto frase="Nenhuma regra fiscal alcança este produto." texto="Sem regra, a NF-e não é emitida." />
          : (
            <ul className="border border-surface-border rounded-lg divide-y divide-surface-linha bg-white">
              {lista.map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-3 py-2" data-regra={r.id}>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink truncate">{r.nome}</p>
                    <p className="text-xs text-ink-muted">{valePara(r)} · {nomeDe(r.natureza) || "Todas as naturezas"} · CSOSN {r.csosn}{r.cfop ? ` · CFOP ${r.cfop}` : ""}</p>
                  </div>
                  {podeCriar && <button type="button" onClick={() => setEditando(r)} className="p-2 text-ink-muted hover:text-ink" aria-label={`Editar a regra ${r.nome}`}><Pencil className="w-4 h-4" aria-hidden /></button>}
                </li>
              ))}
            </ul>
          )}
      </div>
      <FormularioCadastro def={DEF} titulo="Regra fiscal" editando={editando} valoresNovo={inicio} onFechar={() => setEditando(null)} onSalvo={() => { setEditando(null); void carregar(); }} />
    </div>
  );
}
