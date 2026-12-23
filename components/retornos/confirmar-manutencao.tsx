"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, ClipboardList, FileText, Mail, MessageCircle } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { InputData } from "@/components/ui/input-data";
import { Textarea } from "@/components/ui/textarea";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { cn, formatarMoeda, whatsappLink } from "@/lib/utils";
import { dataBR, hojeISO } from "@/lib/pmoc";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { MSG_DATA_PASSADA, ROTULO_PENDENCIA_RETORNO, URL_RETORNOS_PREVISTOS, somarDias, textoPrazoRetorno, urlDaConfirmacao } from "@/lib/retornos/regras";
import type { RetornoAConfirmar } from "@/lib/retornos/pendencia-server";

type Canal = "whatsapp" | "email";
type Acao = null | "confirmou" | "adiar" | "desistiu";

const tomDoPrazo = (dias: number): TomStatus => (dias < 0 ? "atrasado" : dias <= 7 ? "atencao" : "acento");
const AVISAR_DE_NOVO = [{ v: 0, r: "Não" }, { v: 6, r: "Em 6 meses" }, { v: 12, r: "Em 12 meses" }] as const;

/**
 * RETORNO PROGRAMADO, PR 3 (rascunho aprovado, tela 2): a lista dos retornos a confirmar e o cartão do escolhido, com a
 * mensagem pronta (WhatsApp ou e-mail) e as ações: Cliente confirmou (abre a OS ou o orçamento já preenchido), Adiar
 * (nova data) e Cliente desistiu (motivo; encerra ou avisa de novo no próximo ciclo).
 */
export function ConfirmarManutencao({ retornos: iniciais, inicialId, podeOs, podeOrcamento, podeLista }: {
  retornos: RetornoAConfirmar[]; inicialId: string | null; podeOs: boolean; podeOrcamento: boolean;
  /** Retorno › visualizar: o atalho para a lista "Retornos previstos" (RP4) */
  podeLista: boolean;
}) {
  const router = useRouter();
  const [retornos, setRetornos] = useState(iniciais);
  const [selId, setSelId] = useState(iniciais.some((r) => r.id === inicialId) ? inicialId : iniciais[0]?.id ?? null);
  const sel = retornos.find((r) => r.id === selId) ?? null;
  const cartaoRef = useRef<HTMLDivElement>(null);
  const [acao, setAcao] = useState<Acao>(null);

  function escolher(id: string) {
    setSelId(id);
    // No celular o cartão fica embaixo da lista
    if (window.matchMedia("(max-width: 1023px)").matches) cartaoRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  /** Saiu da lista (adiado para depois do aviso, desistiu): vai para o próximo */
  function tirarDaLista(id: string) {
    const resto = retornos.filter((r) => r.id !== id);
    setRetornos(resto);
    setSelId(resto[0]?.id ?? null);
    router.refresh();
  }

  return (
    <div className="space-y-4" data-confirmar-manutencao>
      <PageHeader
        title={ROTULO_PENDENCIA_RETORNO}
        description="A próxima manutenção combinada com o cliente está chegando. Não é OS nem entra na agenda."
        backHref="/pendencias"
        actions={podeLista ? (
          <Link href={URL_RETORNOS_PREVISTOS} data-ver-retornos className="text-sm text-acento hover:underline whitespace-nowrap">Ver todos os retornos</Link>
        ) : undefined}
      />
      {!retornos.length ? (
        <div className="bg-white rounded-card border border-surface-border p-8 text-center space-y-2" data-confirmar-vazio>
          <CalendarClock className="w-8 h-8 text-ink-muted mx-auto" aria-hidden />
          <p className="text-sm text-ink">Nenhuma manutenção para confirmar agora.</p>
          <Link href="/pendencias" className="text-sm text-acento hover:underline">Ver as pendências</Link>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] items-start">
          <ul className="bg-white rounded-card border border-surface-border divide-y divide-surface-border" aria-label="Retornos a confirmar">
            {retornos.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => escolher(r.id)} aria-current={r.id === selId ? "true" : undefined} data-retorno-item={r.id}
                  className={cn("w-full text-left px-4 py-3 transition-colors border-l-2",
                    r.id === selId ? "bg-acento-claro/40 border-acento" : "border-transparent hover:bg-surface-page")}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-ink truncate">{r.cliente.nome}</span>
                    <StatusPill tom={tomDoPrazo(r.dias)} tamanho="sm">{dataBR(r.dataPrevista)}</StatusPill>
                  </span>
                  <span className="block text-xs text-ink-muted mt-0.5 truncate">{[r.servico ?? "Manutenção", r.local?.nome].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            ))}
          </ul>
          <div ref={cartaoRef} className="scroll-mt-4">
            {sel && <CartaoRetorno key={sel.id} r={sel} onAcao={setAcao} />}
          </div>
        </div>
      )}
      {sel && acao === "confirmou" && <ModalConfirmou r={sel} podeOs={podeOs} podeOrcamento={podeOrcamento} onFechar={() => setAcao(null)} />}
      {sel && acao === "adiar" && (
        <ModalAdiar r={sel} onFechar={() => setAcao(null)} onAdiado={(data) => {
          setAcao(null);
          toast(`Retorno adiado para ${dataBR(data)}.`, "sucesso");
          tirarDaLista(sel.id);
        }} />
      )}
      {sel && acao === "desistiu" && (
        <ModalDesistiu r={sel} onFechar={() => setAcao(null)} onFeito={(novaData) => {
          setAcao(null);
          toast(novaData ? `Retorno encerrado. Novo aviso para ${dataBR(novaData)}.` : "Retorno encerrado.", "sucesso");
          tirarDaLista(sel.id);
        }} />
      )}
    </div>
  );
}

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2 py-1">
      <dt className="text-xs text-ink-muted pt-0.5">{rotulo}</dt>
      <dd className="text-sm text-ink break-words">{children}</dd>
    </div>
  );
}

