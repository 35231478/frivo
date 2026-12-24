"use client";

import { aVista } from "@/components/ui/a-vista";
import { semAcento } from "@/lib/listagem";
import { useEffect, useId, useState } from "react";
import { Check, X, Search, FileText, Settings2, AlertTriangle, Loader2, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Drawer } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { salvarCadastro, type EditorCadastroProps, type ItemCadastroTela } from "@/components/cadastros/cadastro-padrao";
import { ChecklistTipo } from "@/components/cadastros/editores/checklist-tipo";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { confirmar, toast } from "@/components/ui/avisos";
import { IconeEquipamento } from "@/components/equipamento/icone-equipamento";
import { ICONES_EQUIPAMENTO, ICONES_NA_TELA, iconeDoTipoBase, iconeValido, type IconeEquipamento as Icone } from "@/lib/equipamento/icones";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

interface FormOpt { id: string; nome: string; ativo?: boolean; campos?: { id: string }[] }
interface TipoOsOpt { id: string; nome: string; cor: string; ativo?: boolean }
interface Vinculo {
  id?: string;
  _tempId?: string;
  formularioTemplateId: string;
  tipoOsId: string;
  obrigatorioConcluir: boolean;
  obrigatorioImpedimento: boolean;
  formulario: { id: string; nome: string; qtdPerguntas: number };
  tipoOs: { id: string; nome: string; cor: string } | null;
}

const ativos = <T extends { ativo?: boolean }>(l: T[]) => l.filter((o) => o.ativo !== false);

/** Grava um vínculo; devolve a mensagem de erro (da API ou de rede) ou null se deu certo */
async function gravarVinculo(url: string, method: "PUT" | "DELETE", corpo: unknown, reserva: string): Promise<string | null> {
  try {
    const res = await fetch(url, { method, ...(corpo ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : {}) });
    if (res.ok) return null;
    const d = await res.json().catch(() => null);
    return (d && typeof d.erro === "string" && d.erro) || reserva;
  } catch { return "Sem conexão: nada foi alterado. Tente de novo."; }
}
type Aba = "geral" | "checklist" | "formularios";

/**
 * Editor de tipo de equipamento (CadastroPadrao › tipos-equipamento): aba Geral (nome, observações),
 * aba Checklist (o que cada equipamento do tipo responde na OS) e aba Formulários (vínculos por tipo
 * de OS). Ao CRIAR, o editor continua aberto com o tipo novo e vai para o Checklist; a lista recarrega
 * ao fechar.
 */
