"use client";

import { numeroDigitado } from "@/lib/forms/erros";
import { useEffect, useState } from "react";
import { Check, Package, Pencil, Plus, Trash2 } from "lucide-react";
import type { GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { semKits } from "@/lib/produtos/formato";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { qtd } from "@/lib/estoque/composicao";
import { formatarQtd } from "@/lib/estoque/regras";
import { POR_MATERIAL, ROTULO_POR, porDaLinha, previaMaterial, type PorMaterial } from "@/lib/materiais/regras";
import { MSG_FAIXA_INVALIDA, faixaValida, textoDaFaixa } from "@/lib/tecnico/material-padrao";
import { cn } from "@/lib/utils";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";

type ProdutoLista = ItemCadastro & { unidade?: string; ativo?: boolean };
interface LinhaEdit { _id: string; produtoId: string; por: PorMaterial; quantidade: string; capacidadeMin: string; capacidadeMax: string }
const uid = () => Math.random().toString(36).slice(2);
const lerCap = (v: string) => { const s = v.trim().replace(/\./g, ""); return s ? Number(s) : null; };
const lerQtd = (v: string) => numeroDigitado(v) ?? NaN;
const mostrarCap = (n: unknown) => (n == null ? "" : String(n));

/** Linhas gravadas (GET /api/cadastros/servicos/[id] › materiaisEquipamento) → edição */
const paraEdicao = (linhas: unknown): LinhaEdit[] =>
  (Array.isArray(linhas) ? linhas : []).map((m: { produtoId: string; quantidade: unknown; por?: string | null; capacidadeMinBtuh?: number | null; capacidadeMaxBtuh?: number | null }) => ({
    _id: uid(), produtoId: m.produtoId, por: porDaLinha(m.por), quantidade: String(qtd(m.quantidade)).replace(".", ","),
    capacidadeMin: mostrarCap(m.capacidadeMinBtuh), capacidadeMax: mostrarCap(m.capacidadeMaxBtuh),
  }));
/** Edição → o que vai no corpo (campo `materiaisEquipamento`, como JSON). Por OS vai sem faixa */
const paraCorpo = (linhas: LinhaEdit[]) => linhas.map((l) => ({
  produtoId: l.produtoId, quantidade: l.quantidade, por: l.por,
  capacidadeMin: l.por === "OS" ? null : l.capacidadeMin.trim() || null, capacidadeMax: l.por === "OS" ? null : l.capacidadeMax.trim() || null,
}));

/** O erro da linha (null = linha boa) */
function erroDaLinha(l: LinhaEdit): { texto: string; faixa: boolean } | null {
  if (l.por === "EQUIPAMENTO") {
    const min = lerCap(l.capacidadeMin); const max = lerCap(l.capacidadeMax);
    if ((min != null && !Number.isInteger(min)) || (max != null && !Number.isInteger(max))) return { texto: "Capacidade em BTU/h, sem casas decimais (ex.: 12000).", faixa: true };
    if (!faixaValida(min, max)) return { texto: MSG_FAIXA_INVALIDA, faixa: true };
  }
  const q = lerQtd(l.quantidade);
  if (!Number.isFinite(q) || q <= 0) return { texto: "Quantidade maior que zero.", faixa: false };
  if (!l.produtoId) return { texto: "Escolha o produto.", faixa: false };
  return null;
}

/**
 * Leva campo (item 16) e A17: o material do campo no cadastro do serviço, de qualquer produto do cadastro. Cada linha
 * é "Por OS" (quantidade fixa, uma vez por OS) ou "Por equipamento" (quantidade para cada equipamento atendido, com a
 * faixa de capacidade opcional). A linha fechada mostra o resumo e a prévia ("Para 10 equipamentos de 30.000 BTU/h:
 * 5 L"), com Editar e Excluir. Diferente dos "Materiais padrão" (composição por unidade do serviço, do orçamento e da OS).
 */
export function SecaoMaterialEquipamento({ campos, mudar, item, copiaDe }: GrupoFormProps) {
  const campo = campos[0];
  const [linhas, setLinhas] = useState<LinhaEdit[]>([]);
  const [aberta, setAberta] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(!!(item ?? copiaDe));
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const produtos = useCadastro<ProdutoLista>("produtos");

  useEffect(() => {
    const base = item ?? copiaDe;
    if (!base) return;
    let vivo = true;
    fetch(`/api/cadastros/servicos/${base.id}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => null); if (!vivo) return; if (r.ok && d) { const l = paraEdicao(d.materiaisEquipamento); setLinhas(l); if (!item && l.length) mudar(campo.key, JSON.stringify(paraCorpo(l))); } else setErro(d?.erro ?? "Não foi possível carregar o material do campo. Tente de novo."); })
      .catch(() => { if (vivo) setErro("Sem conexão: o material do campo não foi carregado. Tente de novo."); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, copiaDe, tentativa]);

  const atualizar = (novas: LinhaEdit[]) => { setLinhas(novas); mudar(campo.key, JSON.stringify(paraCorpo(novas))); };
  const patch = (id: string, p: Partial<LinhaEdit>) => atualizar(linhas.map((l) => (l._id === id ? { ...l, ...p } : l)));
  const excluir = (id: string) => { atualizar(linhas.filter((x) => x._id !== id)); if (aberta === id) setAberta(null); };
  const adicionar = () => { const nova: LinhaEdit = { _id: uid(), produtoId: "", por: "EQUIPAMENTO", quantidade: "1", capacidadeMin: "", capacidadeMax: "" }; atualizar([...linhas, nova]); setAberta(nova._id); };
  const travado = carregando || !!erro;

  return (
    <div className="space-y-3" data-secao-material-equipamento data-linhas={linhas.length}>
      {erro && <ErroAoCarregar compacto oque="o material do campo" texto="Esta lista não será alterada ao salvar." onTentar={() => { setErro(""); setCarregando(true); setTentativa((n) => n + 1); }} />}
      {carregando && <p className="text-sm text-ink-subtle">Carregando…</p>}
      {!carregando && !erro && linhas.length === 0 && (
        <PrimeiraVez compacto frase="Nenhum material do campo." data-sem-material-equipamento />
      )}
      <div className="space-y-2">
        {linhas.map((l) => {
          const produto = produtos.itens.find((p) => p.id === l.produtoId) ?? null;
          const unidade = produto?.unidade ?? "un";
          const problema = erroDaLinha(l);
          const min = lerCap(l.capacidadeMin); const max = lerCap(l.capacidadeMax);
          const previa = problema ? null : previaMaterial({ por: l.por, quantidade: lerQtd(l.quantidade), unidade, capacidadeMin: min, capacidadeMax: max });
          const editando = aberta === l._id;
          const nome = produto?.nome ?? "material";
          return (
            <div key={l._id} className="border border-surface-border rounded-lg p-3 bg-white" data-linha-material-equipamento data-por={l.por} data-editando={editando || undefined}>
              {editando ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-end">
                    <FormField label="Produto" required>
                      <SeletorCadastro entidade="produtos" itens={produtos.itens} filtrar={semKits} valor={l.produtoId} onChange={(v) => patch(l._id, { produtoId: v })} nome="produtoId" disabled={travado} />
                    </FormField>
                    <div role="radiogroup" aria-label="Quantidade por" className="inline-flex rounded-lg border border-surface-border p-0.5 bg-surface-alt h-10 self-end">
                      {POR_MATERIAL.map((p) => (
                        <button key={p} type="button" role="radio" aria-checked={l.por === p} disabled={travado} data-por-opcao={p}
                          onClick={() => patch(l._id, { por: p, ...(p === "OS" ? { capacidadeMin: "", capacidadeMax: "" } : {}) })}
                          className={cn("px-3 text-sm rounded-md transition-colors", l.por === p ? "bg-white text-primary-700 shadow-sm font-medium" : "text-ink-muted hover:text-ink")}>
                          {ROTULO_POR[p]}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className={cn("grid grid-cols-1 gap-2 items-end", l.por === "EQUIPAMENTO" ? "sm:grid-cols-[140px_140px_140px]" : "sm:grid-cols-[140px]")}>
                    <FormField label={`${l.por === "OS" ? "Por OS" : "Por equipamento"} (${unidade})`} required>
                      <Input type="text" inputMode="decimal" value={l.quantidade} onChange={(e) => patch(l._id, { quantidade: e.target.value })} disabled={travado} data-quantidade-material-equipamento />
                    </FormField>
                    {l.por === "EQUIPAMENTO" && (
                      <>
                        <FormField label="De (BTU/h)">
                          <Input type="text" inputMode="numeric" placeholder="Qualquer" value={l.capacidadeMin} onChange={(e) => patch(l._id, { capacidadeMin: e.target.value })} disabled={travado} data-capacidade-min />
                        </FormField>
                        <FormField label="Até (BTU/h)">
                          <Input type="text" inputMode="numeric" placeholder="Qualquer" value={l.capacidadeMax} onChange={(e) => patch(l._id, { capacidadeMax: e.target.value })} disabled={travado} data-capacidade-max />
                        </FormField>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 text-ink-subtle shrink-0"><Package className="w-4 h-4" /></span>
                  <div className="flex-1 min-w-0">
                    <p className="flex items-center gap-2 min-w-0 text-sm text-ink font-medium" data-resumo-material>
                      <span className="truncate">{produto?.nome ?? "Produto não escolhido"}</span>
                      <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold bg-surface-alt text-ink-muted px-1.5 py-0.5 rounded" data-rotulo-por>{ROTULO_POR[l.por]}</span>
                    </p>
                    <p className="text-xs text-ink-muted">
                      {Number.isFinite(lerQtd(l.quantidade)) ? `${formatarQtd(lerQtd(l.quantidade))} ${unidade}` : l.quantidade}
                      {l.por === "EQUIPAMENTO" && !problema?.faixa && (min != null || max != null) ? ` · ${textoDaFaixa(min, max)}` : ""}
                    </p>
                  </div>
                  <button type="button" disabled={travado} onClick={() => setAberta(l._id)} className="p-1.5 text-ink-muted hover:text-primary-700 disabled:opacity-50 shrink-0"
                    aria-label={`Editar ${nome}`} data-acao="editar-material-equipamento"><Pencil className="w-3.5 h-3.5" /></button>
                  <button type="button" disabled={travado} onClick={() => excluir(l._id)} className="p-1.5 text-ink-muted hover:text-atrasado disabled:opacity-50 shrink-0"
                    aria-label={`Excluir ${nome}`} data-acao="excluir-material-equipamento"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              )}
              {previa && <p className="mt-2 text-xs text-ink-muted bg-surface-alt rounded px-2 py-1" data-previa-material>{previa}</p>}
              {problema && (
                <p role="alert" className="mt-2 text-xs text-atrasado-texto" data-faixa-capacidade={problema.faixa || undefined} data-erro-material>{problema.texto}</p>
              )}
              {produto?.ativo === false && <span className="mt-1 inline-block text-[10px] font-semibold bg-atencao-claro text-atencao-texto px-1.5 py-0.5 rounded">produto inativo: o app não sugere</span>}
              {editando && (
                <div className="mt-2 flex justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" disabled={travado} onClick={() => excluir(l._id)} data-acao="excluir-material-equipamento"><Trash2 className="w-4 h-4" /> Excluir</Button>
                  <Button type="button" variant="outline" size="sm" disabled={travado} onClick={() => setAberta(null)} data-acao="fechar-material-equipamento"><Check className="w-4 h-4" /> Pronto</Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={travado} onClick={adicionar} data-acao="add-material-equipamento">
          <Plus className="w-4 h-4" /> Material
        </Button>
        <Dica rotulo={campo.label} texto={campo.ajuda ?? ""} />
      </div>
    </div>
  );
}
