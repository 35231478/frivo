"use client";

import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { BuscaSelect } from "@/components/ui/busca-select";
import { confirmar, toast } from "@/components/ui/avisos";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { cn } from "@/lib/utils";
import { GRUPOS_CUSTO, LABEL_GRUPO, lerNumero, reais, textoNumero, type CapituloGrade, type GrupoCusto } from "@/lib/projetos/planilha";
import { MSG_MULTIPLICADOR, MSG_NOME_MODELO, type MediaFuncao } from "@/lib/projetos/custo";
import type { ComposicaoTela } from "@/lib/projetos/custo-server";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

/* ───────── o apoio da planilha de custo ───────── */

export interface ProdutoCatalogo { id: string; nome: string; unidade: string; codigo: number | null }
export interface ApoioCusto {
  funcoes: MediaFuncao[];
  podeVerOrigem: boolean;
  catalogo: ProdutoCatalogo[];
  composicoes: ComposicaoTela[];
  capitulosPadrao: { capitulos: { nome: string; grupo: GrupoCusto }[]; daEmpresa: boolean };
}

/** As funções com a média, o catálogo, os modelos e os capítulos padrão (só na planilha de custo; `base` null = nada) */
export function useApoioCusto(base: string | null) {
  const [dados, setDados] = useState<ApoioCusto | null>(null);
  const recarregar = useCallback(async () => {
    if (!base) return;
    const r = await fetch(`${base}/apoio`, { cache: "no-store" }).catch(() => null);
    if (r?.ok) setDados(await r.json());
  }, [base]);
  useEffect(() => { void recarregar(); }, [recarregar]);
  return { dados, recarregar };
}

const rotuloProduto = (p: ProdutoCatalogo) => `${p.codigo !== null ? `${p.codigo} · ` : ""}${p.nome} (${p.unidade})`;
const ItemVazioGrade = { id: null, codigo: null, etapaId: null, cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null } as const;

/* ───────── adicionar do catálogo ───────── */

