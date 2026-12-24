"use client";

import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Copy, Download, ExternalLink, FileText, Mail, MessageCircle, Send, ShieldAlert, ShieldX, Undo2 } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import type { CanalEnvio } from "@/lib/pmoc-avisos";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { tituloCompetencia } from "@/lib/pmoc-relatorio-mensal";
import { URL_MESA_RT, type DevolucaoDoMes } from "@/lib/pmoc-mesa-rt";
import { listaDeMudancas, type AlteracaoDoMes } from "@/lib/pmoc-aprovacao-conteudo";
import { cn } from "@/lib/utils";

export interface DestinoEnvio { contato: string | null; whatsapp: string | null; email: string | null }
interface RespostaEnvio { erro?: string; publicUrl?: string; whatsappUrl?: string; mailtoUrl?: string; emailEnviado?: boolean; erroEmail?: string | null; para?: string | null }

/**
 * "Enviar ao cliente": o link público do documento por WhatsApp (wa.me), por e-mail ou copiado.
 * `bloqueio` é o motivo de não poder enviar agora (plano em rascunho ou inativo). Cada envio fica no
 * histórico do plano; `aoEnviar` avisa a tela para reler o histórico. Enviar pede "PMOC › Editar"; quem só visualiza
 * recebe `soVer`: o mesmo diálogo com ver e baixar o documento e o relatório do mês, sem os canais de envio.
 */
