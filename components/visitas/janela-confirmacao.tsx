"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CheckCircle2, Mail, MessageCircle, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";
import { useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { DiasDePreferencia } from "@/components/orcamento/dias-de-preferencia";
import { SeloConfirmacao } from "@/components/visitas/selo-confirmacao";
import { SEM_DIAS, type DiasDoCliente } from "@/lib/orcamentos/dias-do-cliente";
import { formatarInstante } from "@/lib/utils";
import { textoDosIndicados, type CanalConfirmacao, type ConfirmacaoNaTela, type RespostaVisita } from "@/lib/visitas/confirmacao";
import type { LinhaAtividade } from "@/lib/atividades/lista";
import type { PreviaDoPedido, ResultadoPedido } from "@/lib/visitas/confirmacao-server";

const SEM_CONEXAO = "Sem conexão. Tente de novo.";
const DICA_ENVIO = "O cliente recebe um link, confirma ou pede outro dia. No WhatsApp, a mensagem abre pronta e o envio é feito por lá. O pedido e a resposta ficam no Histórico da OS.";
const hora = (iso: string) => formatarInstante(iso, "dd/MM 'às' HH:mm");

/** O que já houve com o pedido desta visita, em uma linha */
function textoDoPedido(c: ConfirmacaoNaTela): string | null {
  if (c.respondidaEm) return `${c.origem === "TELEFONE" ? "Registrada por telefone" : "Respondida pelo link"} em ${hora(c.respondidaEm)}`;
  if (c.enviadaEm) return `${c.canal === "WHATSAPP" ? "WhatsApp" : "E-mail"} em ${hora(c.enviadaEm)}`;
  return null;
}

/**
 * A janela "Confirmação da visita", aberta pela lista de Atividades. Uma visita: pedir por e-mail ou WhatsApp, registrar a
 * resposta dada por telefone e, se o cliente pediu outro dia, remarcar. Várias: para quem vai cada pedido e um envio só; a
 * visita que já tem pedido fica de fora. Nada sai sem o toque no botão.
 */
export function JanelaConfirmacao({ linhas: recebidas, onFechar, onRemarcar }: { linhas: LinhaAtividade[]; onFechar: () => void; onRemarcar: (l: LinhaAtividade) => void }) {
  const router = useRouter();
  const { limpar } = useSelecaoLinhas();
  // As linhas de quando a janela abriu: a lista se relê por trás, e a visita pode sair do filtro
  const [linhas] = useState(recebidas);
  const [previa, setPrevia] = useState<PreviaDoPedido[] | null>(null);
  const [resultado, setResultado] = useState<Record<string, ResultadoPedido>>({});
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");
  const [mudou, setMudou] = useState(false);
  const uma = linhas.length === 1 ? linhas[0] : null;

  useEffect(() => {
    let vivo = true;
    fetch(`/api/atividades/confirmacao?ids=${recebidas.map((l) => l.id).join(",")}`)
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!vivo) return; if (r.ok) setPrevia(j.itens ?? []); else setErro(j.erro ?? "Não foi possível abrir a confirmação. Tente de novo."); })
      .catch(() => { if (vivo) setErro(SEM_CONEXAO); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function fechar(veio = mudou) {
    if (ocupado) return;
    if (veio) { limpar(); router.refresh(); }
    onFechar();
  }

  async function pedir(ids: string[], canal: CanalConfirmacao, deNovo = false) {
    if (ocupado || !ids.length) return;
    // A aba abre no toque (depois da resposta o navegador a bloquearia)
    const aba = canal === "WHATSAPP" ? abaPendente() : null;
    setOcupado(`${canal}:${ids.length === 1 ? ids[0] : ""}`); setErro("");
    try {
      const r = await fetch("/api/atividades/confirmacao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, canal, ...(deNovo && { deNovo }) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { aba?.fechar(); setErro(j.erro ?? "Não foi possível enviar. Tente de novo."); return; }
      const itens = (j.itens ?? []) as ResultadoPedido[];
      setResultado((antes) => ({ ...antes, ...Object.fromEntries(itens.map((i) => [i.id, i])) }));
      const feitos = itens.filter((i) => i.ok);
      if (feitos.length || itens.some((i) => !i.ok && i.jaPedida)) setMudou(true);
      const primeiro = itens[0];
      if (aba) { if (primeiro?.ok && primeiro.whatsappUrl) aba.ir(primeiro.whatsappUrl); else aba.fechar(); }
      if (uma && primeiro && !primeiro.ok) setErro(primeiro.motivo);
      if (feitos.length) toast(canal === "WHATSAPP" ? "Mensagem aberta no WhatsApp." : feitos.length === 1 ? "Pedido enviado." : `${feitos.length} pedidos enviados.`);
      if (uma && primeiro?.ok) { limpar(); router.refresh(); onFechar(); }
    } catch {
      aba?.fechar(); setErro(SEM_CONEXAO);
    } finally {
      setOcupado("");
    }
  }

  const alerta = erro && <p className="rounded-lg bg-atrasado-claro text-atrasado-texto px-3 py-2" role="alert" data-erro-confirmacao>{erro}</p>;
  if (uma) return (
    <Modal aberto onFechar={() => fechar()} titulo="Confirmação da visita" tamanho="sm">
      <UmaVisita l={uma} p={previa?.[0] ?? null} ocupado={ocupado} setOcupado={setOcupado} pedir={(canal, deNovo) => pedir([uma.id], canal, deNovo)} aviso={alerta}
        setErro={setErro} onSalva={() => { limpar(); router.refresh(); onFechar(); }} onRemarcar={() => onRemarcar(uma)} onFechar={() => fechar()} />
    </Modal>
  );

  const aEnviar = (previa ?? []).filter((p) => p.situacao === "A_PEDIR" && p.email && !resultado[p.id]?.ok).map((p) => p.id);
  const foraDoPedido = linhas.length - (previa?.length ?? linhas.length);
  return (
    <Modal aberto onFechar={() => fechar()} titulo={`Pedir confirmação de ${linhas.length} visitas`} tamanho="md">
      <div className="space-y-3 text-sm" data-janela-confirmacao="varias">
        <p className="inline-flex items-center gap-1 text-xs text-ink-muted">A visita que já tem pedido ou resposta fica de fora. <Dica texto={DICA_ENVIO} rotulo="Pedir confirmação" /></p>
        {!previa && !erro && <p className="py-6 text-center text-ink-muted" role="status">Carregando…</p>}
        {previa && (
          <ul className="max-h-[50vh] overflow-y-auto divide-y divide-surface-border rounded-lg border border-surface-border">
            {previa.map((p) => {
              const r = resultado[p.id];
              const livre = p.situacao === "A_PEDIR" && !r?.ok;
              return (
                <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2" data-visita-a-pedir={p.id}>
                  <span className="min-w-0 text-xs text-ink-muted">
                    <span className="block text-sm font-medium text-ink break-words">{p.cliente}</span>
                    <span className="block first-letter:uppercase">{p.rotulo} · {p.quando}</span>
                    {r?.ok ? <span className="inline-flex items-center gap-1 text-ok-texto" data-pedido-enviado><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> {r.whatsappUrl ? "Mensagem aberta no WhatsApp" : `Enviado para ${r.para}`}</span>
                      : r ? <span className="text-atrasado-texto" data-pedido-recusado>{r.motivo}</span>
                      : !livre ? (p.situacao ? <SeloConfirmacao c={{ situacao: p.situacao }} /> : "Já iniciada, cancelada ou de dia passado")
                      : p.email ? <span className="break-all">{p.email}</span> : <span className="text-atencao-texto" data-sem-email>{p.semEmail}</span>}
                  </span>
                  {livre && p.temWhatsapp && (
                    <Button size="sm" variant="outline" className="shrink-0 max-lg:min-h-11" onClick={() => pedir([p.id], "WHATSAPP")} disabled={!!ocupado} loading={ocupado === `WHATSAPP:${p.id}`} data-pedir-whatsapp={p.id}>
                      <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {previa && foraDoPedido > 0 && <p className="text-xs text-ink-muted">{foraDoPedido === 1 ? "1 visita não foi encontrada." : `${foraDoPedido} visitas não foram encontradas.`} Atualize a página.</p>}
        {alerta}
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={() => fechar()} disabled={!!ocupado}>Fechar</Button>
          {aEnviar.length > 0 && (
            <Button size="sm" onClick={() => pedir(aEnviar, "EMAIL")} disabled={!!ocupado} loading={ocupado.startsWith("EMAIL")} data-enviar-pedidos>
              <Mail className="h-4 w-4" aria-hidden /> Enviar {aEnviar.length} por e-mail
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function UmaVisita({ l, p, ocupado, setOcupado, pedir, aviso, setErro, onSalva, onRemarcar, onFechar }: {
  l: LinhaAtividade; p: PreviaDoPedido | null; ocupado: string; setOcupado: (o: string) => void; pedir: (canal: CanalConfirmacao, deNovo: boolean) => void;
  aviso: React.ReactNode; setErro: (e: string) => void; onSalva: () => void; onRemarcar: () => void; onFechar: () => void;
}) {
  const c = l.confirmacao ?? null;
  const respondida = c?.situacao === "CONFIRMADA" || c?.situacao === "OUTRO_DIA";
  const [registrando, setRegistrando] = useState(false);
  const [resposta, setResposta] = useState<RespostaVisita | null>(null);
  const [dias, setDias] = useState<DiasDoCliente>(SEM_DIAS);
  const deNovo = c?.situacao === "ENVIADO";
  const indicados = textoDosIndicados(c);

  async function salvar() {
    if (!resposta || ocupado) return;
    setOcupado("SALVAR"); setErro("");
    try {
      const r = await fetch("/api/atividades/confirmacao/resposta", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ atividadeId: l.id, resposta, vista: c?.respondidaEm ?? null, ...(resposta === "OUTRO_DIA" && dias) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      toast("Resposta registrada.");
      onSalva();
    } catch { setErro(SEM_CONEXAO); } finally { setOcupado(""); }
  }

  const opcao = (r: RespostaVisita, rotulo: string) => (
    <button type="button" onClick={() => setResposta(r)} aria-pressed={resposta === r} disabled={!!ocupado} data-resposta-telefone={r}
      className={`min-h-11 flex-1 rounded-lg border px-3 text-sm transition-colors ${resposta === r ? "border-acento bg-acento-claro font-semibold text-acento" : "border-surface-border text-ink hover:border-acento"}`}>{rotulo}</button>
  );

  return (
    <div className="space-y-3 text-sm" data-janela-confirmacao="uma">
      <div>
        <p className="font-semibold text-ink break-words">{l.cliente}</p>
        <p className="text-xs text-ink-muted">{l.identificador}{p?.quando ? ` · ${p.quando}` : ""}</p>
        {l.localizacao && <p className="text-xs text-ink-muted break-words">{l.localizacao}</p>}
      </div>
      {c && (
        <div className="rounded-lg border border-surface-border bg-surface-page px-3 py-2 text-xs text-ink-muted" data-situacao-do-pedido={c.situacao}>
          <SeloConfirmacao c={c} />
          {textoDoPedido(c) && <p className="mt-1">{textoDoPedido(c)}</p>}
          {!c.respondidaEm && c.enviadaPara && <p className="break-words">Para {c.enviadaPara}</p>}
          {indicados && <p className="mt-1 text-ink">Dias indicados: <strong className="font-semibold">{indicados}</strong></p>}
        </div>
      )}

      {registrando ? (
        <div className="space-y-3" data-registrar-resposta>
          <p className="font-semibold text-ink">Resposta por telefone</p>
          <div className="flex gap-2" role="group" aria-label="Resposta do cliente">{opcao("CONFIRMADA", "Confirmou")}{opcao("OUTRO_DIA", "Pediu outro dia")}</div>
          {resposta === "OUTRO_DIA" && <DiasDePreferencia valor={dias} onChange={setDias} desligado={!!ocupado} daEquipe />}
          {aviso}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => { setRegistrando(false); setErro(""); }} disabled={!!ocupado}>Voltar</Button>
            <Button size="sm" onClick={salvar} loading={ocupado === "SALVAR"} disabled={!resposta || !!ocupado} data-salvar-resposta>Salvar</Button>
          </div>
        </div>
      ) : (
        <>
          {!respondida && (
            <div className="space-y-2">
              <p className="inline-flex items-center gap-1 text-xs font-semibold text-ink">{deNovo ? "Enviar de novo" : "Pedir confirmação"} <Dica texto={DICA_ENVIO} rotulo="Pedir confirmação" /></p>
              {!p ? !aviso && <p className="text-ink-muted" role="status">Carregando…</p> : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Button size="sm" variant={deNovo ? "outline" : "primary"} className="min-h-11" onClick={() => pedir("EMAIL", deNovo)} disabled={!!ocupado || !p.email} loading={ocupado.startsWith("EMAIL")} data-pedir-email>
                      <Mail className="h-4 w-4" aria-hidden /> E-mail
                    </Button>
                    <Button size="sm" variant="outline" className="min-h-11" onClick={() => pedir("WHATSAPP", deNovo)} disabled={!!ocupado || !p.temWhatsapp} loading={ocupado.startsWith("WHATSAPP")} data-pedir-whatsapp={l.id}>
                      <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp
                    </Button>
                  </div>
                  <p className={`text-xs break-words ${p.email ? "text-ink-muted" : "text-atencao-texto"}`} data-destinatario>{p.email ? `E-mail para ${p.email}` : p.semEmail}</p>
                  {!p.temWhatsapp && <p className="text-xs text-atencao-texto" data-sem-celular>Cliente sem celular para o WhatsApp.</p>}
                </>
              )}
            </div>
          )}
          {aviso}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface-linha pt-3">
            <button type="button" onClick={() => { setRegistrando(true); setErro(""); setResposta(null); }} className="inline-flex max-lg:min-h-11 items-center gap-1.5 text-sm font-medium text-acento hover:underline" data-abrir-resposta-telefone>
              <Phone className="h-4 w-4" aria-hidden /> {respondida ? "Corrigir resposta" : "Registrar resposta por telefone"}
            </button>
            {c?.situacao === "OUTRO_DIA"
              ? <Button size="sm" onClick={onRemarcar} data-remarcar-indicado><CalendarClock className="h-4 w-4" aria-hidden /> Remarcar</Button>
              : <Button size="sm" variant="outline" onClick={onFechar} disabled={!!ocupado}>Fechar</Button>}
          </div>
        </>
      )}
    </div>
  );
}
