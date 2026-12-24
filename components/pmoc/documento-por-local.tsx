"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, ExternalLink, Loader2, Mail, MessageCircle } from "lucide-react";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { dataBR } from "@/lib/pmoc";
import type { CanalEnvio } from "@/lib/pmoc-avisos";
import { envioPorEmail, type LocaisDoPlano, type LocalDoPlano } from "@/lib/pmoc-locais";
import { tituloCompetencia } from "@/lib/pmoc-relatorio-mensal";

const URL_LOCAIS = (id: string) => `/api/pmocs/${id}/locais`;

function useLocais(pmocId: string) {
  const [dados, setDados] = useState<LocaisDoPlano | null>(null);
  const [erro, setErro] = useState("");
  const carregar = useCallback(async () => {
    setErro("");
    try {
      const r = await fetch(URL_LOCAIS(pmocId), { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d?.locais)) { setErro(d?.erro ?? "Não foi possível carregar os locais. Tente de novo."); return; }
      setDados(d);
    } catch { setErro("Sem conexão. Tente de novo."); }
  }, [pmocId]);
  useEffect(() => { void carregar(); }, [carregar]);
  return { dados, setDados, erro, carregar };
}

const ACAO = "inline-flex items-center justify-center w-10 h-10 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-alt disabled:opacity-50 shrink-0";

/**
 * O plano que cobre vários locais: o PDF de cada um, com o endereço, os equipamentos e os registros só dele (lib/pmoc-local),
 * e o envio ao responsável por ele. `bloqueio` é o motivo de não poder enviar; quem só visualiza abre e baixa.
 */
