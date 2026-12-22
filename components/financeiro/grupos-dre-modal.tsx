"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { NUMERO_SECAO_DRE, SECOES_DRE, type SecaoDre } from "@/lib/financeiro/dre";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import {
  API_GRUPOS_DRE, NOME_GRUPO_DRE_MAX, OPCOES_LINHA_GRUPO, TITULO_GRUPOS_DRE, categoriasEscolhiveis, gruposDaLinha,
  rotuloLinhaDoGrupo, type GrupoDreProprio,
} from "@/lib/financeiro/grupos-dre";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";

export interface GruposDreModalProps {
  aberto: boolean;
  onFechar: () => void;
  categorias: CategoriaFinanceiraOpcao[];
  grupos: GrupoDreProprio[];
}

type Edicao = { id: string | null; nome: string; secao: SecaoDre; categorias: Set<string> };

/**
 * DRE › Grupos da DRE (DRE gerencial; o "Editar" da DRE gerencial do Conta Azul): os grupos próprios de cada linha da
 * DRE, com nome, ordem e as categorias de cada um. Não mexe no plano de categorias: a categoria só passa a aparecer no
 * grupo escolhido. Cada gravação recarrega a DRE (o modal fica aberto).
 */
export function GruposDreModal(p: GruposDreModalProps) {
  const router = useRouter();
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [busca, setBusca] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const blocos = useMemo(() => categoriasEscolhiveis(p.categorias), [p.categorias]);
  const nomeDoGrupo = useMemo(() => new Map(p.grupos.map((g) => [g.id, g.nome])), [p.grupos]);
  const doGrupo = (id: string) => p.categorias.filter((c) => c.dreGrupoId === id);
  const linhas = SECOES_DRE.map((s) => ({ secao: s, grupos: gruposDaLinha(p.grupos, s) })).filter((l) => l.grupos.length);

  const fechar = () => { setEdicao(null); setErro(null); setBusca(""); p.onFechar(); };
  const novo = () => { setErro(null); setBusca(""); setEdicao({ id: null, nome: "", secao: "DESPESAS_OPERACIONAIS", categorias: new Set() }); };
  const editar = (g: GrupoDreProprio) => { setErro(null); setBusca(""); setEdicao({ id: g.id, nome: g.nome, secao: g.secao, categorias: new Set(doGrupo(g.id).map((c) => c.id)) }); };
  const marcar = (id: string) => setEdicao((e) => {
    if (!e) return e;
    const s = new Set(e.categorias);
    if (s.has(id)) s.delete(id); else s.add(id);
    return { ...e, categorias: s };
  });

  async function enviar(url: string, metodo: string, corpo?: unknown): Promise<boolean> {
    setSalvando(true); setErro(null);
    try {
      const r = await fetch(url, { method: metodo, headers: { "Content-Type": "application/json" }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível salvar."); return false; }
      router.refresh();
      return true;
    } finally { setSalvando(false); }
  }

  async function salvar() {
    if (!edicao) return;
    const corpo = { nome: edicao.nome, secao: edicao.secao, categoriaIds: [...edicao.categorias] };
    const ok = edicao.id ? await enviar(`${API_GRUPOS_DRE}/${edicao.id}`, "PATCH", corpo) : await enviar(API_GRUPOS_DRE, "POST", corpo);
    if (ok) { toast(edicao.id ? "Grupo da DRE salvo." : "Grupo da DRE criado."); setEdicao(null); }
  }
  async function excluir(g: GrupoDreProprio) {
    const n = doGrupo(g.id).length;
    const ok = await confirmar({
      titulo: "Excluir grupo da DRE", confirmarTexto: "Excluir", perigo: true,
      mensagem: n ? `As ${n === 1 ? "1 categoria" : `${n} categorias`} de "${g.nome}" voltam ao grupo do plano. Os lançamentos não mudam.` : `Excluir "${g.nome}"? Os lançamentos não mudam.`,
    });
    if (ok && (await enviar(`${API_GRUPOS_DRE}/${g.id}`, "DELETE"))) toast("Grupo da DRE excluído.");
  }
  const mover = (g: GrupoDreProprio, direcao: "cima" | "baixo") => void enviar(`${API_GRUPOS_DRE}/${g.id}`, "PATCH", { mover: direcao });

  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const visivel = (c: CategoriaFinanceiraOpcao) => !termo || c.nome.toLocaleLowerCase("pt-BR").includes(termo);

  return (
    <Modal aberto={p.aberto} onFechar={fechar} titulo={edicao ? (edicao.id ? "Editar grupo da DRE" : "Novo grupo da DRE") : TITULO_GRUPOS_DRE} tamanho="xl">
      {!edicao ? (
        <div className="space-y-4" data-grupos-dre>
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex-1 min-w-0 flex items-center gap-1.5 text-sm text-ink-muted">
              Grupos seus dentro das linhas da DRE, com as categorias que quiser.
              <Dica rotulo="Como funciona" texto="O grupo aparece na DRE, na Visão de caixa e na DRE por centro de custo, antes dos grupos do plano, com o número da linha (04.1, 04.2…). A categoria no grupo deixa de aparecer no grupo do plano. O plano de categorias e os lançamentos não mudam, e o resultado líquido é o mesmo." />
            </p>
            <Button onClick={novo} data-novo-grupo-dre><Plus className="w-4 h-4" /> Novo grupo</Button>
          </div>
          {linhas.length === 0 && (
            <p className="rounded-lg border border-dashed border-surface-border px-4 py-6 text-center text-sm text-ink-muted" data-grupos-dre-vazio>
              Nenhum grupo ainda. A DRE usa os grupos do plano de categorias.
            </p>
          )}
          {linhas.map((l) => (
            <section key={l.secao} data-linha-grupos={l.secao}>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted border-b border-surface-border pb-1">{rotuloLinhaDoGrupo(l.secao)}</h4>
              <ul className="divide-y divide-surface-border">
                {l.grupos.map((g, k) => {
                  const cats = doGrupo(g.id);
                  const numero = NUMERO_SECAO_DRE[l.secao];
                  return (
                    <li key={g.id} className="flex items-center gap-2 py-2" data-grupo-dre={g.id}>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-ink truncate">{numero ? `${numero}.${k + 1} ` : ""}{g.nome}</p>
                        <p className="text-xs text-ink-muted truncate" data-grupo-dre-categorias>
                          {cats.length ? cats.map((c) => c.nome).join(", ") : "Sem categorias"}
                        </p>
                      </div>
                      <button type="button" onClick={() => mover(g, "cima")} disabled={salvando || k === 0} aria-label={`Subir ${g.nome}`}
                        className="p-1.5 rounded-lg text-ink-muted hover:bg-surface-alt disabled:opacity-30" data-subir-grupo><ArrowUp className="w-4 h-4" /></button>
                      <button type="button" onClick={() => mover(g, "baixo")} disabled={salvando || k === l.grupos.length - 1} aria-label={`Descer ${g.nome}`}
                        className="p-1.5 rounded-lg text-ink-muted hover:bg-surface-alt disabled:opacity-30" data-descer-grupo><ArrowDown className="w-4 h-4" /></button>
                      <MenuAcoes>
                        {(fecharMenu) => (
                          <>
                            <ItemMenu icone={Pencil} onClick={() => { fecharMenu(); editar(g); }} id="editar">Editar</ItemMenu>
                            <ItemMenu icone={Trash2} onClick={() => { fecharMenu(); void excluir(g); }} perigo id="excluir">Excluir</ItemMenu>
                          </>
                        )}
                      </MenuAcoes>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {erro && <p className="text-sm text-atrasado" role="alert">{erro}</p>}
          <div className="flex justify-end sticky bottom-0 -mx-5 -mb-5 px-5 py-3 border-t border-surface-border bg-white">
            <Button variant="secondary" onClick={fechar}>Fechar</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4" data-editar-grupo-dre>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Nome" required>
              <Input value={edicao.nome} maxLength={NOME_GRUPO_DRE_MAX} autoFocus onChange={(e) => setEdicao({ ...edicao, nome: e.target.value })}
                placeholder="Ex.: Despesas com pessoal" data-grupo-dre-nome />
            </FormField>
            <FormField label="Linha da DRE" required>
              <select value={edicao.secao} onChange={(e) => setEdicao({ ...edicao, secao: e.target.value as SecaoDre })}
                className="h-10 w-full rounded-lg border border-surface-border bg-white px-2 text-sm text-ink" data-grupo-dre-linha>
                {OPCOES_LINHA_GRUPO.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
              </select>
            </FormField>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 pb-2">
              <p className="flex-1 text-sm font-medium text-ink">Categorias <span className="text-ink-muted font-normal">({edicao.categorias.size})</span></p>
              <label className="relative">
                <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted" />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar categoria" aria-label="Buscar categoria"
                  className="h-9 w-56 rounded-lg border border-surface-border bg-white pl-8 pr-2 text-sm" data-grupo-dre-busca />
              </label>
            </div>
            <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-surface-border divide-y divide-surface-border" data-grupo-dre-lista>
              {blocos.map((b) => {
                const cats = b.categorias.filter(visivel);
                if (!cats.length) return null;
                return (
                  <div key={b.id || "soltas"} className="px-3 py-2">
                    <p className="text-xs font-semibold text-ink-muted pb-1">{b.rotulo}</p>
                    {cats.map((c) => {
                      const outro = c.dreGrupoId && c.dreGrupoId !== edicao.id ? nomeDoGrupo.get(c.dreGrupoId) : null;
                      return (
                        <label key={c.id} className={cn("flex items-center gap-2 py-1 text-sm text-ink", !c.ativo && "opacity-60")}>
                          <input type="checkbox" checked={edicao.categorias.has(c.id)} onChange={() => marcar(c.id)} data-grupo-dre-categoria={c.id} />
                          <span className="flex-1 min-w-0 truncate">{c.nome}{!c.ativo && " (inativa)"}</span>
                          {outro && !edicao.categorias.has(c.id) && <span className="text-xs text-ink-muted shrink-0">em {outro}</span>}
                          {outro && edicao.categorias.has(c.id) && <span className="text-xs text-atencao shrink-0">sai de {outro}</span>}
                        </label>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
          {erro && <p className="text-sm text-atrasado" role="alert" data-erro-grupo-dre>{erro}</p>}
          <div className="flex justify-end gap-2 sticky bottom-0 -mx-5 -mb-5 px-5 py-3 border-t border-surface-border bg-white">
            <Button variant="secondary" onClick={() => { setEdicao(null); setErro(null); }} disabled={salvando}>Voltar</Button>
            <Button onClick={salvar} disabled={salvando || !edicao.nome.trim()} data-salvar-grupo-dre>{salvando ? "Salvando…" : "Salvar"}</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
