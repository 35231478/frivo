"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2, Pencil, Plus, Trash2, Wand2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { confirmar, toast } from "@/components/ui/avisos";
import {
  linhasDosAmbientes, numeroBR, sugestoesDeAmbientes, textoArea, textoBtuh, totaisDosAmbientes,
  type AmbienteDados, type EquipamentoDoAmbiente, type LinhaAmbiente,
} from "@/lib/pmoc-ambientes";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

const JSON_HEADERS = { "Content-Type": "application/json" };
const rotuloAmbiente = (a: { setor: string; nome: string }) => (a.setor ? `${a.setor} · ${a.nome}` : a.nome);
const quantos = (n: number | null) => (n === null ? "—" : String(n));

/**
 * Aba "Ambientes": a relação dos ambientes climatizados do plano (Portaria GM/MS 3.523/1998, anexo I, item 4). Cada
 * ambiente mostra os equipamentos do plano com o mesmo setor e localização e a capacidade instalada (soma, só leitura).
 * Os pares setor + localização dos equipamentos que ainda não têm ambiente aparecem como sugestão.
 */
export function PmocAmbientes({ pmocId, equipamentos, somenteLeitura }: {
  pmocId: string;
  /** Os equipamentos que o plano cobre (ativos e do mesmo cliente) */
  equipamentos: EquipamentoDoAmbiente[];
  somenteLeitura: boolean;
}) {
  const [lista, setLista] = useState<AmbienteDados[] | null>(null);
  const [erro, setErro] = useState("");
  const [formulario, setFormulario] = useState<AmbienteDados | { setor: string; nome: string } | "novo" | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/pmocs/${pmocId}/ambientes`).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!vivo) return;
      if (!r.ok) { setErro(d.erro ?? "Não foi possível carregar os ambientes. Tente de novo."); return; }
      setLista(Array.isArray(d.ambientes) ? d.ambientes : []);
    }).catch(() => { if (vivo) setErro("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [pmocId, tentativa]);

  const linhas = useMemo(() => linhasDosAmbientes(lista ?? [], equipamentos), [lista, equipamentos]);
  const sugestoes = useMemo(() => (lista ? sugestoesDeAmbientes(lista, equipamentos) : []), [lista, equipamentos]);
  const totais = useMemo(() => totaisDosAmbientes(lista ?? []), [lista]);
  const capacidadeTotal = linhas.reduce<number | null>((s, l) => (l.capacidade.btuh === null ? s : (s ?? 0) + l.capacidade.btuh), null);

  async function incluirSugeridos() {
    setOcupado("sugeridos"); setErro("");
    try {
      const res = await fetch(`/api/pmocs/${pmocId}/ambientes`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ sugeridos: true }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível incluir os ambientes. Tente de novo."); return; }
      setLista(d.ambientes);
      toast(d.incluidos === 1 ? "1 ambiente incluído." : `${d.incluidos} ambientes incluídos.`);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(null); }
  }

  async function excluir(a: LinhaAmbiente) {
    const ok = await confirmar({
      titulo: "Excluir ambiente?", mensagem: `${rotuloAmbiente(a)} sai da relação de ambientes do plano. Os equipamentos não mudam.`, confirmarTexto: "Excluir", perigo: true,
    });
    if (!ok) return;
    setOcupado(a.id); setErro("");
    try {
      const res = await fetch(`/api/pmocs/${pmocId}/ambientes/${a.id}`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível excluir o ambiente. Tente de novo."); return; }
      setLista((l) => (l ?? []).filter((x) => x.id !== a.id));
      toast("Ambiente excluído.");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(null); }
  }

  const salvo = (a: AmbienteDados) => {
    setLista((l) => { const resto = (l ?? []).filter((x) => x.id !== a.id); return [...resto, a]; });
    setFormulario(null);
  };

  const capacidade = (l: LinhaAmbiente) => (
    <span className="inline-flex items-center gap-1 tabular-nums">
      {textoBtuh(l.capacidade.btuh)}
      {l.capacidade.naoSomados.length > 0 && (
        <span title={`Fora da soma (capacidade vazia ou ilegível): ${l.capacidade.naoSomados.map((x) => (x.capacidade ? `${x.rotulo} (${x.capacidade})` : x.rotulo)).join(", ")}`}
          className="inline-flex items-center gap-0.5 text-[10px] px-1 rounded bg-atencao-claro text-atencao-texto" data-nao-somados={l.capacidade.naoSomados.length}>
          <AlertTriangle className="w-3 h-3" aria-hidden /> {l.capacidade.naoSomados.length} fora
        </span>
      )}
    </span>
  );
  const area = (l: Pick<LinhaAmbiente, "areaM2" | "areaEstimada">) => (
    <span className="tabular-nums">{textoArea(l.areaM2)}{l.areaEstimada && l.areaM2 !== null && <span className="text-ink-muted" title="Área estimada"> (estimada)</span>}</span>
  );
  const acoes = (l: LinhaAmbiente) => (
    <span className="inline-flex items-center gap-0.5">
      <button type="button" title="Editar ambiente" aria-label="Editar ambiente" disabled={!!ocupado} onClick={() => setFormulario(l)} data-editar-ambiente={l.id}
        className="p-1.5 rounded-md text-ink-muted hover:text-primary-600 hover:bg-surface-alt disabled:opacity-50"><Pencil className="w-4 h-4" aria-hidden /></button>
      <button type="button" title="Excluir ambiente" aria-label="Excluir ambiente" disabled={!!ocupado} onClick={() => excluir(l)} data-excluir-ambiente={l.id}
        className="p-1.5 rounded-md text-ink-muted hover:text-atrasado hover:bg-atrasado-claro disabled:opacity-50">
        {ocupado === l.id ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Trash2 className="w-4 h-4" aria-hidden />}
      </button>
    </span>
  );

  return (
    <div className="space-y-5" data-ambientes>
      <div className="bg-white border border-surface-border rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-surface-border flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h2 className="font-semibold text-ink" data-titulo-ambientes>Ambientes climatizados{lista ? ` (${lista.length})` : ""}</h2>
            <p className="text-xs text-ink-muted">Entram no documento do plano. A capacidade instalada vem dos equipamentos com o mesmo setor e localização.</p>
          </div>
          {!somenteLeitura && (
            <Button type="button" size="sm" onClick={() => setFormulario("novo")} disabled={!lista || !!ocupado} data-novo-ambiente>
              <Plus className="w-4 h-4" /> Novo ambiente
            </Button>
          )}
        </div>

        {erro && (lista ? <p role="alert" className="text-sm text-atrasado-texto" data-erro-ambientes>{erro}</p> : <ErroAoCarregar compacto oque="os ambientes" motivo={erro} onTentar={() => { setErro(""); setTentativa((n) => n + 1); }} data-erro-ambientes />)}

        {!lista ? (!erro && <p className="text-sm text-ink-muted px-4 py-6 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p>)
          : linhas.length === 0 ? (
            <PrimeiraVez compacto frase="Nenhum ambiente cadastrado neste plano." data-sem-ambientes />
          ) : (
            <>
              <TabelaPro
                tela="pmoc-ambientes" atributos={{ "data-tabela-ambientes": true }}
                colunas={[
                  { id: "ambiente", titulo: "Ambiente", obrigatoria: true, minimo: 180 },
                  { id: "equipamentos", titulo: "Equipamentos", largura: 170, classe: "truncate" },
                  { id: "capacidade", titulo: "Capacidade (BTU/h)", dica: "Capacidade instalada: a soma dos equipamentos do ambiente", largura: 150, alinhar: "direita" },
                  { id: "area", titulo: "Área (m²)", largura: 120, alinhar: "direita" },
                  { id: "fixos", titulo: "Ocupantes fixos", largura: 120, alinhar: "direita" },
                  { id: "flutuantes", titulo: "Flutuantes", largura: 100, alinhar: "direita" },
                  { id: "carga", titulo: "Carga térmica (BTU/h)", largura: 150, alinhar: "direita" },
                  ...(somenteLeitura ? [] : [{ id: "acoes", titulo: "Ações", fixa: true, semTitulo: true, largura: 80, alinhar: "direita" as const, classe: "py-0.5" }]),
                ]}
                linhas={linhas.map((l) => ({
                  id: l.id, atributos: { "data-ambiente": l.id },
                  titulos: { equipamentos: l.equipamentos.join(", "), ambiente: [rotuloAmbiente(l), l.atividade].filter(Boolean).join(" · ") },
                  celulas: {
                    ambiente: (
                      <span className="block min-w-0">
                        <span className={cn(PLANILHA.nome, "block truncate")}>{l.nome}</span>
                        {(l.setor || l.atividade) && <span className={cn(PLANILHA.apagado, "block truncate text-xs")}>{[l.setor, l.atividade].filter(Boolean).join(" · ")}</span>}
                      </span>
                    ),
                    equipamentos: <span className={cn(PLANILHA.codigo, "text-ink-muted")} data-tags-ambiente>{l.equipamentos.join(", ") || "—"}</span>,
                    capacidade: <span data-capacidade-ambiente>{capacidade(l)}</span>,
                    area: area(l),
                    fixos: <span className="tabular-nums">{quantos(l.ocupantesFixos)}</span>,
                    flutuantes: <span className="tabular-nums">{quantos(l.ocupantesFlutuantes)}</span>,
                    carga: <span className="tabular-nums">{textoBtuh(l.cargaTermicaBtuh)}</span>,
                    acoes: somenteLeitura ? null : acoes(l),
                  },
                }))}
                cartoes={
                  <ul className="divide-y divide-surface-border">
                    {linhas.map((l) => (
                      <li key={l.id} data-ambiente-card={l.id} className="flex items-start gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="font-medium text-ink truncate">{rotuloAmbiente(l)}</p>
                          <p className="text-xs text-ink-muted">{l.equipamentos.join(", ") || "Sem equipamento"} · {textoBtuh(l.capacidade.btuh)} BTU/h · {textoArea(l.areaM2)} m²</p>
                        </div>
                        {!somenteLeitura && acoes(l)}
                      </li>
                    ))}
                  </ul>
                }
              />
              <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40 flex flex-wrap gap-x-6 gap-y-1 text-sm" data-totais-ambientes>
                <span>Área climatizada: <strong className="tabular-nums">{textoArea(totais.areaM2)} m²</strong>{totais.areaEstimada && <span className="text-ink-muted"> (com área estimada)</span>}</span>
                <span>Ocupantes fixos: <strong className="tabular-nums">{totais.ocupantesFixos}</strong></span>
                <span>Flutuantes: <strong className="tabular-nums">{totais.ocupantesFlutuantes}</strong></span>
                <span>Capacidade instalada: <strong className="tabular-nums">{textoBtuh(capacidadeTotal)} BTU/h</strong></span>
              </div>
            </>
          )}
      </div>

      {!somenteLeitura && lista && sugestoes.length > 0 && (
        <div className="bg-white border border-surface-border rounded-xl overflow-hidden" data-sugestoes-ambientes>
          <div className="px-4 py-3 border-b border-surface-border flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="font-semibold text-ink">Sugeridos pelos equipamentos</h2>
              <p className="text-xs text-ink-muted">Setor e localização dos equipamentos do plano que ainda não têm ambiente.</p>
            </div>
            <Button type="button" size="sm" variant="secondary" onClick={incluirSugeridos} disabled={!!ocupado} loading={ocupado === "sugeridos"} data-incluir-sugeridos>
              <Wand2 className="w-4 h-4" /> Incluir todos ({sugestoes.length})
            </Button>
          </div>
          <ul className="divide-y divide-surface-border">
            {sugestoes.map((s) => (
              <li key={`${s.setor}|${s.nome}`} className="flex items-center gap-3 px-4 py-2.5" data-sugestao-ambiente={rotuloAmbiente(s)}>
                <span className="text-sm text-ink flex-1 min-w-0 truncate">{s.nome}{s.setor && <span className="text-ink-muted"> · {s.setor}</span>}</span>
                <button type="button" disabled={!!ocupado} onClick={() => setFormulario(s)} data-adicionar-sugestao
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline disabled:opacity-50">
                  <Plus className="w-4 h-4" aria-hidden /> Adicionar
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {formulario && (
        <FormularioAmbiente pmocId={pmocId} inicial={formulario === "novo" ? null : formulario} aoFechar={() => setFormulario(null)} aoSalvar={salvo} />
      )}
    </div>
  );
}

const textoNumero = (n: number | null | undefined) => (n === null || n === undefined ? "" : n.toLocaleString("pt-BR", { maximumFractionDigits: 2, useGrouping: false }));

function FormularioAmbiente({ pmocId, inicial, aoFechar, aoSalvar }: {
  pmocId: string;
  /** null = novo; só setor e nome = uma sugestão; com id = editar */
  inicial: AmbienteDados | { setor: string; nome: string } | null;
  aoFechar: () => void; aoSalvar: (a: AmbienteDados) => void;
}) {
  const editando = inicial && "id" in inicial ? inicial : null;
  const [form, setForm] = useState(() => ({
    nome: inicial?.nome ?? "", setor: inicial?.setor ?? "",
    areaM2: textoNumero(editando?.areaM2), areaEstimada: editando?.areaEstimada ?? false,
    ocupantesFixos: textoNumero(editando?.ocupantesFixos), ocupantesFlutuantes: textoNumero(editando?.ocupantesFlutuantes),
    atividade: editando?.atividade ?? "", cargaTermicaBtuh: textoNumero(editando?.cargaTermicaBtuh),
  }));
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    if (!form.nome.trim()) { setErro("Informe o nome do ambiente."); return; }
    const numeros = { areaM2: numeroBR(form.areaM2), ocupantesFixos: numeroBR(form.ocupantesFixos), ocupantesFlutuantes: numeroBR(form.ocupantesFlutuantes), cargaTermicaBtuh: numeroBR(form.cargaTermicaBtuh) };
    const rotulos: Record<keyof typeof numeros, string> = { areaM2: "Área", ocupantesFixos: "Ocupantes fixos", ocupantesFlutuantes: "Ocupantes flutuantes", cargaTermicaBtuh: "Carga térmica" };
    for (const k of Object.keys(numeros) as (keyof typeof numeros)[]) {
      const v = numeros[k];
      if (v !== null && (Number.isNaN(v) || (k !== "areaM2" && !Number.isInteger(v)))) { setErro(`${rotulos[k]}: informe um número${k === "areaM2" ? "" : " inteiro"}.`); return; }
    }
    setErro(""); setSalvando(true);
    try {
      const corpo = { nome: form.nome, setor: form.setor, atividade: form.atividade, areaEstimada: form.areaEstimada, ...numeros };
      const res = await fetch(editando ? `/api/pmocs/${pmocId}/ambientes/${editando.id}` : `/api/pmocs/${pmocId}/ambientes`, {
        method: editando ? "PUT" : "POST", headers: JSON_HEADERS, body: JSON.stringify(corpo),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível salvar o ambiente. Tente de novo."); return; }
      toast(editando ? "Ambiente salvo." : "Ambiente incluído.");
      aoSalvar(d);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={() => { if (!salvando) aoFechar(); }} titulo={editando ? "Editar ambiente" : "Novo ambiente"} tamanho="lg">
      <div className="space-y-4" data-modal-ambiente>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Ambiente" required hint="Como na localização do equipamento.">
            <Input aria-label="Nome do ambiente" value={form.nome} maxLength={120} onChange={(e) => set("nome", e.target.value)} placeholder="Ex: Recepção" data-campo-nome-ambiente />
          </FormField>
          <FormField label="Setor" hint="Opcional. Como no setor do equipamento.">
            <Input aria-label="Setor" value={form.setor} maxLength={120} onChange={(e) => set("setor", e.target.value)} placeholder="Ex: Bloco A" data-campo-setor-ambiente />
          </FormField>
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
          <FormField label="Área (m²)">
            <Input aria-label="Área (m²)" inputMode="decimal" value={form.areaM2} onChange={(e) => set("areaM2", e.target.value)} placeholder="Ex: 42,5" data-campo-area-ambiente />
          </FormField>
          <label className="flex items-center gap-2 text-sm text-ink select-none sm:mt-7">
            <input type="checkbox" checked={form.areaEstimada} onChange={(e) => set("areaEstimada", e.target.checked)} className="accent-primary-600 w-4 h-4" data-campo-area-estimada />
            Área estimada
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <FormField label="Ocupantes fixos">
            <Input aria-label="Ocupantes fixos" inputMode="numeric" value={form.ocupantesFixos} onChange={(e) => set("ocupantesFixos", e.target.value)} data-campo-fixos-ambiente />
          </FormField>
          <FormField label="Ocupantes flutuantes">
            <Input aria-label="Ocupantes flutuantes" inputMode="numeric" value={form.ocupantesFlutuantes} onChange={(e) => set("ocupantesFlutuantes", e.target.value)} data-campo-flutuantes-ambiente />
          </FormField>
          <FormField label="Carga térmica (BTU/h)">
            <Input aria-label="Carga térmica (BTU/h)" inputMode="numeric" value={form.cargaTermicaBtuh} onChange={(e) => set("cargaTermicaBtuh", e.target.value)} data-campo-carga-ambiente />
          </FormField>
        </div>
        <FormField label="Tipo de atividade" hint="Opcional.">
          <Input aria-label="Tipo de atividade" value={form.atividade} maxLength={200} onChange={(e) => set("atividade", e.target.value)} placeholder="Ex: escritório" data-campo-atividade-ambiente />
        </FormField>
        {erro && <p role="alert" className="text-sm text-atrasado-texto bg-atrasado-claro rounded-lg px-3 py-2" data-erro-formulario-ambiente>{erro}</p>}
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={aoFechar} disabled={salvando}>Cancelar</Button>
          <Button type="button" loading={salvando} onClick={salvar} data-salvar-ambiente>{editando ? "Salvar" : "Incluir ambiente"}</Button>
        </div>
      </div>
    </Modal>
  );
}
