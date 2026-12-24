"use client";

import { confirmar, toast } from "@/components/ui/avisos";
import { acento } from "@/lib/ui/tokens";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { cn, formatarDataHora, formatarPrazoHoras, LABELS_RESPONSAVEL_PRAZO, LABELS_STATUS_OS_PRAZO } from "@/lib/utils";
import { Plus, CheckCircle2, AlertTriangle, Circle, ChevronLeft, ChevronRight, RotateCcw, Trash2, Timer } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

interface Etapa {
  id: string; nome: string; prazoHoras: number; prazoLimite: string;
  status: string; responsavel: string; concluidaEm?: string | null; concluidaPor?: string | null; ordem: number;
}
interface Prazo {
  id: string; nome: string; status: string; etapaAtual: number;
  etapas: Etapa[]; template?: { cor?: string } | null;
}

export function OsPrazos({ osId }: { osId: string }) {
  // Criar, avançar e cancelar prazo exigem editar a OS (mesma regra da API)
  const podeEditar = usePermissoes().pode("ordens", "editar");
  const [prazos, setPrazos] = useState<Prazo[]>([]);
  const [loading, setLoading] = useState(true);
  const [adicionando, setAdicionando] = useState(false);
  const [templateId, setTemplateId] = useState("");
  const [erro, setErro] = useState("");
  const [falhou, setFalhou] = useState(false);
  const [acao, setAcao] = useState<string | null>(null);

  function carregar() {
    setFalhou(false);
    fetch(`/api/ordens/${osId}/prazos`).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => setPrazos(Array.isArray(d) ? d : [])).catch(() => setFalhou(true)).finally(() => setLoading(false));
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function adicionar() {
    if (!templateId) return;
    setAcao("add"); setErro("");
    try {
      const res = await fetch(`/api/ordens/${osId}/prazos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ templateId }) });
      if (res.ok) { setAdicionando(false); setTemplateId(""); carregar(); return; }
      const d = await res.json().catch(() => null);
      setErro(d?.erro ?? "Não foi possível adicionar as etapas. Tente de novo.");
    } catch { setErro("Sem conexão: as etapas não foram adicionadas. Tente de novo."); } finally { setAcao(null); }
  }

  // auditoria 05/12, O2: falha em avançar/cancelar dá mensagem, como no "adicionar"
  async function avancar(prazoId: string) {
    setAcao(prazoId);
    try {
      const res = await fetch(`/api/os-prazos/${prazoId}/avancar`, { method: "POST" });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.whatsappUrl) window.open(data.whatsappUrl, "_blank", "noopener");
        if (data?.aviso) toast(data.aviso, "info");
        carregar();
        return;
      }
      const d = await res.json().catch(() => null);
      toast(d?.erro ?? "Não foi possível avançar a etapa. Tente de novo.", "erro");
    } catch { toast("Sem conexão: a etapa não foi avançada. Tente de novo.", "erro"); } finally { setAcao(null); }
  }

  // CE-13: a etapa avançada ou as etapas canceladas por engano voltam
  async function voltar(prazoId: string, cancelado: boolean) {
    setAcao(`voltar:${prazoId}`);
    try {
      const res = await fetch(`/api/os-prazos/${prazoId}/voltar`, { method: "POST" });
      const d = await res.json().catch(() => null);
      if (!res.ok) { toast(d?.erro ?? "Não foi possível voltar a etapa. Tente de novo.", "erro"); return; }
      toast(cancelado ? "Etapas retomadas." : `Etapa ${d?.etapa ?? "anterior"} em andamento.`); carregar();
    } catch { toast("Sem conexão: a etapa não mudou. Tente de novo.", "erro"); } finally { setAcao(null); }
  }

  async function cancelar(prazoId: string) {
    if (!(await confirmar({ titulo: "Cancelar as etapas?", mensagem: "Os prazos destas etapas deixam de contar na OS. Esta ação não pode ser desfeita.", perigo: true, confirmarTexto: "Cancelar etapas", cancelarTexto: "Voltar" }))) return;
    setAcao(`cancelar:${prazoId}`);
    try {
      const res = await fetch(`/api/os-prazos/${prazoId}`, { method: "DELETE" });
      if (res.ok) { carregar(); return; }
      const d = await res.json().catch(() => null);
      toast(d?.erro ?? "Não foi possível cancelar as etapas. Tente de novo.", "erro");
    } catch { toast("Sem conexão: as etapas não foram canceladas. Tente de novo.", "erro"); } finally { setAcao(null); }
  }

  if (loading) return <p className="text-sm text-ink-subtle text-center py-8">Carregando…</p>;
  if (falhou && !prazos.length) return <ErroAoCarregar compacto oque="as etapas" onTentar={() => { setLoading(true); carregar(); }} />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="section-title flex items-center gap-2"><Timer className="w-4 h-4 text-primary-600" /> Etapas com prazo</h3>
        {podeEditar && !adicionando && (
          <Button variant="outline" size="sm" onClick={() => setAdicionando(true)}>
            <Plus className="w-4 h-4" /> Adicionar etapas
          </Button>
        )}
      </div>

      {adicionando && (
        <div className="border border-primary-200 bg-primary-50/30 rounded-lg p-4 space-y-2">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="text-xs font-semibold text-ink">Modelo de etapas</label>
              {/* Só modelos ativos (o servidor recusa modelo inativo em prazo novo) */}
              <SeletorCadastro entidade="modelos-prazo" valor={templateId} onChange={(v) => setTemplateId(v)} placeholder="Selecione um modelo" className="mt-1" />
            </div>
            <Button onClick={adicionar} loading={acao === "add"} disabled={!templateId}>Criar</Button>
            <Button variant="secondary" onClick={() => { setAdicionando(false); setErro(""); }}>Cancelar</Button>
          </div>
          {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
        </div>
      )}

      {prazos.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhuma etapa com prazo nesta OS." />
      ) : (
        <div className="space-y-4">
          {prazos.map((p) => {
            const ativo = p.status === "ATIVO" || p.status === "ATRASADO";
            return (
              <div key={p.id} className="border border-surface-border rounded-lg p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: p.template?.cor ?? acento.DEFAULT }} />
                    <span className="font-semibold text-ink">{p.nome}</span>
                    <span className={cn(
                      "text-xs font-medium px-2 py-0.5 rounded-full",
                      p.status === "CONCLUIDO" ? "bg-success-50 text-success-700" :
                      p.status === "ATRASADO" ? "bg-atrasado-claro text-atrasado-texto" :
                      p.status === "CANCELADO" ? "bg-surface-linha text-ink-muted" : "bg-primary-50 text-primary-700",
                    )}>{LABELS_STATUS_OS_PRAZO[p.status]}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap justify-end">
                    {podeEditar && (p.status === "CANCELADO" || p.status === "CONCLUIDO" || p.etapas.some((e) => e.ordem < p.etapaAtual)) && (
                      <Button size="sm" variant="secondary" onClick={() => voltar(p.id, p.status === "CANCELADO")} loading={acao === `voltar:${p.id}`} data-voltar-etapa={p.id}>
                        {p.status === "CANCELADO" ? <><RotateCcw className="w-3.5 h-3.5" /> Retomar</> : <><ChevronLeft className="w-3.5 h-3.5" /> Voltar etapa</>}
                      </Button>
                    )}
                    {podeEditar && ativo && (
                      <Button size="sm" variant="primary" onClick={() => avancar(p.id)} loading={acao === p.id}>
                        Avançar etapa <ChevronRight className="w-3.5 h-3.5" />
                      </Button>
                    )}
                    {podeEditar && p.status !== "CANCELADO" && p.status !== "CONCLUIDO" && (
                      <button onClick={() => cancelar(p.id)} disabled={acao === `cancelar:${p.id}`} className="p-1.5 text-ink-muted hover:text-atrasado hover:bg-atrasado-claro rounded" title="Cancelar etapas" aria-label="Cancelar etapas"><Trash2 className="w-3.5 h-3.5" /></button>
                    )}
                  </div>
                </div>

                {/* Linha do tempo */}
                <ol className="relative border-l-2 border-surface-border ml-2 space-y-4">
                  {p.etapas.map((e) => {
                    const concluida = e.status === "CONCLUIDA";
                    const atrasada = e.status === "ATRASADA";
                    const emAndamento = e.status === "EM_ANDAMENTO";
                    return (
                      <li key={e.id} className="ml-5">
                        <span className={cn(
                          "absolute -left-[11px] flex items-center justify-center w-5 h-5 rounded-full ring-4 ring-white",
                          concluida ? "bg-success-500" : atrasada ? "bg-atrasado" : emAndamento ? "bg-acento animate-pulse" : "bg-surface-border",
                        )}>
                          {concluida ? <CheckCircle2 className="w-3 h-3 text-white" /> : atrasada ? <AlertTriangle className="w-3 h-3 text-white" /> : <Circle className="w-2 h-2 text-white fill-white" />}
                        </span>
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className={cn("text-sm font-medium", concluida ? "text-ink-muted line-through" : atrasada ? "text-atrasado-texto" : "text-ink")}>
                              {e.nome}
                            </p>
                            <p className="text-xs text-ink-muted">
                              {LABELS_RESPONSAVEL_PRAZO[e.responsavel]} · prazo {formatarPrazoHoras(e.prazoHoras)} · limite {formatarDataHora(e.prazoLimite)}
                            </p>
                            {concluida && e.concluidaEm && (
                              <p className="inline-flex items-center gap-1 text-[11px] text-ok-texto"><CheckCircle2 className="w-3 h-3" aria-hidden="true" /> Concluída em {formatarDataHora(e.concluidaEm)}{e.concluidaPor ? ` por ${e.concluidaPor}` : ""}</p>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