export function EditorTipoEquipamento({ item, aberto, onFechar, onSalvo }: EditorCadastroProps) {
  const [aba, setAba] = useState<Aba>("geral");
  const { pode } = usePermissoes();
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  // "" = automático (pelo tipo base)
  const [icone, setIcone] = useState<Icone | "">("");
  const [salvo, setSalvo] = useState<ItemCadastroTela | null>(null);
  const erros = useErrosDoFormulario();
  const { limparTudo } = erros;
  const [salvando, setSalvando] = useState(false);
  const [formOpts, setFormOpts] = useState<FormOpt[]>([]);
  const [tiposOs, setTiposOs] = useState<TipoOsOpt[]>([]);

  useEffect(() => {
    if (!aberto) return;
    limparTudo(); setAba("geral"); setSalvo(null);
    setNome(item?.nome ?? ""); setDescricao((item?.descricao as string | null) ?? "");
    setIcone(iconeValido(item?.icone) ?? "");
  }, [aberto, item]);

  useEffect(() => {
    if (!aberto || formOpts.length) return;
    fetch("/api/formularios").then((r) => r.json()).then((d) => setFormOpts(Array.isArray(d) ? d : [])).catch(() => {});
    fetch("/api/tipos-os").then((r) => r.json()).then((d) => setTiposOs(Array.isArray(d) ? d : [])).catch(() => {});
  }, [aberto, formOpts.length]);

  const atual = salvo ?? item;
  // Fechar depois de ter salvo algo recarrega a lista (contagens e o tipo novo)
  const fechar = () => (salvo ? onSalvo(salvo) : onFechar());

  async function salvarGeral() {
    if (!erros.validar(nome.trim() ? {} : { nome: "Informe o nome do equipamento." })) return;
    setSalvando(true);
    const r = await salvarCadastro("tipos-equipamento", atual?.id ?? null, { nome: nome.trim(), descricao: descricao.trim() || null, icone: icone || null }, atual);
    setSalvando(false);
    if (!r.ok) { erros.erroDaApi(r); return; }
    if (atual) { onSalvo(r.item); return; }
    setSalvo(r.item); setAba("checklist"); // tipo novo: segue para montar o checklist
  }

  return (
    <Drawer
      aberto={aberto} onFechar={fechar}
      titulo={atual ? (nome || atual.nome) : "Novo tipo de equipamento"}
      abas={[{ id: "geral", label: "Geral", icone: Settings2 }, { id: "checklist", label: "Checklist", icone: ListChecks }, { id: "formularios", label: "Formulários", icone: FileText }]}
      abaAtiva={aba} onAbaChange={(id) => setAba(id as Aba)}
      rodape={aba === "geral" ? (
        <>
          <Button type="button" variant="secondary" onClick={fechar}>Cancelar</Button>
          <Button type="button" loading={salvando} onClick={salvarGeral}><Check className="w-4 h-4" /> Salvar</Button>
        </>
      ) : (
        <Button type="button" variant="secondary" onClick={fechar}>Fechar</Button>
      )}
    >
      <ErrosDoFormulario valor={erros}>
      <ResumoDeErros className="mb-4" />
      {atual && atual.ativo === false && <p className="text-sm bg-atencao-claro border border-atencao/20 text-atencao-texto rounded-lg px-3 py-2 mb-4">Tipo inativo: não aparece para novos equipamentos até ser reativado.</p>}
      {salvo && aba === "checklist" && <p className="text-sm bg-success-50 border border-success-200 text-success-700 rounded-lg px-3 py-2 mb-4">Tipo criado. Monte o checklist abaixo (ou feche).</p>}

      {aba === "geral" ? (
        <div ref={erros.ref} className="space-y-4">
          <FormField label="Nome do equipamento" name="nome" required>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Split, Chiller, VRF" maxLength={120} />
          </FormField>
          <FormField label="Observações">
            <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={4} placeholder="Observações sobre este tipo de equipamento" />
          </FormField>
          <EscolhaIcone valor={icone} automatico={iconeDoTipoBase(atual?.chaveEnum as string | null | undefined)} onChange={setIcone} />
        </div>
      ) : !atual ? (
        <p className="text-sm text-ink-muted py-4">Salve o tipo de equipamento na aba <strong>Geral</strong> para {aba === "checklist" ? "montar o checklist" : "vincular formulários"}.</p>
      ) : aba === "checklist" ? (
        <ChecklistTipo tipoId={atual.id} podeEditar={pode("configuracoes", "gerenciar")} />
      ) : (
        <FormulariosVinculados equipId={atual.id} formOpts={ativos(formOpts)} tiposOs={ativos(tiposOs)} />
      )}
      </ErrosDoFormulario>
    </Drawer>
  );
}

/**
 * O ícone do tipo (o mesmo conjunto do relatório, do app e do escritório). "Automático" = vazio: vale o ícone pelo
 * tipo base, mostrado no próprio botão.
 */