export function PmocEnviar({ pmocId, bloqueio, destino, aoEnviar, encerradaEm, oculto, abrirAoMontar, onFechar, meses = [], soVer }: {
  pmocId: string; bloqueio: string | null; destino?: DestinoEnvio; aoEnviar?: () => void;
  /** PMOC B-1: o plano expirou nesta data: envia, mas com o aviso "Vigência encerrada" bem à vista */
  encerradaEm?: string | null;
  /** Aberto de fora (o menu "Mais" do cabeçalho): sem o botão, abre ao montar e avisa ao fechar */
  oculto?: boolean; abrirAoMontar?: boolean; onFechar?: () => void;
  /** PMOC C4: os meses com relatório ("AAAA-MM", do mais novo ao mais antigo); vazio = só o documento */
  meses?: string[];
  /** Sem "PMOC › Editar": só ver e baixar */
  soVer?: boolean;
}) {
  /** "" = o documento do plano; "AAAA-MM" = o relatório daquele mês */
  const [oQue, setOQue] = useState("");
  const verPdf = oQue ? `/api/pmocs/${pmocId}/relatorio-mensal?mes=${oQue}&inline=1` : `/api/pmocs/${pmocId}/documento?inline=1`;
  const baixarPdf = oQue ? `/api/pmocs/${pmocId}/relatorio-mensal?mes=${oQue}` : `/api/pmocs/${pmocId}/documento`;
  const [aberto, setAbertoBruto] = useState(!!abrirAoMontar);
  const setAberto = (v: boolean) => { setAbertoBruto(v); if (!v) onFechar?.(); };
  const [enviando, setEnviando] = useState<CanalEnvio | null>(null);
  const [erro, setErro] = useState("");

  async function pedir(canal: CanalEnvio): Promise<RespostaEnvio | null> {
    setErro(""); setEnviando(canal);
    try {
      const res = await fetch(`/api/pmocs/${pmocId}/enviar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(oQue ? { canal, mes: oQue } : { canal }) });
      const d: RespostaEnvio = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível enviar. Tente de novo."); return null; }
      aoEnviar?.();
      return d;
    } catch { setErro("Sem conexão. Tente de novo."); return null; } finally { setEnviando(null); }
  }

  async function whatsapp() {
    const aba = abaPendente(); // abre já no clique: depois de esperar o servidor, o navegador bloquearia
    const d = await pedir("WHATSAPP");
    if (!d?.whatsappUrl) { aba.fechar(); return; }
    aba.ir(d.whatsappUrl);
    toast(d.para ? `Conversa aberta com ${d.para}.` : "WhatsApp aberto: escolha o contato do cliente.", d.para ? "sucesso" : "info");
    setAberto(false);
  }
  async function email() {
    const d = await pedir("EMAIL");
    if (!d) return;
    if (d.emailEnviado) { toast(`E-mail enviado para ${d.para}.`); setAberto(false); return; }
    if (d.erroEmail) { setErro(d.erroEmail); return; }
    if (d.mailtoUrl) window.location.href = d.mailtoUrl;
    toast("E-mail da empresa não configurado: o programa de e-mail foi aberto com a mensagem.", "info");
    setAberto(false);
  }
  async function link() {
    const d = await pedir("LINK");
    if (!d?.publicUrl) return;
    try { await navigator.clipboard.writeText(d.publicUrl); toast("Link copiado."); setAberto(false); }
    catch { setErro(`Copie o link: ${d.publicUrl}`); }
  }

  const rotuloOQue = soVer ? "Documento" : "O que enviar";
  const escolha = meses.length > 0 && (
    <FormField label={rotuloOQue} name="oQue" hint={oQue ? "As manutenções do mês, as ocorrências e as pendências, gerado na hora." : undefined}>
      <Select aria-label={rotuloOQue} value={oQue} onChange={(e) => setOQue(e.target.value)} data-o-que-enviar>
        <option value="">Documento do plano</option>
        {meses.map((m) => <option key={m} value={m}>Relatório de {tituloCompetencia(m)}</option>)}
      </Select>
    </FormField>
  );

  if (soVer) {
    const classe = "inline-flex items-center justify-center gap-2 text-sm border border-surface-border rounded-lg px-4 py-2.5 bg-white text-ink hover:bg-surface-alt font-medium";
    return (
      <>
        <button type="button" onClick={() => setAberto(true)} data-ver-documentos data-acao-principal="ver"
          className="inline-flex items-center gap-1.5 text-sm rounded-lg px-3 py-2 bg-primary-500 hover:bg-primary-600 text-white font-semibold">
          <FileText className="w-4 h-4" aria-hidden /> Ver documento
        </button>
        <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Documento do plano">
          <div className="space-y-4" data-modal-ver>
            {escolha}
            {/* D-28: o responsável técnico aprova o mês com "Visualizar" */}
            {oQue && <AprovacaoDoMes pmocId={pmocId} mes={oQue} aoMudar={aoEnviar} />}
            <div className="grid gap-2">
              <a href={verPdf} target="_blank" rel="noopener noreferrer" data-ver-pdf className={classe}><ExternalLink className="w-4 h-4" aria-hidden /> Ver PDF</a>
              <a href={baixarPdf} data-baixar-pdf className={classe}><Download className="w-4 h-4" aria-hidden /> Baixar PDF</a>
            </div>
            <div className="flex justify-end pt-2 border-t border-surface-border">
              <Button type="button" variant="secondary" onClick={() => setAberto(false)}>Fechar</Button>
            </div>
          </div>
        </Modal>
      </>
    );
  }

  return (
    <>
      {!oculto && (
        <button type="button" onClick={() => { setErro(""); setAberto(true); }} data-enviar-cliente
          className="inline-flex items-center gap-1.5 text-sm rounded-lg px-3 py-2 bg-primary-500 hover:bg-primary-600 text-white font-semibold">
          <Send className="w-4 h-4" /> Enviar ao cliente
        </button>
      )}
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Enviar ao cliente">
        <div className="space-y-4" data-modal-enviar>
          {bloqueio ? <p className="text-sm text-ink" data-envio-bloqueado>{bloqueio}</p> : (
            <>
              {encerradaEm && (
                <p role="alert" data-vigencia-encerrada className="flex items-start gap-2 text-sm font-semibold rounded-lg px-3 py-2.5 border text-atrasado-texto bg-atrasado-claro border-atrasado/30">
                  <ShieldX className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                  <span>Vigência encerrada em {encerradaEm}. O cliente recebe o documento de um plano que já não está em vigor, e a mensagem diz isso.</span>
                </p>
              )}
              {escolha}
              {oQue && <AprovacaoDoMes pmocId={pmocId} mes={oQue} aoMudar={aoEnviar} />}
              <p className="text-sm text-ink-muted">
                O cliente recebe um link para abrir {oQue ? "o relatório" : "o documento"} em PDF. Cada envio fica no histórico do plano.{" "}
                <a href={verPdf} target="_blank" rel="noopener noreferrer" data-ver-pdf className="inline-flex items-center gap-1 text-primary-600 hover:underline font-medium">
                  Ver o PDF <ExternalLink className="w-3.5 h-3.5" aria-hidden />
                </a>
              </p>
              {destino && (
                <dl className="text-sm grid grid-cols-[auto_1fr] gap-x-3 gap-y-1" data-destino-envio>
                  <dt className="text-ink-muted">WhatsApp</dt>
                  <dd className="text-ink break-words">{destino.whatsapp ? [destino.whatsapp, destino.contato].filter(Boolean).join(" · ") : "Sem número no cadastro: o contato é escolhido na conversa."}</dd>
                  <dt className="text-ink-muted">E-mail</dt>
                  <dd className="text-ink break-words">{destino.email ?? "Sem e-mail no cadastro do cliente."}</dd>
                </dl>
              )}
              <div className="grid gap-2">
                <Button type="button" variant="secondary" loading={enviando === "WHATSAPP"} disabled={!!enviando} onClick={whatsapp} data-canal="WHATSAPP"><MessageCircle className="w-4 h-4" /> Enviar por WhatsApp</Button>
                <Button type="button" variant="secondary" loading={enviando === "EMAIL"} disabled={!!enviando} onClick={email} data-canal="EMAIL"><Mail className="w-4 h-4" /> Enviar por e-mail</Button>
                <Button type="button" variant="secondary" loading={enviando === "LINK"} disabled={!!enviando} onClick={link} data-canal="LINK"><Copy className="w-4 h-4" /> Copiar link</Button>
              </div>
            </>
          )}
          {erro && <p role="alert" className="text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2 break-words" data-erro-envio>{erro}</p>}
          <div className="flex justify-end pt-2 border-t border-surface-border">
            <Button type="button" variant="secondary" onClick={() => setAberto(false)}>Fechar</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

interface EstadoAprovacao { souRt: boolean; /** Houve troca de RT: só os meses de quem pede */ meus?: string[]; aprovaveis: string[]; aprovacoes: { mes: string; texto: string; alterado?: AlteracaoDoMes | null }[]; devolucoes?: ({ mes: string } & DevolucaoDoMes)[] }

const meu = (e: EstadoAprovacao, mes: string) => e.souRt && (!e.meus || e.meus.includes(mes));

/** As aprovações do plano, com o que mudou em cada mês, e o aprovar ou desfazer do RT */
function useAprovacoes(pmocId: string, aoMudar?: () => void) {
  const [estado, setEstado] = useState<EstadoAprovacao | null>(null);
  const [salvando, setSalvando] = useState("");
  const [erro, setErro] = useState("");
  const carregar = useCallback(async () => {
    const r = await fetch(`/api/pmocs/${pmocId}/aprovacao`, { cache: "no-store" }).catch(() => null);
    const d = r?.ok ? await r.json().catch(() => null) : null;
    setEstado(d && Array.isArray(d.aprovacoes) && Array.isArray(d.aprovaveis) ? d : null);
  }, [pmocId]);
  useEffect(() => { void carregar(); }, [carregar]);

  async function mudar(metodo: "POST" | "DELETE", mes: string) {
    setErro(""); setSalvando(`${metodo} ${mes}`);
    try {
      const r = await fetch(`/api/pmocs/${pmocId}/aprovacao`, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mes }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar a aprovação. Tente de novo."); return; }
      toast(metodo === "POST" ? `Registro de ${tituloCompetencia(mes)} aprovado.` : `Aprovação de ${tituloCompetencia(mes)} desfeita.`);
      await carregar();
      aoMudar?.();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(""); }
  }
  return { estado, salvando, erro, mudar };
}

function OQueMudou({ alterado, limite }: { alterado: AlteracaoDoMes; limite: number }) {
  return (
    <ul className="text-sm text-ink list-disc pl-5 space-y-0.5 break-words" data-o-que-mudou>
      {listaDeMudancas(alterado.mudancas, limite).map((m) => <li key={m}>{m}</li>)}
    </ul>
  );
}

/**
 * D-29: no topo do plano, os meses que mudaram depois da aprovação do RT, com o que mudou. O RT aprova de novo em um
 * clique; os outros só veem o aviso.
 */
export function MesesAlterados({ pmocId, aoMudar }: { pmocId: string; aoMudar?: () => void }) {
  const { estado, salvando, erro, mudar } = useAprovacoes(pmocId, aoMudar);
  const alterados = estado?.aprovacoes.filter((a) => a.alterado) ?? [];
  const devolvidos = estado?.devolucoes?.filter((d) => d.devolvido) ?? [];
  if (!estado || !(alterados.length || devolvidos.length)) return null;
  return (
    <div className="bg-atencao-claro border border-atencao/20 rounded-xl divide-y divide-atencao/20" data-meses-alterados={alterados.length} role="status">
      {devolvidos.map((d) => (
        <div key={`d-${d.mes}`} className="px-4 py-3 flex flex-col sm:flex-row sm:items-start gap-3" data-mes-devolvido={d.mes}>
          <div className="flex-1 min-w-0 space-y-1 text-sm">
            <p className="font-semibold text-atencao-texto flex items-start gap-1.5"><Undo2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> <span>{tituloCompetencia(d.mes)}: devolvido pelo RT</span></p>
            <p className="text-ink whitespace-pre-line break-words">{d.motivo.texto}</p>
          </div>
          <a href={`${URL_MESA_RT}?mes=${d.mes}&situacao=DEVOLVIDO`} className="shrink-0 text-sm font-medium text-primary-600 hover:underline min-h-10 inline-flex items-center">Abrir nas aprovações</a>
        </div>
      ))}
      {alterados.map((a) => (
        <div key={a.mes} className="px-4 py-3 flex flex-col sm:flex-row sm:items-start gap-3" data-mes-alterado={a.mes}>
          <div className="flex-1 min-w-0 space-y-1">
            <p className="text-sm font-semibold text-atencao-texto flex items-start gap-1.5"><ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> <span>{tituloCompetencia(a.mes)}: {a.alterado!.titulo.replace(/^A/, "a")}</span></p>
            <OQueMudou alterado={a.alterado!} limite={5} />
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a href={`/api/pmocs/${pmocId}/relatorio-mensal?mes=${a.mes}&inline=1`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline min-h-10">Ver o PDF <ExternalLink className="w-3.5 h-3.5" aria-hidden /></a>
            {meu(estado, a.mes) && <Button type="button" variant="secondary" loading={salvando === `POST ${a.mes}`} disabled={!!salvando} onClick={() => void mudar("POST", a.mes)} data-aprovar-de-novo={a.mes}>Aprovar de novo</Button>}
          </div>
        </div>
      ))}
      {erro && <p role="alert" className="text-sm text-atrasado-texto px-4 py-2" data-erro-aprovacao>{erro}</p>}
    </div>
  );
}

/**
 * D-28: a aprovação do registro do mês pelo RT, no sistema (opcional). Só o usuário ligado ao técnico que é o RT do
 * plano aprova ou desfaz, e só o mês já encerrado. O PDF do mês passa a dizer quem aprovou e quando.
 */
export function AprovacaoDoMes({ pmocId, mes, aoMudar }: { pmocId: string; mes: string; aoMudar?: () => void }) {
  const { estado, salvando, erro, mudar } = useAprovacoes(pmocId, aoMudar);
  if (!estado) return null;
  const aprovacao = estado.aprovacoes.find((a) => a.mes === mes);
  const alterado = aprovacao?.alterado ?? null;
  const aprovavel = estado.aprovaveis.includes(mes);
  return (
    <div className={cn("rounded-lg border px-3 py-2.5 space-y-2", alterado ? "border-atencao/30 bg-atencao-claro" : "border-surface-border")} data-aprovacao-mes={mes}>
      <p className="text-sm font-semibold text-ink inline-flex items-center gap-1.5">
        Aprovação do RT
        <Dica texto="Opcional. O responsável técnico do plano aprova o registro do mês com o próprio usuário; o PDF mostra o nome, o registro e a data. As linhas de assinatura continuam no PDF." />
      </p>
      {alterado && (
        <div className="space-y-1" data-alterado-depois>
          <p className="text-sm font-semibold text-atencao-texto flex items-start gap-1.5"><ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> <span>{alterado.titulo}</span></p>
          <OQueMudou alterado={alterado} limite={5} />
        </div>
      )}
      {aprovacao ? (
        <p className={cn("text-sm inline-flex items-start gap-1.5", alterado ? "text-ink-muted" : "text-ok-texto")} data-aprovacao-texto><BadgeCheck className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {aprovacao.texto}</p>
      ) : (
        <p className="text-sm text-ink-muted" data-sem-aprovacao>
          {!meu(estado, mes) ? "Sem aprovação do RT no sistema." : aprovavel ? "Mês ainda não aprovado." : "O mês ainda não terminou."}
        </p>
      )}
      {meu(estado, mes) && (aprovacao || aprovavel) && (
        <div className="flex flex-wrap gap-2">
          {(!aprovacao || alterado) && (
            <Button type="button" variant="secondary" loading={salvando === `POST ${mes}`} disabled={!!salvando} onClick={() => void mudar("POST", mes)}
              data-aprovar-mes={mes}>{alterado ? "Aprovar de novo" : "Aprovar o mês"}</Button>
          )}
          {aprovacao && (
            <Button type="button" variant="secondary" loading={salvando === `DELETE ${mes}`} disabled={!!salvando} onClick={() => void mudar("DELETE", mes)}
              data-desfazer-aprovacao={mes}>Desfazer aprovação</Button>
          )}
        </div>
      )}
      {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-aprovacao>{erro}</p>}
    </div>
  );
}
