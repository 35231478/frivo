"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Archive, CheckCircle2, Download, Loader2, Send } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { PARAMS_PERIODO } from "@/lib/periodo";
import { conferirDestinatarios, limparDestinatarios, MSG_LOTE_GRANDE, MSG_LOTE_VAZIO } from "@/lib/nfse/lote";
import { formatarDataHora, formatarMoeda } from "@/lib/utils";
import type { PreviaLote } from "@/lib/nfse/lote-server";

/** Os parâmetros de período da URL da tela (o lote é do mesmo período que a lista mostra) */
export function paramsDoPeriodo(sp: Pick<URLSearchParams, "get">): Record<string, string> {
  const saida: Record<string, string> = {};
  for (const chave of Object.keys(PARAMS_PERIODO)) {
    const v = sp.get(chave);
    if (v) saida[chave] = v;
  }
  return saida;
}

/**
 * Frente F, item 2: "Notas do período" na central de notas. O diálogo mostra quantas notas o período tem e oferece o
 * zip (PDF e XML de cada nota e o resumo.csv) e o envio por e-mail ao contador, com o zip anexo. O contador (somente
 * leitura) só baixa.
 */
export function LoteNotas() {
  const searchParams = useSearchParams();
  const periodo = useMemo(() => paramsDoPeriodo(searchParams), [searchParams]);
  const qs = new URLSearchParams(periodo).toString();
  const { pode, podeVer } = usePermissoes();
  const podeEnviar = pode("financeiro", "fiscal");
  const [aberto, setAberto] = useState(false);
  const [previa, setPrevia] = useState<PreviaLote | null>(null);
  const [erroPrevia, setErroPrevia] = useState<string | null>(null);
  const [baixando, setBaixando] = useState(false);
  const [escolhidos, setEscolhidos] = useState<Set<string>>(new Set());
  const [outros, setOutros] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [enviado, setEnviado] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    setPrevia(null); setErroPrevia(null); setErroEnvio(null); setEnviado(null);
    fetch(`/api/fiscal/notas/lote/previa?${qs}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (!r.ok) { setErroPrevia(d.erro ?? "Não foi possível carregar as notas do período."); return; }
        setPrevia(d);
        setEscolhidos(new Set((d as PreviaLote).contadores.map((c) => c.email)));
      })
      .catch(() => vivo && setErroPrevia("Sem conexão. Tente novamente."));
    return () => { vivo = false; };
  }, [aberto, qs]);

  const semNotas = !!previa && (previa.totais.notas === 0 || previa.excede);
  const motivoSemNotas = previa?.excede ? MSG_LOTE_GRANDE : MSG_LOTE_VAZIO;
  const destinatarios = limparDestinatarios([...escolhidos, outros]);

  async function baixar() {
    setBaixando(true);
    try {
      const r = await fetch(`/api/fiscal/notas/lote?${qs}`);
      if (!r.ok) { const d = await r.json().catch(() => ({})); toast(d.erro ?? "Não foi possível montar o zip.", "erro"); return; }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = previa?.nomeArquivo ?? "notas-fiscais.zip";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      const faltando = Number(r.headers.get("X-Arquivos-Faltando") ?? 0);
      toast(faltando ? `Zip baixado. Faltou ${faltando === 1 ? "1 arquivo" : `${faltando} arquivos`}: veja o resumo.csv.` : "Zip baixado.", faltando ? "info" : "sucesso");
    } catch { toast("Sem conexão. Tente novamente.", "erro"); } finally { setBaixando(false); }
  }

  async function enviar() {
    setErroEnvio(null); setEnviado(null);
    const problema = conferirDestinatarios(destinatarios);
    if (problema) { setErroEnvio(problema); return; }
    setEnviando(true);
    try {
      const r = await fetch("/api/fiscal/notas/lote/enviar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodo, para: destinatarios, mensagem: mensagem.trim() || null }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErroEnvio(d.erro ?? "Não foi possível enviar."); return; }
      setEnviado(`Enviado para ${(d.para as string[]).join(", ")}.${d.faltas ? ` Faltou ${d.faltas === 1 ? "1 arquivo" : `${d.faltas} arquivos`}: veja o resumo.csv.` : ""}`);
      setPrevia((p) => (p ? { ...p, ultimoEnvio: { para: (d.para as string[]).join(", "), em: new Date().toISOString() } } : p));
      toast("Notas enviadas.", "sucesso");
    } catch { setErroEnvio("Sem conexão. Tente novamente."); } finally { setEnviando(false); }
  }

  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setAberto(true)} className="ml-auto shrink-0 whitespace-nowrap" data-lote-notas>
        <Archive className="w-4 h-4" /> Notas do período
      </Button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo={previa ? `Notas de ${previa.periodo.rotulo}` : "Notas do período"} tamanho="md" folha>
        {erroPrevia ? <p role="alert" className="text-sm text-atrasado">{erroPrevia}</p>
          : !previa ? <div className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</div>
          : (
            <div className="space-y-5 text-sm">
              <div className="space-y-1" data-lote-resumo>
                <p className="text-base font-semibold text-ink">{previa.legenda}</p>
                {previa.totais.autorizadas > 0 && <p className="text-ink-muted">{formatarMoeda(previa.totais.valorAutorizado)} em notas autorizadas</p>}
                <p className="text-ink-muted">Notas de produção autorizadas e canceladas. A pesquisa da lista não muda o lote.</p>
              </div>
              {semNotas && <p className="text-ink-muted" data-lote-vazio>{motivoSemNotas}</p>}

              <section className="space-y-2">
                <h4 className="font-semibold text-ink">Baixar</h4>
                <p className="text-ink-muted">Um zip com o PDF e o XML de cada nota e um resumo em planilha (resumo.csv).</p>
                <Button type="button" variant="secondary" onClick={baixar} loading={baixando} disabled={semNotas} title={semNotas ? motivoSemNotas : undefined} data-lote-baixar>
                  <Download className="w-4 h-4" /> Baixar zip
                </Button>
              </section>

              {podeEnviar && (
                <section className="space-y-3 border-t border-surface-border pt-4">
                  <h4 className="font-semibold text-ink">Enviar ao contador</h4>
                  {previa.contadores.length > 0 ? (
                    <fieldset className="space-y-1.5">
                      <legend className="text-ink-muted mb-1">Contadores com acesso</legend>
                      {previa.contadores.map((c) => (
                        <label key={c.email} className="flex items-center gap-2">
                          <input type="checkbox" checked={escolhidos.has(c.email)} data-lote-contador={c.email}
                            onChange={(e) => setEscolhidos((s) => { const n = new Set(s); if (e.target.checked) n.add(c.email); else n.delete(c.email); return n; })} />
                          <span>{c.nome} <span className="text-ink-muted">{c.email}</span></span>
                        </label>
                      ))}
                    </fieldset>
                  ) : (
                    <p className="text-ink-muted" data-lote-sem-contador>
                      Nenhum contador com acesso.{" "}
                      {podeVer("configuracoes", "gerenciar") ? <Link href="/configuracoes/contador" className="text-primary-600 hover:underline">Convidar o contador</Link> : "Digite o e-mail abaixo."}
                    </p>
                  )}
                  <label className="block space-y-1">
                    <span className="text-ink-muted">Outros e-mails</span>
                    <input value={outros} onChange={(e) => setOutros(e.target.value)} placeholder="email@exemplo.com" inputMode="email"
                      className="w-full bg-white border border-surface-campo rounded-lg px-3 py-2 text-sm" data-lote-outros />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-ink-muted">Observação (opcional)</span>
                    <textarea value={mensagem} onChange={(e) => setMensagem(e.target.value)} rows={2} maxLength={1000}
                      className="w-full bg-white border border-surface-campo rounded-lg px-3 py-2 text-sm" data-lote-mensagem />
                  </label>
                  {erroEnvio && <p role="alert" className="text-atrasado" data-lote-erro>{erroEnvio}</p>}
                  {enviado && <p className="flex items-start gap-1.5 text-ok-texto" data-lote-enviado><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />{enviado}</p>}
                  <Button type="button" variant="primary" onClick={enviar} loading={enviando} disabled={semNotas} title={semNotas ? motivoSemNotas : undefined} data-lote-enviar>
                    <Send className="w-4 h-4" /> Enviar com o zip anexo
                  </Button>
                  {previa.ultimoEnvio && (
                    <p className="text-xs text-ink-muted" data-lote-ultimo>Último envio deste período: {formatarDataHora(previa.ultimoEnvio.em)}, para {previa.ultimoEnvio.para}</p>
                  )}
                </section>
              )}
            </div>
          )}
      </Modal>
    </>
  );
}
