"use client";

/**
 * Item 15 (A26 no app): a continuidade entre equipes na mesma OS, nas telas do app (sem sinal também: tudo vem do retrato
 * da atividade guardado no aparelho e vai pela fila).
 *  - BlocoAtendimentoAnterior: quem fez, quando e o recado (ou o resumo), curto; o toque abre o detalhe. "Falar com quem
 *    atendeu" abre a conversa da OS no Chat (a chave `os:<OS>` que o Chat já aceita).
 *  - SeloFeito: o equipamento que já conta em outra atividade da OS ("Feito em 05/12 por Equipe B"), em texto discreto.
 *  - RecusasDeVinculo: o vínculo que o servidor recusou (409, cada equipamento conta para uma atividade só), com
 *    "Atender de novo (refazer)" e "Deixar de fora".
 *  - CampoRecado: o "Recado para a próxima equipe" (opcional, até 1.000 letras, com Ditar).
 * Regras: lib/tecnico/continuidade.ts; servidor: lib/os/continuidade-server.ts (PR #455).
 */
import { useEffect, useRef, useState } from "react";
import { ChevronRight, MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { confirmar, toast } from "@/components/ui/avisos";
import { BARRA_DIVIDIDA, CARTAO, TITULO_CARTAO } from "@/components/tecnico/grade";
import { BotaoDitar } from "@/components/tecnico/captura";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { horaBR } from "@/lib/fuso";
import { semTravessao } from "@/lib/tecnico/linha-os";
import {
  RECADO_MAX, blocoAnterior, conflitosDaFila, dataCurta, feitosPorEquipamento, rotuloConversaOs, textoConflito, textoSelo, type FeitoRetrato,
} from "@/lib/tecnico/continuidade";
import type { ExecucaoTela, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import type { ChaveConversa } from "@/lib/chat/canais";
import { EVENTO_ABRIR_ANTERIOR } from "@/lib/tecnico/antes-de-comecar";

const quandoCompleto = (iso: string) => `${dataCurta(iso)} ${horaBR(iso)}`;

/** O selo do equipamento que já conta em outra atividade da OS (texto discreto, sem pílula) */
export function SeloFeito({ f, className }: { f: Pick<FeitoRetrato, "tipo" | "em" | "por">; className?: string }) {
  return <span className={cn("text-sm text-ink-muted", className)} data-selo-feito={f.tipo}>{textoSelo(f)}</span>;
}

/** Abre a conversa da OS no Chat (o voltar do Chat volta para esta OS) */
function BotaoConversaOs({ conversa, atividadeId, className }: { conversa: { chave: ChaveConversa; somenteLeitura: boolean }; atividadeId: string; className?: string }) {
  return (
    <button type="button" onClick={() => irPara({ ver: "chat", c: conversa.chave, a: atividadeId })} data-falar-com-quem-atendeu
      data-somente-leitura={conversa.somenteLeitura || undefined}
      className={cn("w-full min-h-[48px] px-4 py-2 text-base font-semibold text-primary-700 inline-flex items-center justify-center gap-2 active:bg-surface-alt touch-target", className)}>
      <MessageCircle className="w-5 h-5" aria-hidden /> {rotuloConversaOs(conversa.somenteLeitura)}
    </button>
  );
}

/** Um campo do detalhe: rótulo em cima, o valor embaixo (o texto longo quebra as linhas como foi escrito) */
function Campo({ rotulo, children, ...dados }: { rotulo: string; children: React.ReactNode } & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <div className="space-y-0.5" {...dados}>
      <p className="text-xs font-semibold text-ink-muted">{rotulo}</p>
      <div className="text-base text-ink whitespace-pre-line break-words">{children}</div>
    </div>
  );
}

/**
 * O bloco "Atendimento anterior" da OS: duas ou três linhas (quem e quando; o recado ou o resumo), o toque abre o
 * detalhe inteiro. Sem anterior (e sem recado de visita anterior desta atividade): nada.
 */
export function BlocoAtendimentoAnterior({ r, x }: { r: Pick<RetratoAtividade, "continuidade">; x: Pick<ExecucaoTela, "atividade" | "naoConcluida"> }) {
  const [aberto, setAberto] = useState(false);
  // A linha da última visita do "Antes de começar" abre este detalhe (sem repetir o resumo lá em cima)
  useEffect(() => {
    const abrir = () => setAberto(true);
    window.addEventListener(EVENTO_ABRIR_ANTERIOR, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_ANTERIOR, abrir);
  }, []);
  const b = blocoAnterior(r.continuidade, x);
  if (!b) return null;
  const a = b.anterior;
  return (
    <section className={cn(CARTAO, "overflow-hidden")} data-atendimento-anterior={b.visita ? "visita" : "anterior"}>
      <button type="button" onClick={() => setAberto(true)} data-abrir-anterior
        className="w-full text-left px-4 py-3 flex items-start gap-2 active:bg-surface-alt touch-target">
        <span className="min-w-0 flex-1 leading-snug">
          <span className="flex items-baseline justify-between gap-3">
            <span className={TITULO_CARTAO}>Atendimento anterior</span>
            {b.quando && <span className="shrink-0 text-sm text-ink-muted tabular-nums" data-quando-anterior>{dataCurta(b.quando)}</span>}
          </span>
          {/* P-08: a anterior de outra OS leva o número dela na frente de quem fez (separados por peso, sem "·") */}
          {(b.quem || (b.outraOs && !b.visita)) && (
            <span className="flex gap-2 min-w-0 text-sm text-ink-muted" data-quem-anterior>
              {b.outraOs && !b.visita && <span className="shrink-0 font-semibold text-ink tabular-nums" data-outra-os>{b.outraOs}</span>}
              {b.quem && <span className="min-w-0 truncate">{b.quem}</span>}
            </span>
          )}
          {b.texto && (
            <span className="block text-sm text-ink line-clamp-2 break-words" data-texto-anterior={b.texto.rotulo}>
              <span className="font-semibold">{b.texto.rotulo}:</span> {b.texto.valor}
            </span>
          )}
        </span>
        <ChevronRight className="w-5 h-5 shrink-0 self-center text-ink-subtle" aria-hidden />
      </button>
      {/* g2-59: "Falar com quem atendeu" só no detalhe (aparecia no cartão e de novo no detalhe) e só quando quem
          atendeu não foi o próprio técnico (blocoAnterior › atendeuSoEu) */}
      {aberto && (
        <Modal aberto titulo="Atendimento anterior" onFechar={() => setAberto(false)} folha>
          <div className="space-y-4" data-detalhe-anterior>
            {b.visita && (
              <Campo rotulo={`Recado da visita anterior${b.visita.recadoPor ? `, ${b.visita.recadoPor}` : ""}${b.visita.recadoEm ? `, ${quandoCompleto(b.visita.recadoEm)}` : ""}`} data-recado-visita>
                {b.visita.recado}
              </Campo>
            )}
            {a && (
              <>
                {a.outraOs && <Campo rotulo="OS" data-os-anterior>{a.outraOs}</Campo>}
                <Campo rotulo="Atividade" data-atividade-anterior>{semTravessao(a.titulo)}</Campo>
                {(a.executores || a.concluidaEm) && (
                  <Campo rotulo="Quem fez" data-executores-anterior>
                    {[a.executores, a.concluidaEm && `concluída em ${quandoCompleto(a.concluidaEm)}`].filter(Boolean).join(", ")}
                  </Campo>
                )}
                {a.resumo && <Campo rotulo="Resumo" data-resumo-anterior>{a.resumo}</Campo>}
                {a.recado && (
                  <Campo rotulo={`Recado para a próxima equipe${a.recadoPor ? `, ${a.recadoPor}` : ""}${a.recadoEm ? `, ${quandoCompleto(a.recadoEm)}` : ""}`} data-recado-anterior>
                    {a.recado}
                  </Campo>
                )}
              </>
            )}
            {b.conversa && <BotaoConversaOs conversa={b.conversa} atividadeId={x.atividade.id} className={cn(CARTAO, "w-full")} />}
            <button type="button" onClick={() => setAberto(false)} className="w-full rounded-card border border-surface-border bg-white py-3 font-semibold text-ink touch-target">Fechar</button>
          </div>
        </Modal>
      )}
    </section>
  );
}

/**
 * O vínculo (ou o QR) que o servidor recusou porque o equipamento já conta em outra atividade da OS: em vez de travar a
 * OS sem explicação, diz onde ele está e oferece "Atender de novo (refazer)" ou "Deixar de fora" (a decisão fica no
 * lugar da recusada, na fila: lib/tecnico/offline/motor › resolverConflito).
 */
export function RecusasDeVinculo({ r, x, fila }: { r: RetratoAtividade; x: ExecucaoTela; fila: OperacaoFila[] }) {
  const { motor } = useTecnico();
  const [gravando, setGravando] = useState(false);
  const recusadas = fila.filter((o) => o.atividadeId === x.atividade.id && conflitosDaFila(o));
  if (!recusadas.length) return null;
  const feitos = feitosPorEquipamento(r.continuidade);
  // Feito depois do retrato: o nome da atividade só se for a anterior que o aparelho já conhece
  const ant = r.continuidade?.anterior;
  const atividadeDe = (id: string) => (ant?.id === id ? semTravessao(ant.titulo) : null);
  const nome =(id: string) => semTravessao(x.equipamentos.find((e) => e.equipamento.id === id)?.equipamento.titulo
    ?? r.equipamentosUnidade.find((u) => u.id === id)?.titulo ?? "Equipamento");
  async function resolver(o: OperacaoFila, decisao: "refazer" | "deixar") {
    if (!motor) return;
    if (decisao === "deixar") {
      const ids = new Set(conflitosDaFila(o)!.map((c) => c.equipamentoId));
      const deles = fila.filter((q) => q.seq !== o.seq && q.atividadeId === o.atividadeId && q.estado !== "enviada" && "equipamentoId" in q && ids.has(q.equipamentoId as string)).length;
      if (deles && !(await confirmar({
        titulo: "Deixar de fora?", perigo: true, confirmarTexto: "Deixar de fora",
        mensagem: `${deles === 1 ? "1 gravação" : `${deles} gravações`} neste aparelho não ${deles === 1 ? "vai" : "vão"} entrar.`,
      }))) return;
    }
    setGravando(true);
    try {
      const ok = await motor.resolverConflito(o.seq!, decisao);
      if (!ok) toast("Já foi resolvido.", "info");
    } finally { setGravando(false); }
  }
  return (
    <>
      {recusadas.map((o) => (
        <div key={o.seq} className="rounded-card border border-atrasado/20 bg-atrasado-claro px-4 py-3 space-y-2 text-atrasado-texto" role="status" data-recusa-vinculo={o.seq}>
          {conflitosDaFila(o)!.map((c) => {
            // O retrato sabe quando e por quem ("Feito em 05/12 por Equipe B"); sem ele, onde (a recusa do servidor)
            const f = feitos.get(c.equipamentoId);
            return (
              <p key={c.equipamentoId} className="text-base" data-conflito={c.tipo}>
                <span className="font-semibold">{nome(c.equipamentoId)}</span>
                <span className="block text-sm">{f && f.tipo === c.tipo ? `${textoSelo(f)}, em ${semTravessao(f.atividade)}` : textoConflito(c, atividadeDe(c.atividadeId))}</span>
              </p>
            );
          })}
          <div className={BARRA_DIVIDIDA}>
            <button type="button" disabled={gravando} onClick={() => void resolver(o, "refazer")} data-refazer-vinculo
              className="flex-1 min-h-[48px] px-2 py-2 text-base font-semibold text-primary-700 active:bg-surface-alt disabled:opacity-50 touch-target">Atender de novo (refazer)</button>
            <button type="button" disabled={gravando} onClick={() => void resolver(o, "deixar")} data-deixar-de-fora
              className="flex-1 min-h-[48px] px-2 py-2 text-base font-semibold text-ink active:bg-surface-alt disabled:opacity-50 touch-target">Deixar de fora</button>
          </div>
        </div>
      ))}
    </>
  );
}

/** "Recado para a próxima equipe" (opcional): cresce com o texto, com Ditar; o limite é o do servidor */
export function CampoRecado({ valor, onChange }: { valor: string; onChange: (t: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Cresce com o texto (a mesma conta do captura › ajustarAltura, aqui para o campo não depender da câmera)
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.style.height = "auto";
    if (c.scrollHeight) c.style.height = `${c.scrollHeight}px`;
  }, [valor]);
  const mudar = (t: string) => onChange(t.slice(0, RECADO_MAX));
  return (
    <div className="space-y-1" data-campo-recado>
      <label htmlFor="recado-proxima" className="block text-sm font-semibold text-ink">
        Recado para a próxima equipe <span className="font-normal text-ink-muted">(opcional)</span>
      </label>
      <textarea id="recado-proxima" ref={ref} value={valor} onChange={(e) => mudar(e.target.value)} rows={2} maxLength={RECADO_MAX} data-recado-proxima
        placeholder="Ex.: falta o Split Sala 2; chave com o zelador" className="w-full resize-none overflow-hidden rounded-card border border-surface-border px-3 py-3 text-base" />
      <div className="flex items-center justify-between gap-2">
        <BotaoDitar valor={valor} onChange={mudar} rotulo="recado para a próxima equipe" />
        {valor.length > RECADO_MAX * 0.8 && <span className="text-xs text-ink-muted tabular-nums" data-recado-conta>{valor.length}/{RECADO_MAX}</span>}
      </div>
    </div>
  );
}
