"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, Copy, Download, FileUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { LigarColunas } from "@/components/importacao/importar-planilha";
import { useAvisoSairSemSalvar } from "@/components/ui/proteger-saida";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";
import { cn } from "@/lib/utils";
import {
  COLUNAS_GRADE, COLUNAS_LIGAR, divergenciaContrato, LABEL_PLANILHA, lerColagem, lerNumero, MSG_DESCRICAO, MSG_NOME_CAPITULO, MSG_QUANTIDADE, MSG_VALOR,
  reais, textoDivergencia, textoNumero, totalItem, type CapituloGrade, type ColunaGrade, type Planilha,
} from "@/lib/projetos/planilha";
import type { PlanilhaTela } from "@/lib/projetos/planilha-server";

/* ───────── o estado da grade (texto do jeito que a pessoa digita) ───────── */

interface ItemEd { chave: string; id: string | null; codigo: string; descricao: string; unidade: string; quantidade: string; valorUnitario: string; etapaId: string; origem: string }
interface CapEd { chave: string; id: string | null; codigo: string; nome: string; grupo: string | null; itens: ItemEd[] }
let seq = 0;
const nova = () => `n${++seq}`;
const itemVazio = (): ItemEd => ({ chave: nova(), id: null, codigo: "", descricao: "", unidade: "", quantidade: "", valorUnitario: "", etapaId: "", origem: "CONTRATO" });
const doServidor = (caps: (PlanilhaTela["capitulos"][number] | CapituloGrade)[]): CapEd[] => caps.map((c) => ({
  chave: nova(), id: c.id ?? null, codigo: c.codigo ?? "", nome: c.nome, grupo: c.grupo ?? null,
  itens: c.itens.map((i) => ({
    chave: nova(), id: i.id ?? null, codigo: i.codigo ?? "", descricao: i.descricao, unidade: i.unidade ?? "", quantidade: textoNumero(i.quantidade),
    valorUnitario: textoPreco(i.valorUnitario), etapaId: i.etapaId ?? "", origem: "origem" in i ? String(i.origem) : "CONTRATO",
  })),
}));
/** O preço com 2 casas (até 4 quando tem): "185,50", "2.890,00", "0,1234" */
const textoPreco = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const vazioItem = (i: ItemEd) => !i.codigo.trim() && !i.descricao.trim() && !i.unidade.trim() && !i.quantidade.trim() && !i.valorUnitario.trim();
const numDe = (t: string) => (t.trim() ? lerNumero(t) : 0);

type Erros = Record<string, string>;
const chaveErro = (ci: number, ii: number | null, campo: string) => (ii === null ? `capitulos.${ci}.${campo}` : `capitulos.${ci}.itens.${ii}.${campo}`);

/** Confere a grade antes de mandar (as linhas totalmente vazias saem): o erro mora na célula (o índice é o da tela) */
function validar(caps: CapEd[]): Erros {
  const e: Erros = {};
  caps.forEach((c, ci) => {
    if (!c.nome.trim()) e[chaveErro(ci, null, "nome")] = MSG_NOME_CAPITULO;
    c.itens.forEach((i, ii) => {
      if (vazioItem(i)) return;
      if (!i.descricao.trim()) e[chaveErro(ci, ii, "descricao")] = MSG_DESCRICAO;
      const q = numDe(i.quantidade), v = numDe(i.valorUnitario);
      if (q === null || q < 0) e[chaveErro(ci, ii, "quantidade")] = MSG_QUANTIDADE;
      if (v === null || v < 0) e[chaveErro(ci, ii, "valorUnitario")] = MSG_VALOR;
    });
  });
  return e;
}
const paraEnviar = (caps: CapEd[]) => caps.map((c) => ({
  id: c.id, codigo: c.codigo || null, nome: c.nome.trim(), grupo: c.grupo,
  itens: c.itens.filter((i) => !vazioItem(i)).map((i) => ({
    id: i.id, codigo: i.codigo || null, descricao: i.descricao.trim(), unidade: i.unidade || null, quantidade: i.quantidade, valorUnitario: i.valorUnitario, etapaId: i.etapaId || null,
  })),
}));