export function AdicionarDoCatalogo({ base, catalogo, capitulo, onFechar, onAdicionar }: {
  base: string; catalogo: ProdutoCatalogo[]; capitulo: string; onFechar: () => void; onAdicionar: (itens: CapituloGrade["itens"]) => void;
}) {
  const [produtoId, setProdutoId] = useState("");
  const [quantidade, setQuantidade] = useState("1");
  const [ocupado, setOcupado] = useState(false);
  const erros = useErrosDoFormulario();
  async function adicionar() {
    const q = lerNumero(quantidade);
    if (!erros.validar({ ...(!produtoId && { produtoId: "Escolha o produto." }), ...((q === null || q <= 0) && { quantidade: "Informe a quantidade." }) })) return;
    const p = catalogo.find((x) => x.id === produtoId)!;
    setOcupado(true);
    try {
      const r = await fetch(`${base}/apoio?custos=${encodeURIComponent(produtoId)}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível buscar o custo. Tente de novo."); return; }
      const custo = typeof d?.custos?.[produtoId] === "number" ? d.custos[produtoId] as number : null;
      if (custo === null) toast("Produto sem custo de compra: informe o custo unitário.", "info");
      onAdicionar([{ ...ItemVazioGrade, descricao: p.nome, unidade: p.unidade, quantidade: q!, valorUnitario: custo ?? 0, produtoId: p.id }]);
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setOcupado(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Adicionar do catálogo" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-adicionar-catalogo>
          {erros.temErros && <ResumoDeErros />}
          <p className="text-sm text-ink-muted">Capítulo {capitulo || "sem nome"}</p>
          <FormField label="Produto" required name="produtoId">
            <BuscaSelect value={produtoId} onChange={(v) => { setProdutoId(v); erros.limpar("produtoId"); }} placeholder="Pesquisar no catálogo"
              options={catalogo.map((p) => ({ value: p.id, label: rotuloProduto(p) }))} rotulo="Produto" atributos={{ "data-produto-catalogo": true }} />
          </FormField>
          <FormField label="Quantidade" required name="quantidade">
            <Input value={quantidade} onChange={(e) => { setQuantidade(e.target.value); erros.limpar("quantidade"); }} inputMode="decimal" data-quantidade-catalogo />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={adicionar} loading={ocupado} data-confirmar-catalogo>Adicionar</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

/* ───────── aplicar modelo de composição ───────── */

export function AplicarModelo({ composicoes, capitulo, onFechar, onAplicar }: {
  composicoes: ComposicaoTela[]; capitulo: string; onFechar: () => void; onAplicar: (itens: CapituloGrade["itens"]) => void;
}) {
  const ativos = composicoes.filter((c) => c.ativo);
  const [id, setId] = useState(ativos[0]?.id ?? "");
  const [mult, setMult] = useState("1");
  const [ocupado, setOcupado] = useState(false);
  const erros = useErrosDoFormulario();
  const escolhido = ativos.find((c) => c.id === id);
  const m = lerNumero(mult);
  async function aplicar() {
    if (!erros.validar({ ...(!id && { composicaoId: "Escolha o modelo." }), ...((m === null || m <= 0) && { multiplicador: MSG_MULTIPLICADOR }) })) return;
    setOcupado(true);
    try {
      const r = await fetch(`/api/projetos/composicoes/${id}/aplicar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ multiplicador: mult }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível aplicar o modelo. Tente de novo."); return; }
      onAplicar((d as CapituloGrade).itens);
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setOcupado(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Aplicar modelo de composição" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-aplicar-modelo>
          {erros.temErros && <ResumoDeErros />}
          <p className="text-sm text-ink-muted">Capítulo {capitulo || "sem nome"}</p>
          {!ativos.length ? <PrimeiraVez compacto frase="Nenhum modelo de composição." data-sem-modelos /> : (
            <>
              <FormField label="Modelo" required name="composicaoId">
                <Select value={id} onChange={(e) => { setId(e.target.value); erros.limpar("composicaoId"); }} aria-label="Modelo" data-modelo-aplicar>
                  {ativos.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.unidade ? ` (por ${c.unidade})` : ""}</option>)}
                </Select>
              </FormField>
              <FormField label={`Quantas unidades${escolhido?.unidade ? ` (${escolhido.unidade})` : ""}`} required name="multiplicador">
                <Input value={mult} onChange={(e) => { setMult(e.target.value); erros.limpar("multiplicador"); }} inputMode="decimal" data-multiplicador />
              </FormField>
              {escolhido && m !== null && m > 0 && (
                <p className="text-sm text-ink" data-previa-modelo>{escolhido.itens.length} {escolhido.itens.length === 1 ? "item" : "itens"} · cerca de {reais(Math.round(escolhido.custoUnidade * m * 100) / 100)}</p>
              )}
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            {!!ativos.length && <Button onClick={aplicar} loading={ocupado} data-confirmar-aplicar>Pôr no capítulo</Button>}
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

/* ───────── salvar o capítulo como modelo ───────── */

export function SalvarCapituloComoModelo({ capituloId, nomeSugerido, onFechar, onSalvo }: { capituloId: string; nomeSugerido: string; onFechar: () => void; onSalvo: () => void }) {
  const [nome, setNome] = useState(nomeSugerido);
  const [unidade, setUnidade] = useState("");
  const [unidades, setUnidades] = useState("1");
  const [ocupado, setOcupado] = useState(false);
  const erros = useErrosDoFormulario();
  async function salvar() {
    const u = lerNumero(unidades);
    if (!erros.validar({ ...(!nome.trim() && { nome: MSG_NOME_MODELO }), ...((u === null || u <= 0) && { unidades: MSG_MULTIPLICADOR }) })) return;
    setOcupado(true);
    try {
      const r = await fetch("/api/projetos/composicoes/de-capitulo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ capituloId, nome, unidade: unidade || null, unidades }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar o modelo. Tente de novo."); return; }
      toast(`Modelo ${d.nome} salvo.`); onSalvo();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setOcupado(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Salvar capítulo como modelo" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-salvar-como-modelo>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="Nome do modelo" required name="nome">
            <Input value={nome} onChange={(e) => { setNome(e.target.value); erros.limpar("nome"); }} maxLength={120} data-nome-modelo />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Unidade do modelo" name="unidade">
              <Input value={unidade} onChange={(e) => setUnidade(e.target.value)} maxLength={20} placeholder="ponto" data-unidade-modelo />
            </FormField>
            <FormField label="O capítulo equivale a" required name="unidades" hint="unidades do modelo">
              <Input value={unidades} onChange={(e) => { setUnidades(e.target.value); erros.limpar("unidades"); }} inputMode="decimal" data-unidades-modelo />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={salvar} loading={ocupado} data-confirmar-salvar-modelo>Salvar modelo</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

/* ───────── os modelos de composição da empresa ───────── */

interface LinhaModelo { chave: string; descricao: string; unidade: string; quantidade: string; custoUnitario: string; produtoId: string | null }
let seqModelo = 0;
const linhaVazia = (): LinhaModelo => ({ chave: `m${++seqModelo}`, descricao: "", unidade: "", quantidade: "", custoUnitario: "", produtoId: null });

export function ModelosDeComposicao({ podeEditar, catalogo, onFechar }: { podeEditar: boolean; catalogo: ProdutoCatalogo[]; onFechar: () => void }) {
  const [lista, setLista] = useState<ComposicaoTela[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [editando, setEditando] = useState<ComposicaoTela | "novo" | null>(null);
  const carregar = useCallback(async () => {
    setFalhou(false);
    const r = await fetch("/api/projetos/composicoes", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setLista((await r.json()).composicoes); else setFalhou(true);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  async function excluir(c: ComposicaoTela) {
    if (!(await confirmar({ titulo: `Excluir o modelo ${c.nome}?`, mensagem: "As obras que já usaram o modelo não mudam.", confirmarTexto: "Excluir", perigo: true }))) return;
    const r = await fetch(`/api/projetos/composicoes/${c.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast("Não foi possível excluir o modelo. Tente de novo.", "erro"); return; }
    toast("Modelo excluído."); void carregar();
  }
  if (editando) return <EditorModelo inicial={editando === "novo" ? null : editando} catalogo={catalogo} onVoltar={() => setEditando(null)} onSalvo={() => { setEditando(null); void carregar(); }} onFechar={onFechar} />;
  return (
    <Modal aberto onFechar={onFechar} titulo="Modelos de composição" tamanho="lg">
      <div className="space-y-3" data-modelos-composicao>
        {falhou ? <ErroAoCarregar compacto oque="os modelos de composição" onTentar={() => void carregar()} /> : lista === null ? <p className="text-sm text-ink-muted">Carregando…</p> : !lista.length ? <PrimeiraVez compacto frase="Nenhum modelo de composição." data-sem-modelos /> : (
          <ul className="divide-y divide-surface-border border border-surface-border rounded-lg">
            {lista.map((c) => (
              <li key={c.id} className="px-3 py-2 flex items-center gap-3" data-modelo={c.id}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink break-words">{c.nome}{!c.ativo && <span className="ml-2 text-xs text-ink-muted">inativo</span>}</p>
                  <p className="text-xs text-ink-muted tabular-nums">{c.itens.length} {c.itens.length === 1 ? "item" : "itens"} · {reais(c.custoUnidade)}{c.unidade ? ` por ${c.unidade}` : " por unidade"}{c.grupo ? ` · ${LABEL_GRUPO[c.grupo as GrupoCusto] ?? c.grupo}` : ""}</p>
                </div>
                {podeEditar && (
                  <>
                    <button type="button" onClick={() => setEditando(c)} aria-label={`Editar ${c.nome}`} className="p-1.5 rounded text-ink-muted hover:bg-surface-alt" data-editar-modelo><Pencil className="w-4 h-4" aria-hidden /></button>
                    <button type="button" onClick={() => excluir(c)} aria-label={`Excluir ${c.nome}`} className="p-1.5 rounded text-ink-muted hover:text-atrasado hover:bg-surface-alt" data-excluir-modelo><Trash2 className="w-4 h-4" aria-hidden /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-between gap-2">
          {podeEditar ? <Button variant="secondary" onClick={() => setEditando("novo")} data-novo-modelo><Plus className="w-4 h-4" aria-hidden /> Novo modelo</Button> : <span />}
          <Button variant="secondary" onClick={onFechar}>Fechar</Button>
        </div>
      </div>
    </Modal>
  );
}

function EditorModelo({ inicial, catalogo, onVoltar, onSalvo, onFechar }: { inicial: ComposicaoTela | null; catalogo: ProdutoCatalogo[]; onVoltar: () => void; onSalvo: () => void; onFechar: () => void }) {
  const [nome, setNome] = useState(inicial?.nome ?? "");
  const [unidade, setUnidade] = useState(inicial?.unidade ?? "");
  const [grupo, setGrupo] = useState<string>(inicial?.grupo ?? "MATERIAL");
  const [ativo, setAtivo] = useState(inicial?.ativo ?? true);
  const [linhas, setLinhas] = useState<LinhaModelo[]>(() => (inicial?.itens.length ? inicial.itens.map((i) => ({
    chave: `m${++seqModelo}`, descricao: i.descricao, unidade: i.unidade ?? "", quantidade: textoNumero(i.quantidade), custoUnitario: i.custoUnitario.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 }), produtoId: i.produtoId,
  })) : [linhaVazia()]));
  const [doCatalogo, setDoCatalogo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const erros = useErrosDoFormulario();
  const setLinha = (k: number, campos: Partial<LinhaModelo>) => { setLinhas((l) => l.map((x, j) => (j === k ? { ...x, ...campos } : x))); for (const c of Object.keys(campos)) erros.limpar(`itens.${k}.${c}`); };
  const custoUnidade = linhas.reduce((s, l) => s + (lerNumero(l.quantidade) ?? 0) * (lerNumero(l.custoUnitario) ?? 0), 0);

  async function salvar() {
    const cheias = linhas.filter((l) => l.descricao.trim() || l.quantidade.trim() || l.custoUnitario.trim());
    const e: Record<string, string> = {};
    if (!nome.trim()) e.nome = MSG_NOME_MODELO;
    if (!cheias.length) e.itens = "Inclua ao menos um item.";
    linhas.forEach((l, k) => {
      if (!(l.descricao.trim() || l.quantidade.trim() || l.custoUnitario.trim())) return;
      if (!l.descricao.trim()) e[`itens.${k}.descricao`] = "Informe a descrição.";
      const q = l.quantidade.trim() ? lerNumero(l.quantidade) : 0, c = l.custoUnitario.trim() ? lerNumero(l.custoUnitario) : 0;
      if (q === null || q < 0) e[`itens.${k}.quantidade`] = "Quantidade inválida. Confira o campo.";
      if (c === null || c < 0) e[`itens.${k}.custoUnitario`] = "Custo inválido. Confira o campo.";
    });
    if (!erros.validar(e)) return;
    setOcupado(true);
    try {
      const corpo = { nome, unidade: unidade || null, grupo, ativo, itens: cheias.map((l) => ({ descricao: l.descricao, unidade: l.unidade || null, quantidade: l.quantidade, custoUnitario: l.custoUnitario, produtoId: l.produtoId })) };
      const r = await fetch(inicial ? `/api/projetos/composicoes/${inicial.id}` : "/api/projetos/composicoes", { method: inicial ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        // O servidor conta os itens sem as linhas vazias: volta para a linha da tela
        const cheiasIdx = linhas.map((l, k) => (l.descricao.trim() || l.quantidade.trim() || l.custoUnitario.trim() ? k : -1)).filter((k) => k >= 0);
        const campos = Object.fromEntries(Object.entries((d?.campos ?? {}) as Record<string, string>).map(([k, v]) => {
          const m = /^itens\.(\d+)\.(\w+)$/.exec(k);
          return [m && cheiasIdx[Number(m[1])] !== undefined ? `itens.${cheiasIdx[Number(m[1])]}.${m[2]}` : k, v];
        }));
        erros.erroDaApi({ ...d, campos }, "Não foi possível salvar o modelo. Tente de novo."); return;
      }
      toast("Modelo salvo."); onSalvo();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setOcupado(false); }
  }
  function adicionarDoCatalogo(id: string) {
    const p = catalogo.find((x) => x.id === id);
    if (!p) return;
    setLinhas((l) => [...l.filter((x) => x.descricao.trim() || x.quantidade.trim() || x.custoUnitario.trim()), { ...linhaVazia(), descricao: p.nome, unidade: p.unidade, quantidade: "1", produtoId: p.id }]);
    setDoCatalogo("");
  }
  const celula = (k: number, campo: string) => cn("w-full rounded border bg-white px-2 py-1.5 text-sm", erros.erroDe(`itens.${k}.${campo}`) ? "border-atrasado ring-1 ring-atrasado" : "border-surface-border");
  return (
    <Modal aberto onFechar={onFechar} titulo={inicial ? `Editar modelo ${inicial.nome}` : "Novo modelo de composição"} tamanho="lg">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-editor-modelo>
          {erros.temErros && <ResumoDeErros />}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField label="Nome" required name="nome" className="sm:col-span-3">
              <Input value={nome} onChange={(e) => { setNome(e.target.value); erros.limpar("nome"); }} maxLength={120} placeholder="Ponto de split 12.000" data-nome-modelo />
            </FormField>
            <FormField label="Unidade" name="unidade">
              <Input value={unidade} onChange={(e) => setUnidade(e.target.value)} maxLength={20} placeholder="ponto" data-unidade-modelo />
            </FormField>
            <FormField label="Grupo do resultado" name="grupo">
              <Select value={grupo} onChange={(e) => setGrupo(e.target.value)} aria-label="Grupo do resultado" data-grupo-modelo>
                {GRUPOS_CUSTO.map((g) => <option key={g} value={g}>{LABEL_GRUPO[g]}</option>)}
              </Select>
            </FormField>
            {inicial && (
              <label className="flex items-center gap-2 text-sm text-ink sm:pt-7"><input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} data-ativo-modelo /> Ativo</label>
            )}
          </div>
          <div className="space-y-2" data-itens-modelo>
            <div className="hidden sm:grid grid-cols-[1fr_5rem_6rem_7rem_2rem] gap-2 text-xs text-ink-muted px-1">
              <span>Descrição</span><span>Unid.</span><span className="text-right">Qtd. por unidade</span><span className="text-right">Custo unit.</span><span />
            </div>
            {linhas.map((l, k) => (
              <div key={l.chave} className="grid grid-cols-2 sm:grid-cols-[1fr_5rem_6rem_7rem_2rem] gap-2 items-start" data-linha-modelo={k}>
                <div className="col-span-2 sm:col-span-1">
                  <input value={l.descricao} onChange={(e) => setLinha(k, { descricao: e.target.value })} aria-label={`Descrição, linha ${k + 1}`} aria-invalid={!!erros.erroDe(`itens.${k}.descricao`) || undefined}
                    title={erros.erroDe(`itens.${k}.descricao`)} className={celula(k, "descricao")} data-campo-linha="descricao" />
                  {l.produtoId && <span className="text-[11px] text-ink-muted" title="Ao aplicar, vale o custo atual do produto" data-linha-catalogo>Catálogo</span>}
                </div>
                <input value={l.unidade} onChange={(e) => setLinha(k, { unidade: e.target.value })} aria-label={`Unidade, linha ${k + 1}`} className={celula(k, "unidade")} />
                <input value={l.quantidade} onChange={(e) => setLinha(k, { quantidade: e.target.value })} inputMode="decimal" aria-label={`Quantidade por unidade, linha ${k + 1}`}
                  aria-invalid={!!erros.erroDe(`itens.${k}.quantidade`) || undefined} title={erros.erroDe(`itens.${k}.quantidade`)} className={cn(celula(k, "quantidade"), "text-right")} data-campo-linha="quantidade" />
                <input value={l.custoUnitario} onChange={(e) => setLinha(k, { custoUnitario: e.target.value })} inputMode="decimal" aria-label={`Custo unitário, linha ${k + 1}`}
                  aria-invalid={!!erros.erroDe(`itens.${k}.custoUnitario`) || undefined} title={erros.erroDe(`itens.${k}.custoUnitario`)} className={cn(celula(k, "custoUnitario"), "text-right")} data-campo-linha="custoUnitario" />
                <button type="button" onClick={() => setLinhas((x) => (x.length > 1 ? x.filter((_, j) => j !== k) : [linhaVazia()]))} aria-label={`Excluir linha ${k + 1}`} className="p-1.5 rounded text-ink-muted hover:text-atrasado hover:bg-surface-alt"><Trash2 className="w-4 h-4" aria-hidden /></button>
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="text-xs font-medium text-acento hover:underline" onClick={() => setLinhas((l) => [...l, linhaVazia()])} data-nova-linha-modelo>Adicionar linha</button>
              <div className="min-w-[16rem] flex-1 sm:flex-none">
                <BuscaSelect value={doCatalogo} onChange={adicionarDoCatalogo} placeholder="Adicionar do catálogo" options={catalogo.map((p) => ({ value: p.id, label: rotuloProduto(p) }))} rotulo="Adicionar do catálogo" />
              </div>
            </div>
            <p className="text-sm text-ink tabular-nums" data-custo-unidade>Custo por {unidade || "unidade"}: <strong>{reais(Math.round(custoUnidade * 100) / 100)}</strong></p>
          </div>
          <div className="flex justify-between gap-2">
            <Button variant="ghost" onClick={onVoltar}>Voltar</Button>
            <Button onClick={salvar} loading={ocupado} data-salvar-modelo>Salvar modelo</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}