export function DocumentoPorLocal({ pmocId, meses, bloqueio, podeEnviar, onFechar, aoEnviar }: {
  pmocId: string; meses: string[]; bloqueio: string | null; podeEnviar: boolean; onFechar: () => void; aoEnviar?: () => void;
}) {
  const { pode } = usePermissoes();
  const { dados, setDados, erro, carregar } = useLocais(pmocId);
  const [mes, setMes] = useState("");
  const [fazendo, setFazendo] = useState("");
  const [falha, setFalha] = useState("");
  const podeDefinir = pode("clientes", "editar"), enviar = podeEnviar && !bloqueio;
  const url = (local: string) => `/api/pmocs/${pmocId}/${mes ? `relatorio-mensal?mes=${mes}&` : "documento?"}local=${encodeURIComponent(local)}&inline=1`;

  async function pedir(canal: CanalEnvio, l: LocalDoPlano): Promise<{ publicUrl?: string; whatsappUrl?: string; mailtoUrl?: string; emailEnviado?: boolean } | string> {
    try {
      const r = await fetch(`/api/pmocs/${pmocId}/enviar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ canal, local: l.id, ...(mes ? { mes } : {}) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.erroEmail) return d.erro ?? d.erroEmail ?? "Não foi possível enviar. Tente de novo.";
      aoEnviar?.();
      return d;
    } catch { return "Sem conexão. Tente de novo."; }
  }
  async function enviarUm(canal: CanalEnvio, l: LocalDoPlano) {
    setFalha(""); setFazendo(`${canal} ${l.id}`);
    const aba = canal === "WHATSAPP" ? abaPendente() : null; // abre já no clique: depois de esperar, o navegador bloquearia
    const d = await pedir(canal, l);
    setFazendo("");
    if (typeof d === "string") { aba?.fechar(); setFalha(`${l.nome}: ${d}`); return; }
    if (canal === "WHATSAPP") { aba?.ir(d.whatsappUrl!); toast(`${l.nome}: ${l.responsavel?.whatsapp ? `conversa aberta com ${l.responsavel.nome}.` : "escolha o contato na conversa."}`, l.responsavel?.whatsapp ? "sucesso" : "info"); return; }
    if (canal === "LINK") {
      try { await navigator.clipboard.writeText(d.publicUrl!); toast(`${l.nome}: link copiado.`); } catch { setFalha(`Copie o link: ${d.publicUrl}`); }
      return;
    }
    if (d.emailEnviado) toast(`${l.nome}: e-mail enviado para ${l.responsavel!.nome}.`);
    else if (d.mailtoUrl) window.location.href = d.mailtoUrl;
  }
  async function enviarTodos(recebem: LocalDoPlano[]) {
    setFalha(""); const erros: string[] = [];
    for (const l of recebem) { setFazendo(`TODOS ${l.id}`); const d = await pedir("EMAIL", l); if (typeof d === "string") erros.push(`${l.nome}: ${d}`); }
    setFazendo("");
    const ok = recebem.length - erros.length;
    if (ok) toast(ok === 1 ? "1 e-mail enviado." : `${ok} e-mails enviados.`);
    if (erros.length) setFalha(erros.join(" "));
  }
  async function definir(l: LocalDoPlano, contatoId: string) {
    setFalha(""); setFazendo(`RESP ${l.id}`);
    try {
      const r = await fetch(URL_LOCAIS(pmocId), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ local: l.id, contatoId: contatoId || null }) });
      const d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d?.locais)) setFalha(d?.erro ?? "Não foi possível salvar o responsável. Tente de novo.");
      else { setDados(d); toast("Responsável salvo no cadastro do local."); }
    } catch { setFalha("Sem conexão. Tente de novo."); } finally { setFazendo(""); }
  }

  const { recebem, semEmail } = envioPorEmail(dados?.locais ?? []);
  return (
    <Modal aberto onFechar={onFechar} titulo="Documentos por local" tamanho="media">
      <div className="space-y-4" data-documento-por-local>
        {bloqueio && podeEnviar && <p className="text-sm text-ink" data-envio-bloqueado>{bloqueio}</p>}
        {meses.length > 0 && (
          <FormField label="Documento" name="documento">
            <Select aria-label="Documento" value={mes || "plano"} onChange={(e) => setMes(e.target.value === "plano" ? "" : e.target.value)} data-documento-do-local>
              <option value="plano">Documento do plano</option>
              {meses.map((m) => <option key={m} value={m}>Relatório de {tituloCompetencia(m)}</option>)}
            </Select>
          </FormField>
        )}
        {erro ? <ErroAoCarregar oque="os locais" motivo={erro} onTentar={() => void carregar()} data-erro-locais />
          : !dados ? <p className="flex items-center justify-center gap-2 text-sm text-ink-muted py-8"><Loader2 className="w-4 h-4 animate-spin" /> Carregando os locais…</p>
          : (
            <ul className="divide-y divide-surface-linha rounded-lg border border-surface-border">
              {dados.locais.map((l) => (
                <li key={l.id} className="px-3 py-2.5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center" data-local={l.id}>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink break-words">{l.nome}</p>
                    <p className="text-xs text-ink-muted">{l.equipamentos} {l.equipamentos === 1 ? "equipamento" : "equipamentos"}</p>
                  </div>
                  {podeDefinir ? (
                    <Select aria-label={`Responsável: ${l.nome}`} value={l.responsavel?.id ?? ""} disabled={!!fazendo} onChange={(e) => void definir(l, e.target.value)} data-responsavel-local>
                      <option value="">Sem responsável</option>
                      {dados.contatos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </Select>
                  ) : <p className={cn("text-sm", l.responsavel ? "text-ink" : "text-ink-muted")} data-responsavel-local>{l.responsavel?.nome ?? "Sem responsável"}</p>}
                  <div className="flex items-center justify-end">
                    <a href={url(l.id)} target="_blank" rel="noopener noreferrer" data-abrir-local className="inline-flex items-center gap-1 h-10 px-2 text-sm font-medium text-acento hover:underline mr-auto sm:mr-0">Abrir <ExternalLink className="w-3.5 h-3.5" aria-hidden /></a>
                    {enviar && (
                      <>
                        <button type="button" className={ACAO} disabled={!!fazendo} title="Enviar por WhatsApp" aria-label={`Enviar por WhatsApp: ${l.nome}`} onClick={() => void enviarUm("WHATSAPP", l)} data-canal="WHATSAPP"><MessageCircle className="w-4 h-4" /></button>
                        <button type="button" className={ACAO} disabled={!!fazendo || !l.responsavel?.email} title={l.responsavel?.email ? "Enviar por e-mail" : "Sem responsável com e-mail"} aria-label={`Enviar por e-mail: ${l.nome}`} onClick={() => void enviarUm("EMAIL", l)} data-canal="EMAIL"><Mail className="w-4 h-4" /></button>
                        <button type="button" className={ACAO} disabled={!!fazendo} title="Copiar link" aria-label={`Copiar link: ${l.nome}`} onClick={() => void enviarUm("LINK", l)} data-canal="LINK"><Copy className="w-4 h-4" /></button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        {falha && <p role="alert" className="text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2 break-words" data-erro-envio>{falha}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-surface-border">
          {enviar && dados?.emailDaEmpresa && semEmail.length > 0 && recebem.length > 0 && <p className="text-xs text-ink-muted mr-auto" data-sem-email>{semEmail.length === 1 ? "1 local sem e-mail do responsável." : `${semEmail.length} locais sem e-mail do responsável.`}</p>}
          <Button type="button" variant="secondary" onClick={onFechar}>Fechar</Button>
          {enviar && dados?.emailDaEmpresa && recebem.length > 0 && (
            <Button type="button" loading={fazendo.startsWith("TODOS")} disabled={!!fazendo} onClick={() => void enviarTodos(recebem)} data-enviar-a-todos><Mail className="w-4 h-4" /> Enviar a {recebem.length} {recebem.length === 1 ? "responsável" : "responsáveis"}</Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Na aba Acompanhamento do plano de vários locais: o cumprido de cada um, com o responsável e a próxima visita */
export function CumpridoPorLocal({ pmocId, onDocumentos }: { pmocId: string; onDocumentos?: () => void }) {
  const { dados, erro, carregar } = useLocais(pmocId);
  if (erro) return <ErroAoCarregar oque="os locais" motivo={erro} onTentar={() => void carregar()} data-erro-locais />;
  if (!dados || dados.locais.length < 2) return null;
  const celula = "px-4 py-2.5 text-sm";
  return (
    <section className="rounded-xl border border-surface-border bg-white overflow-hidden" data-cumprido-por-local>
      <div className="px-4 py-3 border-b border-surface-border flex items-center justify-between gap-3">
        <h2 className="font-semibold text-ink flex items-center gap-1.5">Por local <Dica rotulo="Por local" texto="Manutenções devidas até hoje, equipamento por equipamento, só com os equipamentos de cada local." lado="direita" /></h2>
        {onDocumentos && <button type="button" onClick={onDocumentos} data-abrir-documentos className="text-sm font-medium text-acento hover:underline min-h-10">Documentos por local</button>}
      </div>
      <table className="w-full hidden sm:table">
        <thead><tr className="text-left text-xs text-ink-muted border-b border-surface-linha">{["Local", "Responsável", "Cumprido", "Atrasadas", "Não realizadas", "Próxima visita"].map((t, i) => <th key={t} className={cn("px-4 py-2 font-medium", i > 1 && "text-right")}>{t}</th>)}</tr></thead>
        <tbody className="divide-y divide-surface-linha">
          {dados.locais.map((l) => (
            <tr key={l.id} data-linha-local={l.id}>
              <td className={cn(celula, "font-medium text-ink")}>{l.nome}</td>
              <td className={cn(celula, l.responsavel ? "text-ink" : "text-ink-muted")}>{l.responsavel?.nome ?? "Sem responsável"}</td>
              <td className={cn(celula, "text-right tabular-nums text-ink whitespace-nowrap")}>{cumprido(l)}</td>
              <td className={cn(celula, "text-right tabular-nums", l.atrasadas ? "text-atrasado-texto font-semibold" : "text-ink-subtle")}>{l.atrasadas}</td>
              <td className={cn(celula, "text-right tabular-nums", l.naoRealizadas ? "text-atencao-texto font-semibold" : "text-ink-subtle")}>{l.naoRealizadas}</td>
              <td className={cn(celula, "text-right tabular-nums text-ink-muted whitespace-nowrap")}>{l.proxima ? dataBR(l.proxima) : "Nenhuma"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="sm:hidden divide-y divide-surface-linha">
        {dados.locais.map((l) => (
          <li key={l.id} className="px-4 py-3 space-y-0.5" data-cartao-local={l.id}>
            <p className="flex justify-between gap-3 text-sm"><span className="font-medium text-ink break-words min-w-0">{l.nome}</span><span className="text-ink tabular-nums whitespace-nowrap">{cumprido(l)}</span></p>
            <p className="text-xs text-ink-muted">{l.responsavel?.nome ?? "Sem responsável"} · {l.proxima ? `próxima em ${dataBR(l.proxima)}` : "nenhuma visita prevista"}</p>
            {(l.atrasadas > 0 || l.naoRealizadas > 0) && <p className="text-xs font-medium text-atrasado-texto">{[l.atrasadas && `${l.atrasadas} ${l.atrasadas === 1 ? "atrasada" : "atrasadas"}`, l.naoRealizadas && `${l.naoRealizadas} ${l.naoRealizadas === 1 ? "não realizada" : "não realizadas"}`].filter(Boolean).join(" · ")}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
const cumprido = (l: LocalDoPlano) => (l.percentual === null ? "Nada devido" : `${l.realizadas} de ${l.devidas} (${l.percentual}%)`);