/** O erro do servidor aponta o item na lista enviada (sem as linhas vazias): volta para a linha da tela */
function errosNaTela(caps: CapEd[], campos: Erros): Erros {
  const e: Erros = {};
  for (const [k, m] of Object.entries(campos)) {
    const r = /^capitulos\.(\d+)\.itens\.(\d+)\.(\w+)$/.exec(k);
    const cheios = r ? (caps[Number(r[1])]?.itens ?? []).map((i, ii) => (vazioItem(i) ? -1 : ii)).filter((ii) => ii >= 0) : [];
    e[r && cheios[Number(r[2])] !== undefined ? chaveErro(Number(r[1]), cheios[Number(r[2])], r[3]) : k] = m;
  }
  return e;
}

const ROTULO_COL: Record<ColunaGrade | "etapaId", string> = { codigo: "Código", descricao: "Descrição", unidade: "Unidade", quantidade: "Quantidade", valorUnitario: "Valor unitário", etapaId: "Etapa" };

/**
 * A planilha da obra em grade rápida (a do contrato; a de custo usa a mesma grade no PR B). No computador: célula a
 * célula, Enter e setas para descer e subir, colar várias linhas de uma planilha, Alt+setas para mover a linha,
 * subtotal por capítulo, total e o aviso de divergência com o valor fechado. No celular: só leitura com os totais.
 */