function EscolhaIcone({ valor, automatico, onChange }: { valor: Icone | ""; automatico: Icone; onChange: (v: Icone | "") => void }) {
  const opcoes: { v: Icone | ""; desenho: Icone; rotulo: string; detalhe?: string }[] = [
    { v: "", desenho: automatico, rotulo: "Automático", detalhe: ICONES_EQUIPAMENTO[automatico].nome },
    ...ICONES_NA_TELA.map((i) => ({ v: i, desenho: i, rotulo: ICONES_EQUIPAMENTO[i].nome })),
  ];
  const idRotulo = useId();
  return (
    <div className="space-y-1.5" data-escolha-icone>
      <p id={idRotulo} className="text-sm font-medium text-ink">Ícone</p>
      <div role="radiogroup" aria-labelledby={idRotulo} className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {opcoes.map((o) => {
          const marcado = valor === o.v;
          return (
            <button
              key={o.v || "automatico"} type="button" role="radio" aria-checked={marcado} onClick={() => onChange(o.v)}
              data-icone={o.v || "automatico"} aria-label={o.detalhe ? `${o.rotulo}, pelo tipo base: ${o.detalhe}` : undefined}
              className={cn(
                "flex flex-col items-center justify-center gap-1 min-h-[72px] px-1.5 py-2 rounded-lg border text-center transition-colors",
                marcado ? "border-acento bg-acento-claro ring-1 ring-acento" : "border-surface-border bg-white hover:bg-surface-alt",
              )}
            >
              <IconeEquipamento icone={o.desenho} className={cn("w-7 h-7", o.v ? "text-acento" : "text-ink-muted")} />
              <span className="text-xs font-medium text-ink leading-tight">{o.rotulo}</span>
              {o.detalhe && <span className="text-[11px] text-ink-muted leading-tight">{o.detalhe}</span>}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-ink-muted">Aparece no relatório, no app do colaborador e na lista dos tipos. Automático usa o ícone do tipo base.</p>
    </div>
  );
}

// ─────────────────────────────────────────────
// Aba Formulários — gerencia os vínculos (FormTypeMapping) do equipamento
// ─────────────────────────────────────────────
function FormulariosVinculados({ equipId, formOpts, tiposOs }: { equipId: string; formOpts: FormOpt[]; tiposOs: TipoOsOpt[] }) {
  const [vinculos, setVinculos] = useState<Vinculo[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");

  useEffect(() => {
    let cancelado = false;
    setVinculos(null);
    fetch(`/api/tipos-equipamento/${equipId}/formularios`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (!cancelado) setVinculos(Array.isArray(d) ? d : []); })
      .catch(() => { if (!cancelado) setFalhou(true); });
    return () => { cancelado = true; };
  }, [equipId, tentativa]);

  const base = `/api/tipos-equipamento/${equipId}/formularios`;
  const keyOf = (v: Vinculo) => v.id ?? v._tempId!;

  function addFormulario(opt: FormOpt) {
    setBusca("");
    setVinculos((v) => [
      ...(v ?? []),
      {
        _tempId: crypto.randomUUID(),
        formularioTemplateId: opt.id,
        tipoOsId: "",
        obrigatorioConcluir: false,
        obrigatorioImpedimento: false,
        formulario: { id: opt.id, nome: opt.nome, qtdPerguntas: opt.campos?.length ?? 0 },
        tipoOs: null,
      },
    ]);
  }

  function atualizarLocal(chave: string, patch: Partial<Vinculo>) {
    setVinculos((v) => (v ?? []).map((x) => (keyOf(x) === chave ? { ...x, ...patch } : x)));
  }

  async function selecionarTipoOs(row: Vinculo, tipoOsId: string) {
    setErro("");
    const chave = keyOf(row);
    const to = tiposOs.find((t) => t.id === tipoOsId) ?? null;
    if (row.id) {
      const prev = row.tipoOsId;
      atualizarLocal(chave, { tipoOsId, tipoOs: to });
      const res = await fetch(`${base}/${row.id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipoOsId }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); setErro(e.erro ?? "Não foi possível atualizar. Tente de novo."); atualizarLocal(chave, { tipoOsId: prev, tipoOs: tiposOs.find((t) => t.id === prev) ?? null }); }
    } else {
      // pending → cria o vínculo (precisa do tipo de OS)
      atualizarLocal(chave, { tipoOsId, tipoOs: to });
      const res = await fetch(base, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ formularioTemplateId: row.formularioTemplateId, tipoOsId, obrigatorioConcluir: row.obrigatorioConcluir, obrigatorioImpedimento: row.obrigatorioImpedimento }),
      });
      const data = await res.json();
      if (!res.ok) { setErro(data?.erro ?? "Não foi possível vincular. Tente de novo."); atualizarLocal(chave, { tipoOsId: "", tipoOs: null }); return; }
      setVinculos((v) => (v ?? []).map((x) => (keyOf(x) === chave ? data : x)));
    }
  }

  async function toggleFlag(row: Vinculo, campo: "obrigatorioConcluir" | "obrigatorioImpedimento") {
    if (!row.id) return; // precisa estar persistido (tipo de OS selecionado)
    setErro("");
    const chave = keyOf(row);
    const valor = !row[campo];
    atualizarLocal(chave, { [campo]: valor } as Partial<Vinculo>);
    // auditoria 05/12, C7: a chave volta E a falha aparece (antes revertia em silêncio)
    const falha = await gravarVinculo(`${base}/${row.id}`, "PUT", { [campo]: valor }, "Não foi possível atualizar o vínculo. Tente de novo.");
    if (falha) { setErro(falha); atualizarLocal(chave, { [campo]: !valor } as Partial<Vinculo>); }
  }

  /** Tira o formulário DESTE tipo de equipamento (o formulário continua existindo em Formulários) */
  async function remover(row: Vinculo) {
    const chave = keyOf(row);
    if (row.id) {
      // auditoria 05/12, C7: o vínculo gravado só sai com confirmação; a recusa da API aparece
      if (!(await confirmar({
        titulo: "Excluir vínculo?",
        mensagem: `“${row.formulario.nome}” deixa de ser pedido neste tipo de equipamento${row.tipoOs ? ` nas OS de ${row.tipoOs.nome}` : ""}. O formulário continua cadastrado e as respostas já dadas ficam no histórico.`,
        confirmarTexto: "Excluir vínculo", perigo: true,
      }))) return;
      setErro("");
      const falha = await gravarVinculo(`${base}/${row.id}`, "DELETE", null, "Não foi possível remover o vínculo. Tente de novo.");
      if (falha) { setErro(falha); return; }
      toast("Vínculo excluído.");
    }
    setVinculos((v) => (v ?? []).filter((x) => keyOf(x) !== chave));
  }

  const jaVinculadosIds = new Set((vinculos ?? []).map((v) => v.formularioTemplateId));
  const sugestoes = busca.trim()
    ? formOpts.filter((o) => semAcento(o.nome).includes(semAcento(busca))).slice(0, 8)
    : [];

  if (falhou && vinculos === null) return <ErroAoCarregar oque="os formulários" onTentar={() => { setFalhou(false); setTentativa((n) => n + 1); }} />;
  if (vinculos === null) {
    return <div className="flex items-center gap-2 text-sm text-ink-muted py-3"><Loader2 className="w-4 h-4 animate-spin" /> Carregando formulários…</div>;
  }

  return (
    <div className="space-y-3">
      {erro && <div ref={aVista} role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-vinculos>{erro}</div>}

      {/* Busca de formulário */}
      <div className="relative">
        <div className="relative">
          <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar formulário..." className="pl-9" />
        </div>
        {sugestoes.length > 0 && (
          <div className="absolute z-20 mt-1 w-full bg-white border border-surface-border rounded-lg shadow-card-hover py-1 max-h-64 overflow-y-auto">
            {sugestoes.map((o) => (
              <button
                key={o.id} type="button" onClick={() => addFormulario(o)}
                className="flex items-center justify-between gap-2 w-full px-3 py-2 text-sm text-ink hover:bg-surface-alt text-left"
              >
                <span className="flex items-center gap-2 min-w-0"><FileText className="w-3.5 h-3.5 text-ink-subtle shrink-0" /> <span className="truncate">{o.nome}</span></span>
                <span className="text-xs text-ink-subtle shrink-0">{o.campos?.length ?? 0} pergunta{(o.campos?.length ?? 0) === 1 ? "" : "s"}</span>
                {jaVinculadosIds.has(o.id) && <Check className="w-3.5 h-3.5 text-success-600 shrink-0" />}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Formulários vinculados */}
      {vinculos.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhum formulário vinculado." texto="Pesquise acima para adicionar." />
      ) : (
        <div className="space-y-2">
          {vinculos.map((v) => (
            <div key={v.id ?? v._tempId} className="border border-surface-border rounded-lg p-3 space-y-2.5 bg-white">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium text-ink flex items-center gap-2">
                  <FileText className="w-4 h-4 text-primary-600 shrink-0" />
                  {v.formulario.nome}
                  <span className="text-xs font-normal text-ink-subtle">({v.formulario.qtdPerguntas} pergunta{v.formulario.qtdPerguntas === 1 ? "" : "s"})</span>
                </p>
                <button type="button" onClick={() => remover(v)} title="Excluir vínculo" aria-label={`Excluir o vínculo com ${v.formulario.nome}`} data-remover-vinculo
                  className="p-1 text-ink-subtle hover:text-atrasado shrink-0"><X className="w-4 h-4" aria-hidden /></button>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="sm:w-56">
                  <Select value={v.tipoOsId} onChange={(e) => selecionarTipoOs(v, e.target.value)} placeholder="Tipo de OS…">
                    {tiposOs.map((t) => (<option key={t.id} value={t.id}>{t.nome}</option>))}
                  </Select>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <ChipToggle
                    ativo={v.obrigatorioConcluir}
                    disabled={!v.id}
                    onClick={() => toggleFlag(v, "obrigatorioConcluir")}
                    cor="verde"
                    icone={<Check className="w-3.5 h-3.5" />}
                    label="Obrigatório para concluir a visita"
                  />
                  <ChipToggle
                    ativo={v.obrigatorioImpedimento}
                    disabled={!v.id}
                    onClick={() => toggleFlag(v, "obrigatorioImpedimento")}
                    cor="ambar"
                    icone={<AlertTriangle className="w-3.5 h-3.5" />}
                    label="Obrigatório para registrar impedimento"
                  />
                </div>
              </div>
              {!v.id && <p className="text-xs text-atencao-texto">Selecione o tipo de OS para salvar este vínculo.</p>}
            </div>
          ))}
        </div>
      )}

      <p className="text-[11px] text-ink-subtle">Cada tipo de OS pode ter um formulário por equipamento. Os formulários são criados em <strong>Formulários</strong>.</p>
    </div>
  );
}

function ChipToggle({ ativo, disabled, onClick, cor, icone, label }: {
  ativo: boolean; disabled?: boolean; onClick: () => void; cor: "verde" | "ambar"; icone: React.ReactNode; label: string;
}) {
  const on = cor === "verde" ? "bg-success-50 border-success-300 text-success-700" : "bg-atencao-claro border-atencao/40 text-atencao-texto";
  return (
    <button
      type="button" onClick={onClick} disabled={disabled} title={label}
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-colors",
        ativo ? on : "bg-white border-surface-border text-ink-muted hover:bg-surface-alt",
        disabled && "opacity-50 cursor-not-allowed",
      )}
    >
      {icone}
      <span className="hidden md:inline">{label}</span>
      <span className="md:hidden">{cor === "verde" ? "Concluir" : "Impedimento"}</span>
    </button>
  );
}
