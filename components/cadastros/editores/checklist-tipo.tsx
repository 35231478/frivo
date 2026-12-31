"use client";

import { ExcluirRegistro } from "@/components/exclusao/excluir-registro";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Calculator, Camera, Check, Gauge, Layers, ListChecks, MessageSquareText, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Dica } from "@/components/ui/dica";
import { cn } from "@/lib/utils";
import { ROTULO_TIPO_RESPOSTA, TIPOS_RESPOSTA, UNIDADES_SUGERIDAS, type TipoRespostaItem } from "@/lib/checklist/tipo";
import { NOME_GERAL, TEXTO_GERAL, textoValePara } from "@/lib/checklist/modelos";
import { listaPronta, NOME_SERVICO_PRONTO, resumoDaLista, SERVICOS_PRONTOS, type ServicoPronto } from "@/lib/checklist/prontos";
import { confirmar } from "@/components/ui/avisos";
import { Select } from "@/components/ui/select";
import {
  aplicarFaixasSugeridas, ehCalculada, GASES, GRANDEZA, grandezaDoItem, NOME_GAS, type Gas, type Grandeza, type MudancaFaixa,
} from "@/lib/checklist/faixas";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

interface ItemTela {
  chave: string; id?: string; texto: string; pedirFoto: boolean; pedirObservacao: boolean; respostas?: number;
  tipoResposta: TipoRespostaItem; unidade: string | null;
  /** Tipo gravado (mudar = item novo; o antigo sai com as respostas dele) */
  tipoOriginal?: TipoRespostaItem;
  /** Medição: o que mede (ΔT = calculado) e a faixa esperada (texto do campo, "8,5") */
  grandeza: Grandeza | null; minTxt: string; maxTxt: string;
}
type Sugestao = Omit<ItemTela, "chave" | "id" | "respostas" | "tipoOriginal" | "minTxt" | "maxTxt"> & { valorMin?: number | null; valorMax?: number | null };

let seq = 0;
const novaChave = () => `n${++seq}`;
const txt = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n).replace(".", ","));
/** "8,5" → 8.5; vazio → null; inválido → NaN */
export const lerFaixa = (t: string) => {
  const s = t.trim();
  if (!s) return null;
  const normal = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  return /^-?\d+(\.\d+)?$/.test(normal) ? Number(normal) : Number.NaN;
};
const daApi = (i: {
  id: string; texto: string; pedirFoto: boolean; pedirObservacao: boolean; respostas?: number; tipoResposta?: TipoRespostaItem; unidade?: string | null;
  grandeza?: string | null; valorMin?: number | null; valorMax?: number | null;
}): ItemTela => ({
  chave: i.id, id: i.id, texto: i.texto, pedirFoto: i.pedirFoto, pedirObservacao: i.pedirObservacao, respostas: i.respostas, tipoResposta: i.tipoResposta ?? "OK_ATENCAO_NA",
  unidade: i.unidade ?? null, tipoOriginal: i.tipoResposta ?? "OK_ATENCAO_NA",
  grandeza: grandezaDoItem({ texto: i.texto, tipoResposta: i.tipoResposta ?? "OK_ATENCAO_NA", grandeza: i.grandeza }), minTxt: txt(i.valorMin), maxTxt: txt(i.valorMax),
});
const deSugestao = (s: Sugestao): ItemTela => ({ chave: novaChave(), ...s, grandeza: s.grandeza ?? null, minTxt: txt(s.valorMin), maxTxt: txt(s.valorMax) });

/**
 * Aba "Checklist" do tipo de equipamento: os itens que CADA equipamento deste tipo responde na OS
 * (OK · Atenção · Não se aplica, ou MEDIÇÃO: número + unidade, que o técnico só registra), com "pede
 * foto" / "pede observação". Adicionar, remover e reordenar; grava a lista inteira. Item removido sai
 * das próximas OS — as respostas antigas ficam no histórico. Trocar o tipo de resposta = item novo.
 */