export function PlanilhaGrade({ projetoId, planilha, podeEditar, etapas, valorFechado, totalEtapas }: {
  projetoId: string; planilha: Planilha; podeEditar: boolean; etapas: { id: string; nome: string }[]; valorFechado: number | null; totalEtapas: number | null;
}) {
  const router = useRouter();
  const base = `/api/projetos/${projetoId}/planilhas/${planilha.toLowerCase()}`;
  const [caps, setCaps] = useState<CapEd[] | null>(null);
  const [versao, setVersao] = useState<string | null>(null);
  const [sujo, setSujo] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState("");
  const [mudouFora, setMudouFora] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [dialogo, setDialogo] = useState<null | "importar" | "copiar">(null);
  const raiz = useRef<HTMLDivElement>(null);
  useAvisoSairSemSalvar(raiz);

  const carregar = useCallback(async () => {
    const r = await fetch(base, { cache: "no-store" }).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) { setErroGeral(d?.erro ?? "Não foi possível abrir a planilha."); return; }
    setCaps(doServidor(d.capitulos)); setVersao(d.versao); setSujo(false); setErros({}); setErroGeral(""); setMudouFora(false);
  }, [base]);
  useEffect(() => { void carregar(); }, [carregar]);

  const mudar = (f: (c: CapEd[]) => CapEd[]) => { setCaps((c) => (c ? f(c) : c)); setSujo(true); };
  const total = useMemo(() => (caps ?? []).reduce((s, c) => s + c.itens.reduce((t, i) => t + totalItem({ quantidade: numDe(i.quantidade) ?? 0, valorUnitario: numDe(i.valorUnitario) ?? 0 }), 0), 0), [caps]);
  const subtotal = (c: CapEd) => c.itens.reduce((t, i) => t + totalItem({ quantidade: numDe(i.quantidade) ?? 0, valorUnitario: numDe(i.valorUnitario) ?? 0 }), 0);
  const temItens = !!caps?.some((c) => c.itens.some((i) => !vazioItem(i)));
  const div = planilha === "CONTRATO" && temItens ? textoDivergencia(divergenciaContrato(Math.round(total * 100) / 100, valorFechado)) : null;

  /* ───────── navegação e colagem ───────── */

  const focar = (ci: number, ii: number, col: string) => setTimeout(() => raiz.current?.querySelector<HTMLElement>(`[data-cel="${ci}-${ii}-${col}"]`)?.focus(), 0);
  function aoTeclar(e: React.KeyboardEvent<HTMLElement>, ci: number, ii: number, col: string) {
    if (!caps) return;
    const n = caps[ci].itens.length;
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); moverItem(ci, ii, e.key === "ArrowUp" ? -1 : 1); focar(ci, Math.max(0, Math.min(n - 1, ii + (e.key === "ArrowUp" ? -1 : 1))), col); return; }
    if (e.key === "ArrowDown" || (e.key === "Enter" && !e.shiftKey)) {
      e.preventDefault();
      if (ii + 1 < n) focar(ci, ii + 1, col);
      else if (ci + 1 < caps.length && caps[ci + 1].itens.length && e.key === "ArrowDown") focar(ci + 1, 0, col);
      else if (e.key === "Enter") { mudar((c) => c.map((x, k) => (k === ci ? { ...x, itens: [...x.itens, itemVazio()] } : x))); focar(ci, ii + 1, col); }
    } else if (e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey)) {
      e.preventDefault();
      if (ii > 0) focar(ci, ii - 1, col);
      else if (ci > 0 && caps[ci - 1].itens.length) focar(ci - 1, caps[ci - 1].itens.length - 1, col);
    }
  }
  function aoColar(e: React.ClipboardEvent<HTMLInputElement>, ci: number, ii: number, col: ColunaGrade) {
    const texto = e.clipboardData.getData("text/plain");
    if (!texto.includes("\t") && !texto.includes("\n")) return;
    e.preventDefault();
    const linhas = lerColagem(texto, col);
    mudar((c) => c.map((x, k) => {
      if (k !== ci) return x;
      const itens = [...x.itens];
      linhas.forEach((l, j) => {
        const alvo = itens[ii + j] ?? itemVazio();
        itens[ii + j] = { ...alvo, ...Object.fromEntries(Object.entries(l).map(([kk, v]) => [kk, v ?? ""])) };
      });
      return { ...x, itens };
    }));
    toast(`${linhas.length} ${linhas.length === 1 ? "linha colada" : "linhas coladas"}.`, "info");
  }
  function moverItem(ci: number, ii: number, d: -1 | 1) {
    mudar((c) => c.map((x, k) => {
      if (k !== ci) return x;
      const j = ii + d;
      if (j < 0 || j >= x.itens.length) return x;
      const itens = [...x.itens]; [itens[ii], itens[j]] = [itens[j], itens[ii]];
      return { ...x, itens };
    }));
  }
  function moverCapitulo(ci: number, d: -1 | 1) {
    mudar((c) => { const j = ci + d; if (j < 0 || j >= c.length) return c; const n = [...c]; [n[ci], n[j]] = [n[j], n[ci]]; return n; });
  }
  async function excluirCapitulo(ci: number) {
    const c = caps![ci];
    if (c.itens.some((i) => !vazioItem(i)) && !(await confirmar({ titulo: `Excluir o capítulo ${c.nome || "sem nome"}?`, mensagem: `Os ${c.itens.length} itens dele saem da planilha ao salvar.`, confirmarTexto: "Excluir", perigo: true }))) return;
    mudar((x) => x.filter((_, k) => k !== ci));
  }
  const setItem = (ci: number, ii: number, campo: keyof ItemEd, v: string) => {
    mudar((c) => c.map((x, k) => (k === ci ? { ...x, itens: x.itens.map((i, j) => (j === ii ? { ...i, [campo]: v } : i)) } : x)));
    setErros((e) => { const n = { ...e }; delete n[chaveErro(ci, ii, String(campo))]; return n; });
  };
  const setCap = (ci: number, campo: "nome" | "codigo", v: string) => {
    mudar((c) => c.map((x, k) => (k === ci ? { ...x, [campo]: v } : x)));
    setErros((e) => { const n = { ...e }; delete n[chaveErro(ci, null, campo)]; return n; });
  };

  async function salvar() {
    if (!caps) return;
    const e = validar(caps);
    setErros(e); setErroGeral("");
    if (Object.keys(e).length) { focarErro(Object.keys(e)[0]); return; }
    setSalvando(true);
    try {
      const res = await fetch(base, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ base: versao, capitulos: paraEnviar(caps) }) });
      const d = await res.json().catch(() => null);
      if (res.status === 409 && !d?.campos) { setMudouFora(true); setErroGeral(d?.erro ?? "A planilha mudou."); return; }
      if (!res.ok) {
        if (d?.campos) { const e2 = errosNaTela(caps, d.campos); setErros(e2); focarErro(Object.keys(e2)[0]); }
        setErroGeral(d?.erro ?? "Não foi possível salvar a planilha.");
        return;
      }
      marcarFormularioSalvo();
      toast(d.mudou ? "Planilha salva." : "Nada mudou.");
      await carregar();
      router.refresh();
    } catch { setErroGeral("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }
  function focarErro(k: string) {
    const m = /^capitulos\.(\d+)(?:\.itens\.(\d+))?\.(\w+)$/.exec(k);
    if (!m) return;
    if (m[2] === undefined) setTimeout(() => raiz.current?.querySelector<HTMLElement>(`[data-cap="${m[1]}-${m[3]}"]`)?.focus(), 0);
    else focar(Number(m[1]), Number(m[2]), m[3]);
  }
  const rotuloErro = (k: string) => {
    const m = /^capitulos\.(\d+)(?:\.itens\.(\d+))?\.(\w+)$/.exec(k);
    if (!m || !caps) return k;
    const c = caps[Number(m[1])];
    return m[2] === undefined ? `Capítulo ${Number(m[1]) + 1}` : `${c?.nome || `Capítulo ${Number(m[1]) + 1}`}, linha ${Number(m[2]) + 1} (${ROTULO_COL[m[3] as ColunaGrade] ?? m[3]})`;
  };

  if (!caps) return <p className="text-sm text-ink-muted py-8 text-center" data-planilha-carregando>{erroGeral || "Carregando…"}</p>;

  const celula = "w-full bg-transparent px-2 py-1.5 text-sm text-ink outline-none focus:bg-white focus:ring-2 focus:ring-primary-500/40 rounded";
  const comErro = (k: string) => (erros[k] ? "ring-2 ring-atrasado/60 bg-atrasado-claro/40" : "");
  const editavel = podeEditar;

  return (
    <div ref={raiz} className="space-y-3" data-planilha={planilha}>
      {/* A barra: ações e totais */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="text-sm text-ink-muted" data-planilha-resumo>
          {temItens ? <>Total <strong className="text-ink tabular-nums" data-planilha-total>{reais(total)}</strong>{valorFechado !== null && planilha === "CONTRATO" && <> · valor fechado <span className="tabular-nums">{reais(valorFechado)}</span></>}</> : null}
        </div>
        <div className="hidden md:flex items-center gap-2">
          {editavel && <Button variant="secondary" onClick={() => setDialogo("importar")} data-importar-planilha><FileUp className="w-4 h-4" aria-hidden /> Importar planilha</Button>}
          <MenuAcoes rotulo="Mais ações da planilha" largura="w-60" dadosGatilho={{ "data-menu-planilha": "" }}
            classeGatilho="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt font-medium"
            gatilho={<>Mais <ChevronDown className="w-4 h-4" aria-hidden /></>}>
            {(fechar) => (
              <>
                <ItemMenu id="exportar" icone={Download} href={`${base}/exportar`} novaAba>Exportar planilha</ItemMenu>
                {editavel && <ItemMenu id="copiar" icone={Copy} onClick={() => { fechar(); setDialogo("copiar"); }}>Copiar de outra obra</ItemMenu>}
              </>
            )}
          </MenuAcoes>
        </div>
      </div>

      {div && <p className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2" data-divergencia><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> {div}</p>}
      {(erroGeral || Object.keys(erros).length > 0) && (
        <div className="text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2 space-y-1" role="alert" data-erros-planilha>
          <p className="font-semibold">{Object.keys(erros).length > 1 ? `${Object.keys(erros).length} campos para corrigir` : erroGeral || Object.values(erros)[0]}</p>
          {Object.keys(erros).length > 1 && (
            <ul className="space-y-0.5">{Object.entries(erros).slice(0, 12).map(([k, m]) => <li key={k}><button type="button" className="underline text-left" onClick={() => focarErro(k)}>{rotuloErro(k)}: {m}</button></li>)}</ul>
          )}
          {mudouFora && <Button variant="secondary" size="sm" onClick={() => void carregar()} data-recarregar-planilha>Recarregar</Button>}
        </div>
      )}

      {!caps.length && (
        <div className="card py-10 text-center space-y-1" data-planilha-vazia>
          <p className="text-sm font-medium text-ink">{planilha === "CONTRATO" ? "Sem planilha do contrato" : "Sem planilha de custo"}</p>
          {planilha === "CONTRATO" && totalEtapas !== null && <p className="text-xs text-ink-muted" data-total-etapas>A obra usa as etapas com valor: {reais(totalEtapas)}</p>}
        </div>
      )}

      {/* Computador: a grade */}
      {caps.length > 0 && (
        <div className="hidden md:block card overflow-auto max-h-[70vh]" data-grade>
          <table className="w-full text-sm border-collapse min-w-[980px]">
            <thead className="sticky top-0 z-10 bg-surface-alt text-xs text-ink-muted uppercase tracking-wide">
              <tr>
                <th className="text-left px-2 py-2 w-20">Código</th>
                <th className="text-left px-2 py-2">Descrição</th>
                <th className="text-left px-2 py-2 w-16">Unid.</th>
                <th className="text-right px-2 py-2 w-24">Quantidade</th>
                <th className="text-right px-2 py-2 w-28">{planilha === "CONTRATO" ? "Preço unit." : "Custo unit."}</th>
                <th className="text-right px-2 py-2 w-32">Total</th>
                {planilha === "CONTRATO" && <th className="text-left px-2 py-2 w-36">Etapa</th>}
                {editavel && <th className="w-[5.5rem]" aria-label="Ações" />}
              </tr>
            </thead>
            {caps.map((c, ci) => (
              <tbody key={c.chave} data-capitulo={ci}>
                <tr className="bg-surface-alt/60 border-t border-surface-border">
                  <td className="px-1 py-1"><input value={c.codigo} onChange={(e) => setCap(ci, "codigo", e.target.value)} readOnly={!editavel} aria-label={`Código do capítulo ${ci + 1}`} className={cn(celula, "font-semibold")} data-cap={`${ci}-codigo`} /></td>
                  <td className="px-1 py-1" colSpan={4}>
                    <input value={c.nome} onChange={(e) => setCap(ci, "nome", e.target.value)} readOnly={!editavel} placeholder="Nome do capítulo" aria-label={`Nome do capítulo ${ci + 1}`}
                      aria-invalid={!!erros[chaveErro(ci, null, "nome")] || undefined} title={erros[chaveErro(ci, null, "nome")]} className={cn(celula, "font-semibold", comErro(chaveErro(ci, null, "nome")))} data-cap={`${ci}-nome`} />
                  </td>
                  <td className="px-2 py-1 text-right font-semibold tabular-nums" data-subtotal={ci}>{reais(subtotal(c))}</td>
                  {planilha === "CONTRATO" && <td />}
                  {editavel && (
                    <td className="px-1 whitespace-nowrap text-right">
                      <button type="button" onClick={() => moverCapitulo(ci, -1)} disabled={ci === 0} aria-label="Subir capítulo" className="p-1 rounded text-ink-muted hover:bg-surface-alt disabled:opacity-30"><ArrowUp className="w-4 h-4" aria-hidden /></button>
                      <button type="button" onClick={() => moverCapitulo(ci, 1)} disabled={ci === caps.length - 1} aria-label="Descer capítulo" className="p-1 rounded text-ink-muted hover:bg-surface-alt disabled:opacity-30"><ArrowDown className="w-4 h-4" aria-hidden /></button>
                      <button type="button" onClick={() => excluirCapitulo(ci)} aria-label="Excluir capítulo" className="p-1 rounded text-ink-muted hover:text-atrasado hover:bg-surface-alt" data-excluir-capitulo><Trash2 className="w-4 h-4" aria-hidden /></button>
                    </td>
                  )}
                </tr>
                {c.itens.map((i, ii) => (
                  <tr key={i.chave} className="border-t border-surface-border/60 hover:bg-surface-alt/30" data-item={`${ci}-${ii}`}>
                    {COLUNAS_GRADE.map((col) => {
                      const k = chaveErro(ci, ii, col);
                      const numerica = col === "quantidade" || col === "valorUnitario";
                      return (
                        <td key={col} className="px-1 py-0.5">
                          <input value={i[col]} onChange={(e) => setItem(ci, ii, col, e.target.value)} readOnly={!editavel}
                            onKeyDown={(e) => aoTeclar(e, ci, ii, col)} onPaste={(e) => editavel && aoColar(e, ci, ii, col)}
                            inputMode={numerica ? "decimal" : undefined} aria-label={`${ROTULO_COL[col]}, linha ${ii + 1} de ${c.nome || `capítulo ${ci + 1}`}`}
                            aria-invalid={!!erros[k] || undefined} title={erros[k]} className={cn(celula, numerica && "text-right tabular-nums", comErro(k))} data-cel={`${ci}-${ii}-${col}`} />
                        </td>
                      );
                    })}
                    <td className="px-2 text-right tabular-nums text-ink-muted" data-total-item>{reais(totalItem({ quantidade: numDe(i.quantidade) ?? 0, valorUnitario: numDe(i.valorUnitario) ?? 0 }))}</td>
                    {planilha === "CONTRATO" && (
                      <td className="px-1 py-0.5">
                        <select value={i.etapaId} onChange={(e) => setItem(ci, ii, "etapaId", e.target.value)} disabled={!editavel} aria-label={`Etapa, linha ${ii + 1}`}
                          onKeyDown={(e) => { if (e.key === "Enter") aoTeclar(e, ci, ii, "etapaId"); }} aria-invalid={!!erros[chaveErro(ci, ii, "etapaId")] || undefined}
                          title={erros[chaveErro(ci, ii, "etapaId")]} className={cn(celula, "pr-6", comErro(chaveErro(ci, ii, "etapaId")))} data-cel={`${ci}-${ii}-etapaId`}>
                          <option value="">—</option>
                          {etapas.map((et) => <option key={et.id} value={et.id}>{et.nome}</option>)}
                        </select>
                      </td>
                    )}
                    {editavel && (
                      <td className="px-1 whitespace-nowrap text-right">
                        <button type="button" onClick={() => moverItem(ci, ii, -1)} disabled={ii === 0} aria-label="Subir item" tabIndex={-1} className="p-1 rounded text-ink-muted hover:bg-surface-alt disabled:opacity-30"><ArrowUp className="w-4 h-4" aria-hidden /></button>
                        <button type="button" onClick={() => moverItem(ci, ii, 1)} disabled={ii === c.itens.length - 1} aria-label="Descer item" tabIndex={-1} className="p-1 rounded text-ink-muted hover:bg-surface-alt disabled:opacity-30"><ArrowDown className="w-4 h-4" aria-hidden /></button>
                        <button type="button" onClick={() => mudar((x) => x.map((cc, k) => (k === ci ? { ...cc, itens: cc.itens.filter((_, j) => j !== ii) } : cc)))} aria-label="Excluir item" tabIndex={-1}
                          className="p-1 rounded text-ink-muted hover:text-atrasado hover:bg-surface-alt" data-excluir-item><Trash2 className="w-4 h-4" aria-hidden /></button>
                      </td>
                    )}
                  </tr>
                ))}
                {editavel && (
                  <tr><td colSpan={planilha === "CONTRATO" ? 8 : 7} className="px-2 py-1">
                    <button type="button" onClick={() => { mudar((x) => x.map((cc, k) => (k === ci ? { ...cc, itens: [...cc.itens, itemVazio()] } : cc))); focar(ci, c.itens.length, "codigo"); }}
                      className="text-xs font-medium text-acento hover:underline" data-novo-item={ci}>Adicionar item</button>
                  </td></tr>
                )}
              </tbody>
            ))}
          </table>
        </div>
      )}

      {/* Celular: só leitura, com os totais */}
      {caps.length > 0 && (
        <div className="md:hidden space-y-3" data-planilha-leitura>
          {caps.map((c, ci) => (
            <section key={c.chave} className="card p-3 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink break-words">{c.codigo ? `${c.codigo} ` : ""}{c.nome}</h3>
                <span className="text-sm font-semibold tabular-nums shrink-0">{reais(subtotal(c))}</span>
              </div>
              <ul className="divide-y divide-surface-border">
                {c.itens.filter((i) => !vazioItem(i)).map((i) => (
                  <li key={i.chave} className="py-1.5 text-sm">
                    <p className="text-ink break-words">{i.codigo ? <span className="text-ink-muted">{i.codigo} </span> : null}{i.descricao}</p>
                    <p className="text-xs text-ink-muted tabular-nums">{i.quantidade || "0"} {i.unidade} × {reais(numDe(i.valorUnitario) ?? 0)} = <strong className="text-ink">{reais(totalItem({ quantidade: numDe(i.quantidade) ?? 0, valorUnitario: numDe(i.valorUnitario) ?? 0 }))}</strong></p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="text-sm text-right">Total <strong className="tabular-nums">{reais(total)}</strong></p>
        </div>
      )}

      {editavel && (
        <div className="hidden md:flex items-center justify-between gap-2 sticky bottom-0 bg-surface-alt/90 backdrop-blur py-2" data-barra-salvar>
          <Button variant="secondary" onClick={() => { mudar((c) => [...c, { chave: nova(), id: null, codigo: "", nome: "", grupo: null, itens: [itemVazio()] }]); setTimeout(() => raiz.current?.querySelector<HTMLElement>(`[data-cap="${caps.length}-nome"]`)?.focus(), 0); }} data-novo-capitulo>
            <Plus className="w-4 h-4" aria-hidden /> Novo capítulo
          </Button>
          <div className="flex items-center gap-2">
            {sujo && <Button variant="ghost" onClick={() => void carregar()} data-descartar-planilha>Descartar</Button>}
            <Button onClick={salvar} loading={salvando} disabled={!sujo} data-salvar-planilha>Salvar planilha</Button>
          </div>
        </div>
      )}

      {dialogo === "importar" && <ImportarPlanilhaObra base={base} temItens={temItens} onFechar={() => setDialogo(null)}
        onAplicar={(novos, substituir) => { mudar((c) => (substituir ? doServidor(novos) : [...c, ...doServidor(novos)])); setDialogo(null); toast("Itens na planilha. Confira e salve.", "info"); }} />}
      {dialogo === "copiar" && <CopiarPlanilha base={base} planilha={planilha} temItens={temItens} onFechar={() => setDialogo(null)} onCopiado={() => { setDialogo(null); void carregar(); router.refresh(); }} />}
    </div>
  );
}

/* ───────── importar do Excel ───────── */

interface Previa { colunas: { cabecalho: string[]; ligadas: Record<string, string | null>; faltando: string[] }; capitulos: CapituloGrade[]; erros: { linha: number; campo: string; mensagem: string }[]; ignoradas: number; total: number; itens: number }

function ImportarPlanilhaObra({ base, temItens, onFechar, onAplicar }: { base: string; temItens: boolean; onFechar: () => void; onAplicar: (caps: CapituloGrade[], substituir: boolean) => void }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [ligando, setLigando] = useState(false);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [modo, setModo] = useState<"ACRESCENTAR" | "SUBSTITUIR">("ACRESCENTAR");

  async function ler(ligadas?: Record<string, string | null>) {
    if (!arquivo) { setErro("Escolha o arquivo."); return; }
    setOcupado(true); setErro("");
    try {
      const fd = new FormData(); fd.append("arquivo", arquivo); if (ligadas) fd.append("ligadas", JSON.stringify(ligadas));
      const res = await fetch(`${base}/importar`, { method: "POST", body: fd });
      const d = await res.json().catch(() => null);
      if (!res.ok) { setErro(d?.erro ?? "Não foi possível ler o arquivo."); return; }
      setPrevia(d); setLigando(d.colunas.faltando.length > 0);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Importar planilha" tamanho="lg">
      <div className="space-y-4" data-importar-dialogo>
        <FormField label="Arquivo (xlsx ou csv)" required name="arquivo" error={erro || undefined}>
          <input type="file" accept=".xlsx,.csv" onChange={(e) => { setArquivo(e.target.files?.[0] ?? null); setPrevia(null); setErro(""); }}
            className="block w-full text-sm text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-surface-alt file:px-3 file:py-2 file:text-sm file:font-medium file:text-ink" data-arquivo-planilha />
        </FormField>
        {!previa && <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onFechar}>Cancelar</Button><Button onClick={() => ler()} loading={ocupado} disabled={!arquivo} data-ler-arquivo>Ler arquivo</Button></div>}
        {previa && ligando && (
          <LigarColunas colunas={COLUNAS_LIGAR} ligar={previa.colunas} ocupado={ocupado} onAplicar={(l) => ler(l)} onCancelar={() => setLigando(false)} />
        )}
        {previa && !ligando && (
          <div className="space-y-3" data-previa-importacao>
            <p className="text-sm text-ink" data-resumo-importacao>
              <strong>{previa.itens}</strong> {previa.itens === 1 ? "item" : "itens"} em <strong>{previa.capitulos.length}</strong> {previa.capitulos.length === 1 ? "capítulo" : "capítulos"} · total {reais(previa.total)}
              {previa.erros.length > 0 && <span className="text-atrasado-texto"> · {previa.erros.length} {previa.erros.length === 1 ? "linha com erro" : "linhas com erro"} (ficam de fora)</span>}
              {" · "}<button type="button" className="text-acento hover:underline" onClick={() => setLigando(true)} data-trocar-ligacao>Ligar colunas</button>
            </p>
            {previa.erros.length > 0 && (
              <ul className="text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2 max-h-40 overflow-y-auto space-y-0.5" data-erros-importacao>
                {previa.erros.slice(0, 50).map((e) => <li key={`${e.linha}-${e.campo}`}>Linha {e.linha}: {e.mensagem}</li>)}
              </ul>
            )}
            <ul className="text-sm border border-surface-border rounded-lg divide-y divide-surface-border max-h-60 overflow-y-auto" data-capitulos-importados>
              {previa.capitulos.map((c, i) => (
                <li key={i} className="px-3 py-1.5 flex justify-between gap-2"><span className="text-ink break-words">{c.nome}</span><span className="text-ink-muted tabular-nums shrink-0">{c.itens.length} {c.itens.length === 1 ? "item" : "itens"}</span></li>
              ))}
            </ul>
            {temItens && (
              <fieldset className="flex flex-wrap gap-4 text-sm" data-modo-importacao>
                <label className="inline-flex items-center gap-2"><input type="radio" checked={modo === "ACRESCENTAR"} onChange={() => setModo("ACRESCENTAR")} /> Acrescentar ao que já existe</label>
                <label className="inline-flex items-center gap-2"><input type="radio" checked={modo === "SUBSTITUIR"} onChange={() => setModo("SUBSTITUIR")} data-substituir /> Substituir a planilha</label>
              </fieldset>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
              <Button onClick={() => onAplicar(previa.capitulos, modo === "SUBSTITUIR")} disabled={!previa.itens} data-aplicar-importacao>Pôr na planilha</Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ───────── copiar de outra obra ───────── */

function CopiarPlanilha({ base, planilha, temItens, onFechar, onCopiado }: { base: string; planilha: Planilha; temItens: boolean; onFechar: () => void; onCopiado: () => void }) {
  const [obras, setObras] = useState<{ id: string; numero: string; titulo: string; itens: number }[] | null>(null);
  const [origem, setOrigem] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    fetch(`${base}?origens=1`, { cache: "no-store" }).then((r) => r.json()).then((d) => setObras(d.obras ?? [])).catch(() => setErro("Sem conexão. Tente de novo."));
  }, [base]);
  async function copiar() {
    if (!origem) { setErro("Escolha a obra."); return; }
    if (temItens && !(await confirmar({ titulo: "Substituir a planilha?", mensagem: `A ${LABEL_PLANILHA[planilha].toLowerCase()} atual sai e entra a da obra escolhida.`, confirmarTexto: "Substituir", perigo: true }))) return;
    setOcupado(true); setErro("");
    try {
      const res = await fetch(`${base}/copiar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ origemId: origem }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { setErro(d?.erro ?? "Não foi possível copiar."); return; }
      toast(`${d.itens} itens copiados.`); onCopiado();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Copiar de outra obra" tamanho="sm">
      <div className="space-y-4" data-copiar-planilha>
        {obras === null ? <p className="text-sm text-ink-muted">Carregando…</p> : !obras.length ? <p className="text-sm text-ink-muted" data-sem-origens>Nenhuma outra obra tem esta planilha.</p> : (
          <FormField label="Obra" required name="origemId" error={erro || undefined}>
            <Select value={origem} onChange={(e) => { setOrigem(e.target.value); setErro(""); }} aria-label="Obra de onde copiar" data-origem-planilha>
              <option value="">Escolha a obra</option>
              {obras.map((o) => <option key={o.id} value={o.id}>{o.numero} {o.titulo} ({o.itens} itens)</option>)}
            </Select>
          </FormField>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          {!!obras?.length && <Button onClick={copiar} loading={ocupado} data-confirmar-copiar>Copiar</Button>}
        </div>
      </div>
    </Modal>
  );
}
