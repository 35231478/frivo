"use client";

import { useEffect, useMemo, useState } from "react";
import { Eye, Pencil, Plus } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { EditorModeloEmail, type ModeloEmail, type RemetenteDaEmpresa } from "@/components/config/editor-modelo-email";
import { SomenteLeitura, erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { TEMPLATES_PARA_CARREGAR } from "@/lib/email-templates";
import { tipoDoModelo, ultimaEdicao } from "@/lib/email-modelo";
import { cn } from "@/lib/utils";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

const AJUDA = "Remetente, assunto e corpo de cada e-mail automático. Sem modelo próprio, o sistema usa o texto padrão. Modelo inativo: aquele e-mail não é enviado. Os de senha, convite e código ficam sempre ativos.";
const COLUNAS = "sm:grid sm:grid-cols-[minmax(0,1fr)_9rem_9.5rem_4.5rem_5rem] sm:items-center sm:gap-3";

/**
 * Configurações › Modelos de e-mail: a lista (o modelo, o tipo, a última edição e Editar) e o editor em texto comum
 * (components/config/editor-modelo-email). Só quem tem Configurações › gerenciar edita ou carrega os modelos padrão (o
 * servidor recusa de qualquer jeito); sem ela, abre para leitura.
 */
export function EmailTemplatesClient() {
  const podeEditar = usePodeGerenciarConfig();
  const [templates, setTemplates] = useState<ModeloEmail[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [editando, setEditando] = useState<ModeloEmail | null>(null);
  const [remetente, setRemetente] = useState<RemetenteDaEmpresa>(null);

  // auditoria 05/12, C4: falha na leitura é ERRO (mensagem + Tentar de novo), não "Nenhum modelo próprio"
  const [erroCarga, setErroCarga] = useState("");
  useEffect(() => { void carregar(); void lerRemetente(); }, []);
  async function carregar() {
    setCarregando(true); setErroCarga("");
    try {
      const r = await fetch("/api/email/templates");
      if (!r.ok) { setErroCarga(await erroDaResposta(r, "Não foi possível carregar os modelos de e-mail. Tente de novo.")); return; }
      const d = await r.json().catch(() => null);
      if (!Array.isArray(d)) { setErroCarga("Não foi possível carregar os modelos de e-mail. Tente de novo."); return; }
      setTemplates(d);
    } catch { setErroCarga("Sem conexão: os modelos de e-mail não foram carregados. Tente de novo."); } finally { setCarregando(false); }
  }
  /** O remetente da empresa, para mostrar no editor. Falhou: a tela segue sem ele (o servidor confere ao salvar) */
  async function lerRemetente() {
    try {
      const r = await fetch("/api/email/config");
      const d = r.ok ? await r.json() : null;
      if (d && !Array.isArray(d)) setRemetente({ email: d.remetente ?? null, nome: d.nomeRemetente ?? null });
    } catch { /* sem o remetente na tela */ }
  }

  /** Cria os modelos padrão que ainda não existem (os já editados ficam como estão) */
  async function carregarPadroes() {
    setCarregando(true);
    try {
      const res = await fetch("/api/email/templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurarPadroes: true }) });
      if (!res.ok) { toast(await erroDaResposta(res, "Não foi possível carregar os modelos padrão. Tente de novo."), "erro"); return; }
      const d = await res.json();
      const lista = Array.isArray(d) ? d : [];
      const novos = lista.length - templates.length;
      setTemplates(lista);
      toast(novos > 0 ? `${novos} ${novos === 1 ? "modelo padrão adicionado" : "modelos padrão adicionados"}.` : "Nenhum modelo padrão faltando.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setCarregando(false); }
  }

  async function salvar(id: string, dados: { assunto: string; corpo: string; ativo: boolean; remetenteEmail: string | null }) {
    try {
      const res = await fetch(`/api/email/templates/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) });
      const j = await res.json().catch(() => null);
      // Gravação nunca falha em silêncio (UX-3)
      if (!res.ok || !j) return { erro: j?.erro ?? "Não foi possível salvar o modelo. Tente de novo.", campo: j?.campo };
      setTemplates((p) => p.map((x) => (x.id === j.id ? j : x)));
      setEditando(null);
      toast("Modelo de e-mail salvo.");
      return null;
    } catch { return { erro: "Sem conexão. Tente de novo." }; }
  }

  async function excluir(id: string) {
    try {
      const res = await fetch(`/api/email/templates/${id}`, { method: "DELETE" });
      if (!res.ok) { toast(await erroDaResposta(res, "Não foi possível excluir o modelo. Tente de novo."), "erro"); return false; }
      setTemplates((p) => p.filter((x) => x.id !== id));
      setEditando(null);
      toast("Modelo de e-mail excluído.");
      return true;
    } catch { toast("Sem conexão. Tente de novo.", "erro"); return false; }
  }

  const lista = useMemo(
    () => templates.map((t) => ({ ...t, rotuloTipo: tipoDoModelo(t.tipo) })).sort((a, b) => a.rotuloTipo.localeCompare(b.rotuloTipo, "pt-BR") || (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR")),
    [templates],
  );

  if (carregando) return <p className="text-sm text-ink-subtle text-center py-8">Carregando…</p>;
  if (erroCarga) return <ErroAoCarregar oque="os modelos de e-mail" motivo={erroCarga} onTentar={() => void carregar()} />;

  return (
    <div className="space-y-4" data-modelos-email>
      {templates.length === 0 ? (
        <PrimeiraVez frase="Nenhum modelo próprio." texto="Os e-mails saem com o texto padrão."
          acao={podeEditar ? <Button onClick={carregarPadroes} data-carregar-padroes><Plus className="w-4 h-4" aria-hidden /> Carregar modelos padrão</Button> : <SomenteLeitura className="justify-center" />} data-sem-modelos />
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-sm text-ink-muted flex items-center gap-1" data-total-modelos-email>{templates.length} {templates.length === 1 ? "modelo" : "modelos"} <Dica texto={AJUDA} rotulo="Modelos de e-mail" /></p>
            {podeEditar && TEMPLATES_PARA_CARREGAR.some((p) => !templates.some((t) => t.tipo === p.tipo)) && (
              <Button variant="secondary" onClick={carregarPadroes} data-carregar-padroes><Plus className="w-4 h-4" aria-hidden /> Carregar modelos que faltam</Button>
            )}
          </div>
          <div className="rounded-lg border border-surface-border overflow-hidden">
            <div className={cn("hidden px-4 py-2 bg-surface-alt text-xs font-medium text-ink-muted", COLUNAS)} aria-hidden>
              <span>Modelo</span><span>Tipo</span><span>Última edição</span><span>Situação</span><span />
            </div>
            <ul className="divide-y divide-surface-border">
              {lista.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setEditando(t)} data-modelo-email={t.id} className={cn("w-full text-left px-4 py-3 hover:bg-surface-alt/60 transition-colors", COLUNAS)}>
                    <span className="block min-w-0">
                      <span className="block text-sm font-semibold text-ink sm:truncate" title={t.nome}>{t.nome}</span>
                      <span className="block text-xs text-ink-muted truncate" title={t.assunto}>{t.assunto}</span>
                    </span>
                    <span className="mt-1 mr-3 inline-block sm:mt-0 sm:mr-0 sm:block text-xs sm:text-sm text-ink" data-tipo-modelo>{t.rotuloTipo}</span>
                    <span className="mr-3 inline-block sm:mr-0 sm:block text-xs sm:text-sm text-ink-muted tabular-nums" data-ultima-edicao>{ultimaEdicao(t) ?? "Sem edição"}</span>
                    <span className="mr-3 sm:mr-0"><span className={cn("inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full", t.ativo ? "bg-success-50 text-success-700" : "bg-surface-alt text-ink-muted")}>{t.ativo ? "Ativo" : "Inativo"}</span></span>
                    <span className="inline-flex items-center gap-1 text-sm font-medium text-acento sm:justify-end">{podeEditar ? <><Pencil className="w-3.5 h-3.5" aria-hidden /> Editar</> : <><Eye className="w-3.5 h-3.5" aria-hidden /> Ver</>}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {!podeEditar && <SomenteLeitura />}
        </>
      )}
      {editando && (
        <EditorModeloEmail key={editando.id} modelo={editando} remetente={remetente} podeEditar={podeEditar} onFechar={() => setEditando(null)} onSalvar={(d) => salvar(editando.id, d)} onExcluir={() => excluir(editando.id)} />
      )}
    </div>
  );
}