export function ChecklistTipo({ tipoId, podeEditar }: { tipoId: string; podeEditar: boolean }) {
  const [itens, setItens] = useState<ItemTela[] | null>(null);
  const [sugestao, setSugestao] = useState<Sugestao[]>([]);
  const [sujo, setSujo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [faixas, setFaixas] = useState(false);
  // D10: o modelo em edição (null = o geral), os modelos do tipo e os tipos de OS da empresa
  const [modeloId, setModeloId] = useState<string | null>(null);
  const [modelos, setModelos] = useState<ModeloTela[]>([]);
  const [tiposOs, setTiposOs] = useState<TipoOsOpcao[]>([]);
  // A chave do tipo de fábrica (split, câmara fria…): decide as listas prontas
  const [chaveEnum, setChaveEnum] = useState<string | null>(null);
  const [recarga, setRecarga] = useState(0);
  const [editandoModelo, setEditandoModelo] = useState<ModeloTela | "novo" | null>(null);

  // Erro de leitura: o editor não abre (uma lista vazia salva apagaria o checklist guardado)
  const [erroLeitura, setErroLeitura] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    setItens(null); setErroLeitura(null);
    (async () => {
      try {
        const r = await fetch(`/api/tipos-equipamento/${tipoId}/checklist${modeloId ? `?modelo=${modeloId}` : ""}`);
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        if (!r.ok || !d || !Array.isArray(d.itens)) { setErroLeitura((d && typeof d.erro === "string" && d.erro) || "Não foi possível carregar o checklist. Tente de novo."); return; }
        setItens(d.itens.map(daApi));
        setSugestao(Array.isArray(d.sugestao) ? d.sugestao : []);
        setModelos(Array.isArray(d.modelos) ? d.modelos : []);
        setTiposOs(Array.isArray(d.tiposOs) ? d.tiposOs : []);
        setChaveEnum(typeof d.tipo?.chaveEnum === "string" ? d.tipo.chaveEnum : null);
        setSujo(false);
      } catch { if (vivo) setErroLeitura("Sem conexão. Tente de novo."); }
    })();
    return () => { vivo = false; };
  }, [tipoId, modeloId, recarga]);

  /** Trocar de modelo com alteração não salva: pergunta antes (a lista não salva se perderia) */
  async function escolherModelo(id: string | null) {
    if (id === modeloId) return;
    if (sujo && !(await confirmar({ titulo: "Alterações não salvas", mensagem: "O checklist deste modelo tem alterações não salvas. Trocar de modelo e descartar?", confirmarTexto: "Descartar e trocar", perigo: true }))) return;
    setMsg(null); setModeloId(id);
  }
  const modeloAtual = modelos.find((m) => m.id === modeloId) ?? null;

  const mudar = (f: (l: ItemTela[]) => ItemTela[]) => { setItens((l) => f(l ?? [])); setSujo(true); setMsg(null); };
  const editar = (i: number, patch: Partial<ItemTela>) => mudar((l) => l.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const mover = (i: number, d: -1 | 1) => mudar((l) => {
    const j = i + d;
    if (j < 0 || j >= l.length) return l;
    const n = [...l];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });

  async function salvar() {
    if (!itens) return;
    const vazio = itens.findIndex((i) => i.texto.trim().length < 2);
    if (vazio >= 0) { setMsg({ tipo: "erro", texto: `Item ${vazio + 1}: escreva o texto do item.` }); return; }
    const semUnidade = itens.findIndex((i) => i.tipoResposta === "MEDICAO" && !(i.unidade ?? "").trim());
    if (semUnidade >= 0) { setMsg({ tipo: "erro", texto: `Item ${semUnidade + 1}: informe a unidade da medição (ex.: psi, °C, A).` }); return; }
    const faixaRuim = itens.findIndex((i) => i.tipoResposta === "MEDICAO" && (Number.isNaN(lerFaixa(i.minTxt)) || Number.isNaN(lerFaixa(i.maxTxt))));
    if (faixaRuim >= 0) { setMsg({ tipo: "erro", texto: `Item ${faixaRuim + 1}: faixa com número inválido (use vírgula para decimais).` }); return; }
    const invertida = itens.findIndex((i) => { const [a, b] = [lerFaixa(i.minTxt), lerFaixa(i.maxTxt)]; return i.tipoResposta === "MEDICAO" && a !== null && b !== null && a > b; });
    if (invertida >= 0) { setMsg({ tipo: "erro", texto: `Item ${invertida + 1}: o mínimo da faixa não pode passar do máximo.` }); return; }
    setSalvando(true); setMsg(null);
    try {
      const res = await fetch(`/api/tipos-equipamento/${tipoId}/checklist${modeloId ? `?modelo=${modeloId}` : ""}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itens: itens.map((i) => ({
            ...(i.id && { id: i.id }), texto: i.texto, tipoResposta: i.tipoResposta, pedirFoto: i.pedirFoto, pedirObservacao: i.pedirObservacao,
            ...(i.tipoResposta === "MEDICAO" && {
              unidade: (i.unidade ?? "").trim(), grandeza: i.grandeza, valorMin: lerFaixa(i.minTxt), valorMax: lerFaixa(i.maxTxt),
            }),
          })),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg({ tipo: "erro", texto: d.erro ?? "Não foi possível salvar o checklist. Tente de novo." }); return; }
      setItens(d.itens.map(daApi)); setSujo(false);
      if (Array.isArray(d.modelos)) setModelos(d.modelos);
      setMsg({ tipo: "ok", texto: "Checklist salvo. Vale para as próximas respostas das OS." });
    } catch {
      setMsg({ tipo: "erro", texto: "Sem conexão. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  const barra = (
    <BarraModelos modelos={modelos} tiposOs={tiposOs} modeloId={modeloId} podeEditar={podeEditar}
      onEscolher={escolherModelo} onNovo={() => setEditandoModelo("novo")} onEditar={(m) => setEditandoModelo(m)} />
  );
  const modal = editandoModelo && (
    <ModalModelo tipoId={tipoId} chaveEnum={chaveEnum} tiposOs={tiposOs} modelo={editandoModelo === "novo" ? null : editandoModelo} temGeral={(modelos[0]?.itens ?? 0) > 0} modelos={modelos}
      onFechar={() => setEditandoModelo(null)}
      onSalvo={(id, texto) => { setEditandoModelo(null); setMsg({ tipo: "ok", texto }); if (id !== undefined && id !== modeloId) setModeloId(id); else setRecarga((n) => n + 1); }} />
  );

  if (erroLeitura) {
    return (
      <div className="space-y-3">
        {barra}
        <ErroAoCarregar oque="o checklist" motivo={erroLeitura} onTentar={() => setRecarga((n) => n + 1)} data-checklist-erro />
        {modal}
      </div>
    );
  }
  if (!itens) return <div className="space-y-3">{barra}<p className="text-sm text-ink-muted py-4">Carregando…</p>{modal}</div>;

  return (
    <div className="space-y-3" data-checklist-tipo>
      {barra}
      {modeloAtual && modeloAtual.id && !modeloAtual.ativo && (
        <p className="text-xs rounded-lg px-3 py-2 bg-surface-linha text-ink-muted" data-modelo-inativo>
          Modelo inativo: não vale para as próximas OS.
        </p>
      )}
      <p className="text-xs text-ink-muted flex items-center gap-1">
        Os itens que cada equipamento deste tipo responde na OS.
        <Dica rotulo="Checklist do equipamento" lado="direita" texto="A resposta é OK, Atenção ou Não se aplica; na medição, o número com a unidade. Fora da faixa esperada, o app só alerta. A OS conclui com todos respondidos. Atenção pede foto e observação." />
      </p>

      {itens.length === 0 && (
        <div className="rounded-lg border border-dashed border-surface-border p-4 text-center space-y-2" data-checklist-vazio>
          <ListChecks className="w-6 h-6 text-ink-subtle mx-auto" />
          <p className="text-sm text-ink-muted">{modeloId ? "Este modelo ainda não tem itens." : "Este tipo ainda não tem checklist."}</p>
          {podeEditar && sugestao.length > 0 && (
            <Button type="button" variant="secondary" data-usar-sugestao
              onClick={() => mudar(() => sugestao.map(deSugestao))}>
              <Sparkles className="w-4 h-4" /> Usar checklist sugerido ({sugestao.length} itens)
            </Button>
          )}
        </div>
      )}

      {podeEditar && itens.some((i) => i.tipoResposta === "MEDICAO") && (
        <div className="flex justify-end">
          <Button type="button" variant="secondary" size="sm" onClick={() => setFaixas(true)} data-aplicar-faixas>
            <Gauge className="w-4 h-4" /> Aplicar faixas sugeridas
          </Button>
        </div>
      )}

      <ol className="space-y-2">
        {itens.map((it, i) => (
          <li key={it.chave} className="rounded-lg border border-surface-border bg-white p-2.5 space-y-2" data-item-checklist={i + 1}>
            <div className="flex items-start gap-2">
              <span className="text-xs font-semibold text-ink-muted w-5 pt-2.5 text-right shrink-0">{i + 1}.</span>
              <Input value={it.texto} onChange={(e) => editar(i, { texto: e.target.value })} disabled={!podeEditar} maxLength={300}
                aria-label={`Texto do item ${i + 1}`} name={`item-${i + 1}`} placeholder="Ex.: Limpeza dos filtros de ar" />
              {podeEditar && (
                <div className="flex items-center shrink-0">
                  <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} className="p-1.5 text-ink-subtle hover:text-ink disabled:opacity-30" aria-label={`Subir item ${i + 1}`}><ArrowUp className="w-4 h-4" /></button>
                  <button type="button" onClick={() => mover(i, 1)} disabled={i === itens.length - 1} className="p-1.5 text-ink-subtle hover:text-ink disabled:opacity-30" aria-label={`Descer item ${i + 1}`}><ArrowDown className="w-4 h-4" /></button>
                  <button type="button" onClick={() => mudar((l) => l.filter((_, j) => j !== i))} className="p-1.5 text-ink-subtle hover:text-atrasado" aria-label={`Excluir item ${i + 1}`}><Trash2 className="w-4 h-4" /></button>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pl-7 text-xs">
              <label className="inline-flex items-center gap-1.5 text-ink-muted">
                Resposta
                <select disabled={!podeEditar} value={it.tipoResposta} className="rounded border border-surface-border bg-white px-1.5 py-0.5 text-xs text-ink" aria-label={`Tipo de resposta do item ${i + 1}`}
                  onChange={(e) => editar(i, {
                    tipoResposta: e.target.value as TipoRespostaItem, unidade: e.target.value === "MEDICAO" ? it.unidade ?? "" : null,
                    // T2 (12): no texto longo a resposta já é o texto (sem a observação à parte)
                    ...(e.target.value === "TEXTO_LONGO" && { pedirObservacao: false }),
                  })}>
                  {TIPOS_RESPOSTA.map((t) => <option key={t} value={t}>{ROTULO_TIPO_RESPOSTA[t]}</option>)}
                </select>
              </label>
              {it.tipoResposta === "MEDICAO" && (
                <label className="inline-flex items-center gap-1.5 text-ink-muted">
                  Unidade
                  <input list="unidades-medicao" value={it.unidade ?? ""} disabled={!podeEditar} maxLength={20} placeholder="psi" onChange={(e) => editar(i, { unidade: e.target.value })}
                    className="w-20 rounded border border-surface-border bg-white px-1.5 py-0.5 text-xs text-ink" aria-label={`Unidade do item ${i + 1}`} />
                </label>
              )}
              {it.tipoResposta === "MEDICAO" && (
                <span className="inline-flex items-center gap-1.5 text-ink-muted" data-faixa-item={i + 1}>
                  Faixa esperada
                  <input inputMode="decimal" value={it.minTxt} disabled={!podeEditar} placeholder="mín." onChange={(e) => editar(i, { minTxt: e.target.value })}
                    className="w-16 rounded border border-surface-border bg-white px-1.5 py-0.5 text-xs text-ink" aria-label={`Mínimo esperado do item ${i + 1}`} />
                  a
                  <input inputMode="decimal" value={it.maxTxt} disabled={!podeEditar} placeholder="máx." onChange={(e) => editar(i, { maxTxt: e.target.value })}
                    className="w-16 rounded border border-surface-border bg-white px-1.5 py-0.5 text-xs text-ink" aria-label={`Máximo esperado do item ${i + 1}`} />
                  {it.unidade}
                </span>
              )}
              {it.tipoResposta === "MEDICAO" && ehCalculada(it.grandeza) && (
                <span className="inline-flex items-center gap-1 text-primary-700" data-calculada-item={i + 1}>
                  <Calculator className="w-3.5 h-3.5" /> Calculado no app: {GRANDEZA[GRANDEZA[it.grandeza!].calculo![0]].nome.toLocaleLowerCase("pt-BR")} − {GRANDEZA[GRANDEZA[it.grandeza!].calculo![1]].nome.toLocaleLowerCase("pt-BR")}
                </span>
              )}
              {!!it.id && !!it.respostas && it.tipoOriginal !== it.tipoResposta && (
                <span className="text-atencao-texto" data-aviso-troca-tipo>Mudar o tipo cria um item novo. O histórico fica.</span>
              )}
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={it.pedirFoto} disabled={!podeEditar} onChange={(e) => editar(i, { pedirFoto: e.target.checked })} className="accent-primary-600" name={`foto-${i + 1}`} />
                <Camera className="w-3.5 h-3.5 text-ink-muted" /> Pede foto
              </label>
              {it.tipoResposta !== "TEXTO_LONGO" && <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={it.pedirObservacao} disabled={!podeEditar} onChange={(e) => editar(i, { pedirObservacao: e.target.checked })} className="accent-primary-600" name={`obs-${i + 1}`} />
                <MessageSquareText className="w-3.5 h-3.5 text-ink-muted" /> Pede observação
              </label>}
              {!!it.respostas && <span className="text-ink-subtle">já respondido em {it.respostas} atendimento{it.respostas === 1 ? "" : "s"}</span>}
            </div>
          </li>
        ))}
      </ol>

      {msg && <p role={msg.tipo === "erro" ? "alert" : "status"} className={cn("text-sm rounded-lg px-3 py-2 border", msg.tipo === "ok" ? "bg-success-50 border-success-200 text-success-700" : "bg-atrasado-claro border-atrasado/20 text-atrasado-texto")}>{msg.texto}</p>}

      {podeEditar && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={() => mudar((l) => [...l, { chave: novaChave(), texto: "", pedirFoto: false, pedirObservacao: false, tipoResposta: "OK_ATENCAO_NA", unidade: null, grandeza: null, minTxt: "", maxTxt: "" }])} data-adicionar-item>
            <Plus className="w-4 h-4" /> Adicionar item
          </Button>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {sujo && <span className="text-xs text-atencao-texto">Alterações não salvas</span>}
            {/* Tira todos os itens da tela; só vale ao salvar, como a lixeira de cada item */}
            {itens.length > 1 && (
              <Button type="button" variant="ghost" onClick={() => mudar(() => [])} data-excluir-itens>
                <Trash2 className="w-4 h-4" /> Excluir todos os itens
              </Button>
            )}
            <Button type="button" onClick={salvar} loading={salvando} disabled={!sujo} data-salvar-checklist>
              <Check className="w-4 h-4" /> Salvar checklist
            </Button>
          </div>
        </div>
      )}
      <p className="text-[11px] text-ink-subtle">Item removido sai das próximas OS. O histórico fica.</p>
      <datalist id="unidades-medicao">{UNIDADES_SUGERIDAS.map((u) => <option key={u} value={u} />)}</datalist>
      {faixas && <ModalFaixas itens={itens} onFechar={() => setFaixas(false)} onAplicar={(l) => { mudar(() => l); setFaixas(false); setMsg({ tipo: "ok", texto: "Faixas aplicadas. Confira e salve o checklist." }); }} />}
      {modal}
    </div>
  );
}

/* ───────── D10: modelos do checklist por tipo de OS ───────── */

interface ModeloTela { id: string | null; nome: string; tiposOsIds: string[]; ativo: boolean; itens: number }
interface TipoOsOpcao { id: string; nome: string; ativo: boolean }

/**
 * Os modelos do checklist deste tipo: o GERAL (vale para todos os tipos de OS sem modelo próprio) e os extras
 * ("Vale para: Corretiva"). Escolher um mostra os itens dele logo abaixo, no mesmo editor.
 */
function BarraModelos({ modelos, tiposOs, modeloId, podeEditar, onEscolher, onNovo, onEditar }: {
  modelos: ModeloTela[]; tiposOs: TipoOsOpcao[]; modeloId: string | null; podeEditar: boolean;
  onEscolher: (id: string | null) => void; onNovo: () => void; onEditar: (m: ModeloTela) => void;
}) {
  const atual = modelos.find((m) => m.id === modeloId) ?? null;
  return (
    <div className="rounded-lg border border-surface-border bg-surface-linha/40 p-2.5 space-y-2" data-modelos-checklist>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
          <Layers className="w-3.5 h-3.5" /> Modelos
          <Dica rotulo="Checklist por tipo de OS" texto="O Geral vale para todos os tipos de OS; um modelo extra (ex.: Corretiva curto) vale só para os tipos dele. A OS já iniciada não troca de checklist." />
        </span>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Modelo do checklist">
          {modelos.map((m) => (
            <button key={m.id ?? "geral"} type="button" role="radio" aria-checked={m.id === modeloId} onClick={() => onEscolher(m.id)}
              data-modelo={m.id ?? "geral"}
              className={cn("min-h-[36px] rounded-full border px-3 py-1 text-xs font-semibold", m.id === modeloId ? "bg-acento text-white border-acento" : "bg-white text-ink border-surface-border",
                !m.ativo && m.id !== modeloId && "text-ink-subtle line-through")}>
              {m.nome} <span className={cn("font-normal", m.id === modeloId ? "text-white/80" : "text-ink-subtle")}>· {m.itens}</span>
            </button>
          ))}
        </div>
        {podeEditar && (
          <Button type="button" variant="secondary" size="sm" onClick={onNovo} data-novo-modelo>
            <Plus className="w-3.5 h-3.5" /> Novo modelo
          </Button>
        )}
      </div>
      {atual && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs" data-vale-para>
          <span className="text-ink-muted">{atual.id ? textoValePara(atual.tiposOsIds, tiposOs) : TEXTO_GERAL}</span>
          {podeEditar && atual.id && (
            <button type="button" onClick={() => onEditar(atual)} className="inline-flex items-center gap-1 min-h-[32px] font-semibold text-primary-700 hover:underline" data-editar-modelo>
              <Pencil className="w-3.5 h-3.5" /> Editar modelo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Criar ou editar um modelo: nome, "Vale para os tipos de OS…" e (ao criar) começar com a cópia do geral; inativar/reativar */
function ModalModelo({ tipoId, chaveEnum, tiposOs, modelo, temGeral, modelos, onFechar, onSalvo }: {
  tipoId: string; chaveEnum: string | null; tiposOs: TipoOsOpcao[]; modelo: ModeloTela | null; temGeral: boolean; modelos: ModeloTela[];
  onFechar: () => void; onSalvo: (id: string | null | undefined, texto: string) => void;
}) {
  const [nome, setNome] = useState(modelo?.nome ?? "");
  const [tipos, setTipos] = useState<string[]>(modelo?.tiposOsIds ?? []);
  // Com o que o modelo novo começa: a cópia do geral, a lista pronta de um serviço, ou vazio
  const [inicio, setInicio] = useState<"GERAL" | "VAZIO" | ServicoPronto>(temGeral ? "GERAL" : "VAZIO");
  const pronto = inicio === "GERAL" || inicio === "VAZIO" ? null : inicio;
  function escolherInicio(v: typeof inicio) {
    // O nome acompanha a lista enquanto ninguém escreveu outro
    const eraSugerido = !nome.trim() || (!!pronto && nome === NOME_SERVICO_PRONTO[pronto]);
    if (eraSugerido) setNome(v === "GERAL" || v === "VAZIO" ? "" : NOME_SERVICO_PRONTO[v]);
    setInicio(v);
  }
  const erros = useErrosDoFormulario();
  const [salvando, setSalvando] = useState(false);
  const base = `/api/tipos-equipamento/${tipoId}/checklist/modelos`;
  const visiveis = tiposOs.filter((t) => t.ativo || tipos.includes(t.id));
  // Um tipo de OS vale em um modelo só: o que já está em OUTRO modelo ativo aparece travado, dizendo qual
  const emOutro = new Map(modelos.filter((m) => m.id && m.ativo && m.id !== modelo?.id).flatMap((m) => m.tiposOsIds.map((t) => [t, m.nome] as const)));

  async function enviar(url: string, metodo: "POST" | "PATCH", corpo: unknown) {
    setSalvando(true); erros.limparTudo();
    try {
      const r = await fetch(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível salvar o modelo. Tente de novo."); return null; }
      return d as { id?: string };
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); return null; } finally { setSalvando(false); }
  }
  async function salvar() {
    // Tudo o que falta de uma vez, cada erro no seu campo
    if (!erros.validar({
      ...(nome.trim().length < 2 && { nome: "Dê um nome ao modelo (ex.: Corretiva curto)." }),
      ...(!tipos.length && { tiposOsIds: "Escolha para quais tipos de OS o modelo vale." }),
    })) return;
    if (modelo?.id) {
      if (await enviar(`${base}/${modelo.id}`, "PATCH", { nome: nome.trim(), tiposOsIds: tipos })) onSalvo(undefined, "Modelo salvo.");
    } else {
      const d = await enviar(base, "POST", { nome: nome.trim(), tiposOsIds: tipos, copiarDoGeral: inicio === "GERAL", ...(pronto && { pronto }) });
      if (d?.id) onSalvo(d.id, pronto ? "Modelo criado com a lista pronta. Confira os itens e as faixas." : inicio === "GERAL" ? "Modelo criado com os itens do Geral. Tire o que a corretiva não precisa e salve." : "Modelo criado. Adicione os itens e salve.");
    }
  }
  async function alternarAtivo() {
    if (!modelo?.id) return;
    if (modelo.ativo && !(await confirmar({ titulo: "Inativar modelo", mensagem: `"${modelo.nome}" sai das próximas OS (elas voltam ao Geral); as que já começaram seguem com ele.`, confirmarTexto: "Inativar", perigo: true }))) return;
    if (await enviar(`${base}/${modelo.id}`, "PATCH", { ativo: !modelo.ativo })) onSalvo(undefined, modelo.ativo ? "Modelo inativado." : "Modelo reativado.");
  }

  return (
    <Modal aberto titulo={modelo?.id ? "Editar modelo de checklist" : "Novo modelo de checklist"} onFechar={onFechar}>
      <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="space-y-4" data-modal-modelo>
        <ResumoDeErros />
        {!modelo?.id && (
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-ink">Começar com</span>
            <Select value={inicio} onChange={(e) => escolherInicio(e.target.value as typeof inicio)} name="inicio-modelo" data-inicio-modelo>
              {temGeral && <option value="GERAL">Itens do {NOME_GERAL}</option>}
              <option value="VAZIO">Sem itens</option>
              <optgroup label="Listas prontas">
                {SERVICOS_PRONTOS.map((s) => <option key={s} value={s}>{NOME_SERVICO_PRONTO[s]}</option>)}
              </optgroup>
            </Select>
            {pronto && <span className="block text-xs text-ink-muted" data-resumo-pronto>{resumoDaLista(listaPronta(pronto, chaveEnum))}</span>}
          </label>
        )}
        <FormField label="Nome do modelo" name="nome" required>
          <Input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} placeholder="Ex.: Corretiva (curto)" name="nome-modelo" />
        </FormField>
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium text-ink">Vale para os tipos de OS<span className="text-atrasado ml-0.5" aria-hidden>*</span></legend>
          {visiveis.length === 0 && <PrimeiraVez compacto frase="Nenhum tipo de OS cadastrado." />}
          <FormField label="Vale para os tipos de OS" name="tiposOsIds" valor={tipos.length} rotuloOculto>
          <div role="group" aria-label="Tipos de OS do modelo" className="grid grid-cols-1 sm:grid-cols-2 gap-1">
            {visiveis.map((t) => (
              <label key={t.id} className={cn("flex items-center gap-2 min-h-[44px] rounded-lg px-2", emOutro.has(t.id) ? "opacity-60 cursor-not-allowed" : "hover:bg-surface-linha cursor-pointer")} data-tipo-os-opcao={t.id}>
                <input type="checkbox" className="accent-primary-600 w-4 h-4" checked={tipos.includes(t.id)} disabled={emOutro.has(t.id) && !tipos.includes(t.id)}
                  onChange={(e) => setTipos((l) => (e.target.checked ? [...l, t.id] : l.filter((x) => x !== t.id)))} />
                <span className="text-sm text-ink">
                  {t.nome}{!t.ativo && <span className="text-ink-subtle"> (inativo)</span>}
                  {emOutro.has(t.id) && <span className="block text-xs text-ink-muted" data-em-outro-modelo>já no modelo {emOutro.get(t.id)}</span>}
                </span>
              </label>
            ))}
          </div>
          </FormField>
          <p className="text-xs text-ink-muted">Tipo de OS sem modelo usa o {NOME_GERAL}.</p>
        </fieldset>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {modelo?.id ? (
            <span className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={alternarAtivo} disabled={salvando} data-alternar-modelo>
              {modelo.ativo ? "Inativar modelo" : "Reativar modelo"}
            </Button>
            <ExcluirRegistro tipo="checklist-equipamento" id={modelo.id} nome={modelo.nome} variante="botao" aoExcluir={() => onSalvo(null, "Modelo excluído.")} />
            </span>
          ) : <span />}
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button type="button" onClick={salvar} loading={salvando} data-salvar-modelo>{modelo?.id ? "Salvar" : "Criar modelo"}</Button>
          </div>
        </div>
      </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

/** Os itens da tela no formato da regra pura, e de volta (a faixa vai como número) */
const paraRegra = (i: ItemTela) => ({ ...i, valorMin: lerFaixa(i.minTxt), valorMax: lerFaixa(i.maxTxt) });

/** Escolhe o gás e mostra o que muda antes de aplicar (a empresa confere com o fabricante e salva). */
function ModalFaixas({ itens, onFechar, onAplicar }: { itens: ItemTela[]; onFechar: () => void; onAplicar: (l: ItemTela[]) => void }) {
  const [gas, setGas] = useState<Gas>("R410A");
  const validos = itens.map(paraRegra).map((i) => ({ ...i, valorMin: Number.isNaN(i.valorMin) ? null : i.valorMin, valorMax: Number.isNaN(i.valorMax) ? null : i.valorMax }));
  const r = aplicarFaixasSugeridas<(typeof validos)[number]>(validos, gas, (b) => ({
    chave: novaChave(), texto: b.texto, pedirFoto: false, pedirObservacao: false, tipoResposta: "MEDICAO" as const, unidade: b.unidade, grandeza: b.grandeza as Grandeza,
    minTxt: "", maxTxt: "", valorMin: b.valorMin, valorMax: b.valorMax,
  }));
  const lista: ItemTela[] = r.itens.map(({ valorMin, valorMax, ...i }) => ({ ...i, grandeza: (i.grandeza as Grandeza | null) ?? null, minTxt: txt(valorMin), maxTxt: txt(valorMax) }));
  return (
    <Modal aberto titulo="Aplicar faixas sugeridas" onFechar={onFechar}>
      <div className="space-y-4" data-modal-faixas>
        <div className="space-y-1.5">
          <p className="text-sm font-semibold text-ink inline-flex items-center gap-1.5">Fluido refrigerante
            <Dica rotulo="Faixas sugeridas" texto="Referências em condição nominal: confira com o fabricante e ajuste item a item. Corrente fica sem faixa, porque depende da placa." />
          </p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Fluido refrigerante">
            {GASES.map((g) => (
              <button key={g} type="button" role="radio" aria-checked={gas === g} onClick={() => setGas(g)} data-gas={g}
                className={cn("rounded-full border px-3.5 py-1.5 text-sm font-semibold", gas === g ? "bg-acento text-white border-acento" : "bg-white text-ink border-surface-border")}>
                {NOME_GAS[g]}
              </button>
            ))}
          </div>
        </div>
        {r.mudancas.length === 0
          ? <p className="text-sm text-ink-muted" data-sem-mudancas>As medições já estão com a faixa sugerida.</p>
          : <TabelaMudancas mudancas={r.mudancas} />}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button type="button" onClick={() => onAplicar(lista)} disabled={!r.mudancas.length} data-confirmar-faixas>Aplicar</Button>
        </div>
      </div>
    </Modal>
  );
}

function TabelaMudancas({ mudancas }: { mudancas: MudancaFaixa[] }) {
  return (
    <table className="w-full text-sm" data-mudancas-faixa>
      <thead><tr className="text-left text-xs text-ink-muted"><th className="py-1 font-semibold">Medição</th><th className="py-1 font-semibold w-28">Hoje</th><th className="py-1 font-semibold w-28">Fica</th></tr></thead>
      <tbody>
        {mudancas.map((m) => (
          <tr key={m.texto} className="border-t border-surface-linha" data-mudanca={m.novo ? "nova" : "faixa"}>
            <td className="py-1.5 pr-2 text-ink">{m.texto}{m.novo && <span className="ml-1.5 text-xs font-semibold text-primary-700">novo item</span>}</td>
            <td className="py-1.5 pr-2 text-ink-muted">{m.antes ?? "—"}</td>
            <td className="py-1.5 font-semibold text-ink">{m.depois ?? "sem faixa"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
