"use client";

import { useEffect, useState } from "react";
import { Package, Plus, Trash2 } from "lucide-react";
import type { GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { qtd } from "@/lib/estoque/composicao";
import { MSG_FAIXA_INVALIDA, faixaValida } from "@/lib/tecnico/material-padrao";

type ProdutoLista = ItemCadastro & { unidade?: string; ativo?: boolean };
interface LinhaEdit { _id: string; produtoId: string; quantidade: string; capacidadeMin: string; capacidadeMax: string }
const uid = () => Math.random().toString(36).slice(2);
const lerCap = (v: string) => { const s = v.trim().replace(/\./g, ""); return s ? Number(s) : null; };
const mostrarCap = (n: unknown) => (n == null ? "" : String(n));

/** Linhas gravadas (GET /api/cadastros/servicos/[id] › materiaisEquipamento) → edição */
const paraEdicao = (linhas: unknown): LinhaEdit[] =>
  (Array.isArray(linhas) ? linhas : []).map((m: { produtoId: string; quantidade: unknown; capacidadeMinBtuh?: number | null; capacidadeMaxBtuh?: number | null }) => ({
    _id: uid(), produtoId: m.produtoId, quantidade: String(qtd(m.quantidade)).replace(".", ","), capacidadeMin: mostrarCap(m.capacidadeMinBtuh), capacidadeMax: mostrarCap(m.capacidadeMaxBtuh),
  }));
/** Edição → o que vai no corpo (campo `materiaisEquipamento`, como JSON) */
const paraCorpo = (linhas: LinhaEdit[]) => linhas.map((l) => ({
  produtoId: l.produtoId, quantidade: l.quantidade, capacidadeMin: l.capacidadeMin.trim() || null, capacidadeMax: l.capacidadeMax.trim() || null,
}));

/**
 * Leva campo (item 16) — "Material por equipamento (app)" no cadastro do serviço: produto do cadastro, a
 * quantidade POR EQUIPAMENTO e, se quiser, a faixa de capacidade (BTU/h) em que a linha vale (ex.: gás diferente
 * para 9.000–12.000 e para 18.000–24.000). Ao concluir a atividade sem material lançado, o app mostra a lista pronta.
 * Diferente dos "Materiais padrão" (composição por unidade do serviço, do orçamento e da OS). Vazio = o app não sugere.
 */
export function SecaoMaterialEquipamento({ campos, mudar, item }: GrupoFormProps) {
  const campo = campos[0];
  const [linhas, setLinhas] = useState<LinhaEdit[]>([]);
  const [carregando, setCarregando] = useState(!!item);
  const [erro, setErro] = useState("");
  const produtos = useCadastro<ProdutoLista>("produtos");

  useEffect(() => {
    if (!item) return;
    let vivo = true;
    fetch(`/api/cadastros/servicos/${item.id}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => null); if (!vivo) return; if (r.ok && d) setLinhas(paraEdicao(d.materiaisEquipamento)); else setErro(d?.erro ?? "Não foi possível carregar o material por equipamento."); })
      .catch(() => { if (vivo) setErro("Erro de conexão ao carregar o material por equipamento."); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [item]);

  const atualizar = (novas: LinhaEdit[]) => { setLinhas(novas); mudar(campo.key, JSON.stringify(paraCorpo(novas))); };
  const patch = (id: string, p: Partial<LinhaEdit>) => atualizar(linhas.map((l) => (l._id === id ? { ...l, ...p } : l)));
  const travado = carregando || !!erro;

  return (
    <div className="space-y-3" data-secao-material-equipamento data-linhas={linhas.length}>
      {erro && <p role="alert" className="text-sm bg-atrasado-claro border border-atrasado/20 text-atrasado-texto rounded-lg px-3 py-2">{erro} Esta lista não será alterada ao salvar.</p>}
      {carregando && <p className="text-sm text-ink-subtle">Carregando…</p>}
      {!carregando && !erro && linhas.length === 0 && (
        <p className="text-sm text-ink-subtle" data-sem-material-equipamento>Nenhum material por equipamento.</p>
      )}
      <div className="space-y-2">
        {linhas.map((l) => {
          const produto = produtos.itens.find((p) => p.id === l.produtoId) ?? null;
          const min = lerCap(l.capacidadeMin); const max = lerCap(l.capacidadeMax);
          const capInvalida = (min != null && !Number.isInteger(min)) || (max != null && !Number.isInteger(max));
          const faixaRuim = !capInvalida && !faixaValida(min, max);
          return (
            <div key={l._id} className="border border-surface-border rounded-lg p-3 bg-white" data-linha-material-equipamento>
              <div className="flex items-start gap-2">
                <span className="mt-8 text-ink-subtle shrink-0 hidden sm:block"><Package className="w-4 h-4" /></span>
                <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-[1fr_110px_120px_120px] gap-2 items-end">
                  <FormField label="Produto" required>
                    <SeletorCadastro entidade="produtos" itens={produtos.itens} valor={l.produtoId} onChange={(v) => patch(l._id, { produtoId: v })} nome="produtoId" disabled={travado} />
                  </FormField>
                  <FormField label={`Por equipamento${produto?.unidade ? ` (${produto.unidade})` : ""}`} required>
                    <Input type="text" inputMode="decimal" value={l.quantidade} onChange={(e) => patch(l._id, { quantidade: e.target.value })} disabled={travado} data-quantidade-material-equipamento />
                  </FormField>
                  <FormField label="De (BTU/h)">
                    <Input type="text" inputMode="numeric" placeholder="Qualquer" value={l.capacidadeMin} onChange={(e) => patch(l._id, { capacidadeMin: e.target.value })} disabled={travado} data-capacidade-min />
                  </FormField>
                  <FormField label="Até (BTU/h)">
                    <Input type="text" inputMode="numeric" placeholder="Qualquer" value={l.capacidadeMax} onChange={(e) => patch(l._id, { capacidadeMax: e.target.value })} disabled={travado} data-capacidade-max />
                  </FormField>
                </div>
                <button type="button" disabled={travado} onClick={() => atualizar(linhas.filter((x) => x._id !== l._id))} className="mt-8 p-1.5 text-ink-muted hover:text-atrasado disabled:opacity-50 shrink-0"
                  aria-label={`Tirar ${produto?.nome ?? "material"} do material por equipamento`}><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
              {/* Só o erro: a faixa já está nos campos ("Qualquer" = sem limite), sem frase de instrução */}
              {(capInvalida || faixaRuim) && (
                <p role="alert" className="mt-2 text-xs text-atrasado-texto" data-faixa-capacidade>
                  {capInvalida ? "Capacidade em BTU/h, sem casas decimais (ex.: 12000)." : MSG_FAIXA_INVALIDA}
                </p>
              )}
              {produto?.ativo === false && <span className="mt-1 inline-block text-[10px] font-semibold bg-atencao-claro text-atencao-texto px-1.5 py-0.5 rounded">produto inativo: o app não sugere</span>}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={travado} onClick={() => atualizar([...linhas, { _id: uid(), produtoId: "", quantidade: "1", capacidadeMin: "", capacidadeMax: "" }])} data-acao="add-material-equipamento">
          <Plus className="w-4 h-4" /> Material
        </Button>
        <Dica rotulo={campo.label} texto={campo.ajuda ?? ""} />
      </div>
    </div>
  );
}