function CartaoRetorno({ r, onAcao }: { r: RetornoAConfirmar; onAcao: (a: Acao) => void }) {
  const [canal, setCanal] = useState<Canal>(r.contato?.whatsapp || !r.contato?.email ? "whatsapp" : "email");
  const [mensagem, setMensagem] = useState(r.mensagem);
  const destino = canal === "whatsapp" ? r.contato?.whatsapp : r.contato?.email;
  const link = useMemo(() => {
    if (!destino) return null;
    if (canal === "whatsapp") return whatsappLink(destino, mensagem);
    const assunto = `${r.servico ?? "Manutenção"} programada`;
    return `mailto:${destino}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(mensagem)}`;
  }, [canal, destino, mensagem, r.servico]);
  const ultima = r.ultimaVisita;

  return (
    <section className="bg-white rounded-card border border-surface-border p-5 space-y-4" data-cartao-retorno={r.id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/clientes/${r.cliente.id}`} className="text-base font-semibold text-ink hover:underline break-words">{r.cliente.nome}</Link>
          {r.dataOriginal && <p className="text-xs text-ink-muted mt-0.5">Adiado. A primeira data era {dataBR(r.dataOriginal)}.</p>}
        </div>
        <StatusPill tom={tomDoPrazo(r.dias)} data-prazo-retorno={String(r.dias)}>
          Previsto {dataBR(r.dataPrevista)} · {textoPrazoRetorno(r.dias)}
        </StatusPill>
      </div>

      <dl>
        <Linha rotulo="Local">{r.local ? [r.local.nome, r.local.endereco].filter(Boolean).join(" · ") : "Sem local definido"}</Linha>
        <Linha rotulo="Equipamentos">{r.equipamentos.length ? r.equipamentos.join(", ") : "Nenhum escolhido"}</Linha>
        <Linha rotulo="Serviço">{r.servico ?? "Manutenção"}</Linha>
        <Linha rotulo="Última visita">
          {ultima ? (
            <>
              {ultima.data ? `${dataBR(ultima.data)} · ` : ""}
              <Link href={`/ordens/${ultima.osId}`} className="text-acento hover:underline">{rotuloDaOs(ultima.numero)}</Link>
              {ultima.valor != null ? ` · ${formatarMoeda(ultima.valor)}` : ""}
            </>
          ) : "Nenhuma OS concluída"}
        </Linha>
        {r.valorEstimado != null && (!ultima || ultima.valor !== r.valorEstimado) && <Linha rotulo="Valor estimado">{formatarMoeda(r.valorEstimado)}</Linha>}
        <Linha rotulo="Contato">
          {r.contato ? [r.contato.nome, r.contato.whatsapp ? `WhatsApp ${r.contato.whatsapp}` : null, r.contato.email].filter(Boolean).join(" · ") : "Sem contato cadastrado"}
        </Linha>
        {r.observacao && <Linha rotulo="Observação">{r.observacao}</Linha>}
      </dl>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-ink" id={`msg-${r.id}`}>Mensagem pronta</p>
          <div className="flex gap-1" role="radiogroup" aria-label="Canal da mensagem">
            {(["whatsapp", "email"] as const).map((c) => (
              <button key={c} type="button" role="radio" aria-checked={canal === c} onClick={() => setCanal(c)} data-canal-retorno={c}
                className={cn("inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border transition-colors",
                  canal === c ? "border-acento bg-acento-claro/50 text-ink font-medium" : "border-surface-border text-ink-muted hover:border-primary-200")}>
                {c === "whatsapp" ? <MessageCircle className="w-3.5 h-3.5" aria-hidden /> : <Mail className="w-3.5 h-3.5" aria-hidden />}
                {c === "whatsapp" ? "WhatsApp" : "E-mail"}
              </button>
            ))}
          </div>
        </div>
        <Textarea value={mensagem} onChange={(e) => setMensagem(e.target.value)} rows={4} aria-labelledby={`msg-${r.id}`} data-mensagem-retorno />
        {!destino && <p className="text-xs text-ink-muted">{canal === "whatsapp" ? "O contato não tem WhatsApp cadastrado." : "O contato não tem e-mail cadastrado."}</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => onAcao("confirmou")} data-acao-retorno="confirmou">Cliente confirmou</Button>
        <Button type="button" variant="secondary" onClick={() => onAcao("adiar")} data-acao-retorno="adiar">Adiar</Button>
        <Button type="button" variant="secondary" onClick={() => onAcao("desistiu")} data-acao-retorno="desistiu">Cliente desistiu</Button>
        {link ? (
          <a href={link} target="_blank" rel="noopener noreferrer" data-acao-retorno="enviar"
            className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border px-3 py-2 text-sm font-medium text-ink hover:bg-surface-page">
            {canal === "whatsapp" ? <MessageCircle className="w-4 h-4" aria-hidden /> : <Mail className="w-4 h-4" aria-hidden />}
            Enviar mensagem
          </a>
        ) : (
          <Button type="button" variant="outline" disabled data-acao-retorno="enviar">Enviar mensagem</Button>
        )}
      </div>
      <p className="text-xs text-ink-muted">Confirmou: abre a nova OS ou o orçamento já preenchido para conferir e salvar.</p>
    </section>
  );
}

function ModalConfirmou({ r, podeOs, podeOrcamento, onFechar }: { r: RetornoAConfirmar; podeOs: boolean; podeOrcamento: boolean; onFechar: () => void }) {
  const router = useRouter();
  return (
    <Modal aberto onFechar={onFechar} titulo="Cliente confirmou" tamanho="sm" folha>
      <div className="space-y-3" data-modal-confirmou>
        <p className="text-sm text-ink-muted">
          Abre já preenchido com cliente, local, serviço e equipamentos. Ao salvar, o retorno fica como Confirmado.
        </p>
        {!podeOs && !podeOrcamento && <p className="text-sm text-atrasado">Sem permissão para criar OS nem orçamento.</p>}
        <div className="grid gap-2">
          {podeOs && (
            <Button type="button" onClick={() => router.push(urlDaConfirmacao("os", r.id))} data-confirmou-destino="os">
              <ClipboardList className="w-4 h-4" aria-hidden /> Abrir nova OS
            </Button>
          )}
          {podeOrcamento && (
            <Button type="button" variant="secondary" onClick={() => router.push(urlDaConfirmacao("orcamento", r.id))} data-confirmou-destino="orcamento">
              <FileText className="w-4 h-4" aria-hidden /> Fazer orçamento
            </Button>
          )}
        </div>
        <div className="flex justify-end"><Button type="button" variant="ghost" onClick={onFechar}>Voltar</Button></div>
      </div>
    </Modal>
  );
}

async function enviar(url: string, corpo: unknown): Promise<{ ok: true; dados: any } | { ok: false; erro: string }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, erro: d?.erro || (Object.values(d?.campos ?? {})[0] as string | undefined) || "Não foi possível salvar. Tente de novo." };
    return { ok: true, dados: d };
  } catch { return { ok: false, erro: "Sem conexão. Tente de novo." }; }
}

function ModalAdiar({ r, onFechar, onAdiado }: { r: RetornoAConfirmar; onFechar: () => void; onAdiado: (data: string) => void }) {
  const hoje = hojeISO();
  const [data, setData] = useState(somarDias(r.dataPrevista < hoje ? hoje : r.dataPrevista, 30));
  const [observacao, setObservacao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const passada = !!data && data < hoje;
  async function salvar() {
    setSalvando(true); setErro(null);
    const r2 = await enviar(`/api/retornos/${r.id}/adiar`, { dataPrevista: data, ...(observacao.trim() ? { observacao } : {}) });
    setSalvando(false);
    if (!r2.ok) { setErro(r2.erro); return; }
    onAdiado(data);
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Adiar a manutenção" tamanho="sm" folha>
      <div className="space-y-3" data-modal-adiar>
        <p className="text-sm text-ink-muted">Prevista para {dataBR(r.dataPrevista)}. Volta a Pendências perto da nova data.</p>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink">Nova data</span>
          <InputData value={data} onChange={setData} aria-label="Nova data" className="max-w-[12rem]" />
        </label>
        {passada && <p className="text-xs text-atrasado" role="alert">{MSG_DATA_PASSADA}</p>}
        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink">Observação (opcional)</span>
          <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={2} maxLength={500} />
        </label>
        {erro && <p className="text-sm text-atrasado" role="alert">{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar} disabled={salvando}>Voltar</Button>
          <Button type="button" onClick={salvar} loading={salvando} disabled={!data || passada} data-salvar-adiar>Adiar</Button>
        </div>
      </div>
    </Modal>
  );
}

function ModalDesistiu({ r, onFechar, onFeito }: { r: RetornoAConfirmar; onFechar: () => void; onFeito: (novaData: string | null) => void }) {
  const [motivo, setMotivo] = useState("");
  const [meses, setMeses] = useState<0 | 6 | 12>(0);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const curto = motivo.trim().length < 3;
  async function salvar() {
    setSalvando(true); setErro(null);
    const r2 = await enviar(`/api/retornos/${r.id}/desistir`, { motivo, avisarDeNovoEmMeses: meses });
    setSalvando(false);
    if (!r2.ok) { setErro(r2.erro); return; }
    onFeito(r2.dados?.novaData ?? null);
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Cliente desistiu" tamanho="sm" folha>
      <div className="space-y-3" data-modal-desistiu>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink">Motivo</span>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={300} placeholder="Ex.: trocou de empresa, vendeu o imóvel" data-motivo-desistiu />
        </label>
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-ink" id="rotulo-avisar-de-novo">Avisar de novo</p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby="rotulo-avisar-de-novo">
            {AVISAR_DE_NOVO.map((o) => (
              <button key={o.v} type="button" role="radio" aria-checked={meses === o.v} onClick={() => setMeses(o.v)} data-avisar-de-novo={o.v}
                className={cn("text-sm px-3 py-1.5 rounded-lg border transition-colors",
                  meses === o.v ? "border-acento bg-acento-claro/50 text-ink font-medium" : "border-surface-border text-ink-muted hover:border-primary-200")}>
                {o.r}
              </button>
            ))}
          </div>
          <p className="text-xs text-ink-muted">{meses ? "Encerra este e cria um retorno novo, com o mesmo local, serviço e equipamentos." : "Encerra o retorno."}</p>
        </div>
        {erro && <p className="text-sm text-atrasado" role="alert">{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar} disabled={salvando}>Voltar</Button>
          <Button type="button" variant="danger" onClick={salvar} loading={salvando} disabled={curto} data-salvar-desistiu>Encerrar</Button>
        </div>
      </div>
    </Modal>
  );
}
