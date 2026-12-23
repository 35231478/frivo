"use client";

/**
 * Formulários, modelo único (passo 4): as abas Vínculos e Histórico da gaveta, no padrão do Field.
 *  - Vínculos: os tipos de equipamento que pedem o formulário, com o tipo de OS e a obrigatoriedade ao concluir e ao
 *    impedir. Grava no vínculo que o app do técnico já lê (tipo de equipamento × tipo de OS).
 *  - Histórico: as alterações do formulário por data, com antes e depois; e os preenchimentos feitos nas OS.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Boxes, Code2, ExternalLink, History, Info, Loader2, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { confirmar, toast } from "@/components/ui/avisos";
import { ErroAoCarregar } from "@/components/cadastros/cadastro-padrao";
import { erroDaResposta } from "@/components/config/permissao-config";
import { cn, formatarData } from "@/lib/utils";

async function lerLista<T>(url: string, reserva: string): Promise<T[]> {
  const r = await fetch(url).catch(() => null);
  if (!r) throw new Error("Sem conexão: a lista não carregou. Tente de novo.");
  if (!r.ok) throw new Error(await erroDaResposta(r, reserva));
  const d = await r.json().catch(() => null);
  if (!Array.isArray(d)) throw new Error(reserva);
  return d as T[];
}

const Carregando = ({ texto }: { texto: string }) => (
  <div className="flex items-center gap-2 text-sm text-ink-muted py-3"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> {texto}</div>
);

// ─────────────────────────────────────────────
// Vínculos
// ─────────────────────────────────────────────
interface Vinculo {
  id: string;
  tipoEquipamento: { id: string; nome: string };
  tipoOs: { id: string; nome: string; cor: string };
  obrigatorioConcluir: boolean;
  obrigatorioImpedimento: boolean;
}
interface Tipo { id: string; nome: string; ativo?: boolean }
type Flag = "obrigatorioConcluir" | "obrigatorioImpedimento";

const AVISO_VINCULOS = "O formulário aparece na atividade da OS do tipo escolhido, para cada equipamento do tipo vinculado.";

export function FormularioVinculos({ formId, podeGerenciar }: { formId: string; podeGerenciar: boolean }) {
  const [vinculos, setVinculos] = useState<Vinculo[] | null>(null);
  const [tiposEq, setTiposEq] = useState<Tipo[]>([]);
  const [tiposOs, setTiposOs] = useState<Tipo[]>([]);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [novo, setNovo] = useState<{ tipoEquipamentoId: string; tipoOsId: string } | null>(null);
  const [gravando, setGravando] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    setVinculos(null); setErro("");
    Promise.all([
      lerLista<Vinculo>(`/api/formularios/${formId}/vinculos`, "Não foi possível carregar os vínculos. Tente de novo."),
      lerLista<Tipo>("/api/tipos-equipamento", "Não foi possível carregar os tipos de equipamento. Tente de novo."),
      lerLista<Tipo>("/api/tipos-os", "Não foi possível carregar os tipos de OS. Tente de novo."),
    ])
      .then(([v, te, to]) => { if (!cancelado) { setVinculos(v); setTiposEq(te); setTiposOs(to); } })
      .catch((e: Error) => { if (!cancelado) setErro(e.message); });
    return () => { cancelado = true; };
  }, [formId, tentativa]);

  // Para escolher: só os ativos; o tipo já usado num vínculo continua visível na linha dele
  const eqAtivos = useMemo(() => tiposEq.filter((t) => t.ativo !== false), [tiposEq]);
  const osAtivos = useMemo(() => tiposOs.filter((t) => t.ativo !== false), [tiposOs]);

  if (erro) return <ErroAoCarregar mensagem={erro} onTentar={() => setTentativa((n) => n + 1)} />;
  if (vinculos === null) return <Carregando texto="Carregando vínculos…" />;

  const url = (v: Pick<Vinculo, "tipoEquipamento">, id?: string) => `/api/tipos-equipamento/${v.tipoEquipamento.id}/formularios${id ? `/${id}` : ""}`;

  async function alterar(v: Vinculo, dados: Partial<Record<Flag, boolean>> & { tipoOsId?: string }) {
    // muda na tela na hora (o interruptor não volta enquanto grava); se o servidor recusar, volta ao que era
    const { tipoOsId, ...flags } = dados;
    const novoTipo = tipoOsId ? tiposOs.find((t) => t.id === tipoOsId) : undefined;
    setVinculos((l) => (l ?? []).map((x) => (x.id === v.id ? { ...x, ...flags, ...(novoTipo ? { tipoOs: { ...x.tipoOs, id: novoTipo.id, nome: novoTipo.nome } } : {}) } : x)));
    setGravando(v.id);
    const r = await fetch(url(v, v.id), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) }).catch(() => null);
    setGravando(null);
    if (!r?.ok) {
      setVinculos((l) => (l ?? []).map((x) => (x.id === v.id ? v : x)));
      toast(r ? await erroDaResposta(r, "Não foi possível alterar o vínculo. Tente de novo.") : "Sem conexão. Tente de novo.", "erro");
      return false;
    }
    const m = await r.json();
    setVinculos((l) => (l ?? []).map((x) => (x.id === v.id ? { ...x, tipoOs: m.tipoOs, obrigatorioConcluir: m.obrigatorioConcluir, obrigatorioImpedimento: m.obrigatorioImpedimento } : x)));
    return true;
  }

  async function alterarTodos(flag: Flag, valor: boolean) {
    for (const v of (vinculos ?? []).filter((x) => x[flag] !== valor)) {
      if (!(await alterar(v, { [flag]: valor }))) return;
    }
    toast("Vínculos alterados.");
  }

  async function excluir(v: Vinculo) {
    const ok = await confirmar({ titulo: "Desvincular tipo de equipamento", mensagem: `Sai das OS de ${v.tipoOs.nome} para ${v.tipoEquipamento.nome}. As respostas dadas ficam.`, confirmarTexto: "Desvincular", perigo: true });
    if (!ok) return;
    setGravando(v.id);
    const r = await fetch(url(v, v.id), { method: "DELETE" }).catch(() => null);
    setGravando(null);
    if (!r?.ok) { toast(r ? await erroDaResposta(r, "Não foi possível desvincular. Tente de novo.") : "Sem conexão. Tente de novo.", "erro"); return; }
    setVinculos((l) => (l ?? []).filter((x) => x.id !== v.id));
    toast("Tipo de equipamento desvinculado.");
  }

  async function vincular() {
    if (!novo?.tipoEquipamentoId || !novo.tipoOsId) { toast("Escolha o tipo de equipamento e o tipo de OS.", "erro"); return; }
    setGravando("novo");
    const r = await fetch(`/api/tipos-equipamento/${novo.tipoEquipamentoId}/formularios`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ formularioTemplateId: formId, tipoOsId: novo.tipoOsId }),
    }).catch(() => null);
    setGravando(null);
    if (!r?.ok) { toast(r ? await erroDaResposta(r, "Não foi possível vincular. Tente de novo.") : "Sem conexão. Tente de novo.", "erro"); return; }
    const m = await r.json();
    const te = tiposEq.find((t) => t.id === novo.tipoEquipamentoId)!;
    setVinculos((l) => [...(l ?? []), { id: m.id, tipoEquipamento: { id: te.id, nome: te.nome }, tipoOs: m.tipoOs, obrigatorioConcluir: m.obrigatorioConcluir, obrigatorioImpedimento: m.obrigatorioImpedimento }]
      .sort((a, b) => a.tipoEquipamento.nome.localeCompare(b.tipoEquipamento.nome, "pt-BR")));
    setNovo(null);
    toast("Tipo de equipamento vinculado.");
  }

  const todos = (flag: Flag) => vinculos.length > 0 && vinculos.every((v) => v[flag]);

  return (
    <div className="space-y-3" data-vinculos-formulario>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-acento bg-primary-50 px-3 py-1 text-sm font-medium text-primary-700" data-chip-vinculos="TIPO_EQUIPAMENTO">
          <Boxes className="w-4 h-4" aria-hidden /> Tipos de equipamentos ({vinculos.length})
        </span>
        {podeGerenciar && !novo && (
          <Button type="button" variant="secondary" size="sm" className="ml-auto" onClick={() => setNovo({ tipoEquipamentoId: "", tipoOsId: "" })} data-vincular-tipo>
            <Plus className="w-4 h-4" aria-hidden /> Vincular tipo
          </Button>
        )}
      </div>
      <p className="flex items-start gap-2 rounded-lg bg-primary-50/60 px-3 py-2 text-sm text-ink" data-aviso-vinculos>
        <Info className="w-4 h-4 mt-0.5 shrink-0 text-acento" aria-hidden /> {AVISO_VINCULOS}
      </p>

      {novo && (
        <div className="rounded-lg border border-surface-border p-3 space-y-2" data-novo-vinculo>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">Tipo de equipamento</span>
              <Select value={novo.tipoEquipamentoId} onChange={(e) => setNovo((n) => n && { ...n, tipoEquipamentoId: e.target.value })} data-novo-tipo-equipamento>
                <option value="">Escolha</option>
                {eqAtivos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </Select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">Tipo de OS</span>
              <Select value={novo.tipoOsId} onChange={(e) => setNovo((n) => n && { ...n, tipoOsId: e.target.value })} data-novo-tipo-os>
                <option value="">Escolha</option>
                {osAtivos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </Select>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setNovo(null)}>Cancelar</Button>
            <Button type="button" size="sm" loading={gravando === "novo"} onClick={vincular} data-confirmar-vinculo>Vincular</Button>
          </div>
        </div>
      )}

      {vinculos.length === 0 ? (
        <div className="text-center py-8 border border-dashed border-surface-border rounded-card" data-sem-vinculos>
          <Boxes className="w-6 h-6 text-ink-subtle mx-auto mb-2" aria-hidden />
          <p className="text-sm text-ink-muted">Nenhum tipo de equipamento vinculado.</p>
        </div>
      ) : (
        <>
          {/* Desktop: tabela como no Field */}
          <table className="hidden sm:table w-full text-sm border border-surface-border rounded-lg overflow-hidden" data-tabela-vinculos>
            <thead className="bg-surface-alt text-xs text-ink-muted">
              <tr>
                <th className="text-left font-medium px-3 py-2">Nome</th>
                <th className="text-left font-medium px-3 py-2 w-60">Tipo de OS</th>
                <th className="text-left font-medium px-3 py-2 w-40">
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={todos("obrigatorioConcluir")} disabled={!podeGerenciar} onChange={(e) => alterarTodos("obrigatorioConcluir", e.target.checked)}
                      aria-label="Obrigatório ao concluir em todos" data-todos="obrigatorioConcluir" /> Obrigatório ao concluir
                  </label>
                </th>
                <th className="text-left font-medium px-3 py-2 w-40">
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={todos("obrigatorioImpedimento")} disabled={!podeGerenciar} onChange={(e) => alterarTodos("obrigatorioImpedimento", e.target.checked)}
                      aria-label="Obrigatório ao impedir em todos" data-todos="obrigatorioImpedimento" /> Obrigatório ao impedir
                  </label>
                </th>
                {podeGerenciar && <th className="w-12"><span className="sr-only">Desvincular</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {vinculos.map((v) => (
                <tr key={v.id} data-vinculo={v.id}>
                  <td className="px-3 py-2 text-ink">{v.tipoEquipamento.nome}</td>
                  <td className="px-3 py-2"><SeletorTipoOs v={v} tipos={osAtivos} disabled={!podeGerenciar || gravando === v.id} onChange={(id) => alterar(v, { tipoOsId: id })} /></td>
                  <td className="px-3 py-2"><Interruptor checked={v.obrigatorioConcluir} disabled={!podeGerenciar || gravando === v.id} onChange={(x) => alterar(v, { obrigatorioConcluir: x })} rotulo={`Obrigatório ao concluir, ${v.tipoEquipamento.nome}`} dado="obrigatorioConcluir" /></td>
                  <td className="px-3 py-2"><Interruptor checked={v.obrigatorioImpedimento} disabled={!podeGerenciar || gravando === v.id} onChange={(x) => alterar(v, { obrigatorioImpedimento: x })} rotulo={`Obrigatório ao impedir, ${v.tipoEquipamento.nome}`} dado="obrigatorioImpedimento" /></td>
                  {podeGerenciar && (
                    <td className="px-2 py-2 text-right">
                      <button type="button" onClick={() => excluir(v)} aria-label={`Desvincular ${v.tipoEquipamento.nome}`} title="Desvincular" data-desvincular
                        className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-atrasado/10 text-atrasado hover:bg-atrasado/20"><Minus className="w-4 h-4" aria-hidden /></button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {/* Celular: um cartão por vínculo */}
          <ul className="sm:hidden space-y-2" data-cartoes-vinculos>
            {vinculos.map((v) => (
              <li key={v.id} className="rounded-lg border border-surface-border p-3 space-y-2" data-vinculo-cartao={v.id}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-ink">{v.tipoEquipamento.nome}</span>
                  {podeGerenciar && (
                    <button type="button" onClick={() => excluir(v)} aria-label={`Desvincular ${v.tipoEquipamento.nome}`} data-desvincular
                      className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-atrasado/10 text-atrasado"><Minus className="w-4 h-4" aria-hidden /></button>
                  )}
                </div>
                <SeletorTipoOs v={v} tipos={osAtivos} disabled={!podeGerenciar || gravando === v.id} onChange={(id) => alterar(v, { tipoOsId: id })} />
                <ToggleSwitch checked={v.obrigatorioConcluir} disabled={!podeGerenciar || gravando === v.id} onChange={(x) => alterar(v, { obrigatorioConcluir: x })} label="Obrigatório ao concluir" />
                <ToggleSwitch checked={v.obrigatorioImpedimento} disabled={!podeGerenciar || gravando === v.id} onChange={(x) => alterar(v, { obrigatorioImpedimento: x })} label="Obrigatório ao impedir" />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** Interruptor sem rótulo visível (a coluna da tabela já diz o que é) */
function Interruptor({ checked, disabled, onChange, rotulo, dado }: { checked: boolean; disabled: boolean; onChange: (v: boolean) => void; rotulo: string; dado: Flag }) {
  return (
    <label className={cn("inline-flex items-center cursor-pointer select-none", disabled && "opacity-50 cursor-not-allowed")}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-label={rotulo} data-flag-vinculo={dado} className="peer sr-only" />
      <span aria-hidden className="relative w-8 h-[18px] rounded-full bg-surface-border transition-colors peer-checked:bg-acento peer-focus-visible:ring-2 peer-focus-visible:ring-acento/40 after:absolute after:top-[2px] after:left-[2px] after:w-[14px] after:h-[14px] after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-[14px]" />
    </label>
  );
}

function SeletorTipoOs({ v, tipos, disabled, onChange }: { v: Vinculo; tipos: Tipo[]; disabled: boolean; onChange: (id: string) => void }) {
  // o tipo atual continua na lista mesmo inativo
  const lista = tipos.some((t) => t.id === v.tipoOs.id) ? tipos : [{ id: v.tipoOs.id, nome: v.tipoOs.nome }, ...tipos];
  return (
    <Select value={v.tipoOs.id} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-label={`Tipo de OS, ${v.tipoEquipamento.nome}`} data-vinculo-tipo-os>
      {lista.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
    </Select>
  );
}

// ─────────────────────────────────────────────
// Histórico
// ─────────────────────────────────────────────
interface Alteracao {
  id: string; acao: string; descricao: string; autor: string | null; criadoEm: string;
  antes: string | string[] | null; depois: string | string[] | null;
}
interface Preenchimento { ordemId: string; ordemNumero: string; equipamentoNome: string; tecnicoNome: string | null; respondidoEm: string }

export function FormularioHistorico({ formId }: { formId: string }) {
  const [aba, setAba] = useState<"alteracoes" | "preenchimentos">("alteracoes");
  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Histórico" className="inline-flex rounded-lg border border-surface-border p-0.5 bg-surface-alt" data-abas-historico>
        {([["alteracoes", "Alterações"], ["preenchimentos", "Preenchimentos"]] as const).map(([id, rotulo]) => (
          <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)} data-aba-historico={id}
            className={cn("px-3 py-1 text-sm rounded-md", aba === id ? "bg-white text-ink font-medium shadow-sm" : "text-ink-muted hover:text-ink")}>{rotulo}</button>
        ))}
      </div>
      {aba === "alteracoes" ? <Alteracoes formId={formId} /> : <Preenchimentos formId={formId} />}
    </div>
  );
}

const iniciais = (nome: string | null) => (nome ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
const linhas = (v: string | string[] | null) => (v == null ? [] : Array.isArray(v) ? v : [v]);

function Alteracoes({ formId }: { formId: string }) {
  const [itens, setItens] = useState<Alteracao[] | null>(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelado = false;
    setItens(null); setErro("");
    lerLista<Alteracao>(`/api/formularios/${formId}/alteracoes`, "Não foi possível carregar o histórico. Tente de novo.")
      .then((d) => { if (!cancelado) setItens(d); })
      .catch((e: Error) => { if (!cancelado) setErro(e.message); });
    return () => { cancelado = true; };
  }, [formId, tentativa]);

  const porDia = useMemo(() => {
    const m = new Map<string, Alteracao[]>();
    for (const a of itens ?? []) {
      const dia = formatarData(a.criadoEm, "d 'de' MMMM 'de' yyyy");
      m.set(dia, [...(m.get(dia) ?? []), a]);
    }
    return [...m];
  }, [itens]);

  if (erro) return <ErroAoCarregar mensagem={erro} onTentar={() => setTentativa((n) => n + 1)} />;
  if (itens === null) return <Carregando texto="Carregando histórico…" />;
  if (itens.length === 0) {
    return (
      <div className="text-center py-8 border border-dashed border-surface-border rounded-card" data-sem-alteracoes>
        <History className="w-6 h-6 text-ink-subtle mx-auto mb-2" aria-hidden />
        <p className="text-sm text-ink-muted">Nenhuma alteração registrada.</p>
      </div>
    );
  }
  const alternar = (id: string) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="space-y-4" data-historico-alteracoes>
      {porDia.map(([dia, lista]) => (
        <section key={dia} className="space-y-2" data-dia-historico>
          <h3 className="text-xs font-semibold text-ink-muted">{dia}</h3>
          <ul className="space-y-2">
            {lista.map((a) => {
              const temDetalhe = linhas(a.antes).length > 0 || linhas(a.depois).length > 0;
              const aberto = abertos.has(a.id);
              return (
                <li key={a.id} className="rounded-lg border border-surface-border bg-white p-3" data-alteracao={a.acao}>
                  <div className="flex items-start gap-3">
                    <span className="w-8 h-8 shrink-0 rounded-full bg-primary-50 text-primary-700 text-xs font-semibold flex items-center justify-center" aria-hidden>{iniciais(a.autor)}</span>
                    <p className="flex-1 min-w-0 text-sm text-ink" data-texto-alteracao>
                      <span className="font-medium">{a.autor ?? "Sistema"}</span> {a.descricao}
                      <span className="block text-xs text-ink-muted tabular-nums">{formatarData(a.criadoEm, "HH:mm")}</span>
                    </p>
                    {temDetalhe && (
                      <button type="button" onClick={() => alternar(a.id)} aria-expanded={aberto} aria-label={aberto ? "Ocultar antes e depois" : "Ver antes e depois"}
                        title={aberto ? "Ocultar antes e depois" : "Ver antes e depois"} data-ver-alteracao
                        className={cn("p-1.5 rounded-lg border shrink-0", aberto ? "border-acento text-acento" : "border-surface-border text-ink-muted hover:text-ink")}>
                        <Code2 className="w-4 h-4" aria-hidden />
                      </button>
                    )}
                  </div>
                  {aberto && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2" data-antes-depois>
                      <Caixa titulo="Antes" linhas={linhas(a.antes)} />
                      <Caixa titulo="Depois" linhas={linhas(a.depois)} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Caixa({ titulo, linhas: l }: { titulo: string; linhas: string[] }) {
  return (
    <div className="rounded-lg bg-surface-alt p-2.5 min-w-0" data-caixa={titulo}>
      <p className="text-xs font-semibold text-ink-muted mb-1">{titulo}</p>
      {l.length ? (
        <ul className="space-y-0.5 text-sm text-ink break-words">{l.map((x, i) => <li key={i}>{x || "(vazio)"}</li>)}</ul>
      ) : <p className="text-sm text-ink-subtle">(vazio)</p>}
    </div>
  );
}

function Preenchimentos({ formId }: { formId: string }) {
  const [sessoes, setSessoes] = useState<Preenchimento[] | null>(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let cancelado = false;
    setSessoes(null); setErro("");
    lerLista<Preenchimento>(`/api/formularios/${formId}/historico`, "Não foi possível carregar os preenchimentos. Tente de novo.")
      .then((d) => { if (!cancelado) setSessoes(d); })
      .catch((e: Error) => { if (!cancelado) setErro(e.message); });
    return () => { cancelado = true; };
  }, [formId, tentativa]);

  if (erro) return <ErroAoCarregar mensagem={erro} onTentar={() => setTentativa((n) => n + 1)} />;
  if (sessoes === null) return <Carregando texto="Carregando preenchimentos…" />;
  if (sessoes.length === 0) {
    return (
      <div className="text-center py-8 border border-dashed border-surface-border rounded-card">
        <History className="w-6 h-6 text-ink-subtle mx-auto mb-2" aria-hidden />
        <p className="text-sm text-ink-muted">Nenhum preenchimento registrado.</p>
      </div>
    );
  }
  return (
    <ul className="border border-surface-border rounded-lg divide-y divide-surface-border" data-historico-formulario>
      {sessoes.map((s, i) => (
        <li key={i} className="px-3 py-2 flex items-start justify-between gap-3 text-sm">
          <div className="min-w-0">
            <Link prefetch={false} href={`/ordens/${s.ordemId}`} className="inline-flex items-center gap-1 text-primary-600 hover:text-primary-700 font-medium">
              {s.ordemNumero} <ExternalLink className="w-3 h-3" aria-hidden />
            </Link>
            <p className="text-ink truncate">{s.equipamentoNome}</p>
            <p className="text-xs text-ink-muted">{s.tecnicoNome ?? "Sem técnico"}</p>
          </div>
          <span className="text-xs text-ink-muted shrink-0 tabular-nums">{formatarData(s.respondidoEm)}</span>
        </li>
      ))}
    </ul>
  );
}
