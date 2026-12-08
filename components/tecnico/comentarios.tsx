"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { MessageCircle, MessageSquare, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { Dica } from "@/components/ui/dica";
import { Modal } from "@/components/ui/modal";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { chaveVisto, novosComentarios, ordenarComentarios, ROTULO_PAPEL, TEXTO_MAX, type ComentarioTela } from "@/lib/tecnico/comentarios";
import { preencherCitacoes } from "@/lib/chat/regras";
import { Citacao } from "@/components/chat/citacao";
import { IDENTIDADE_PADRAO, placeholderDaConversa, rotuloEscritorio } from "@/lib/chat/identidade";
import type { ExecucaoTela, NovaOperacao } from "@/lib/tecnico/offline/tipos";
import { BotaoDitar } from "@/components/tecnico/captura";

const VISIVEIS = 4;
/** g2-58: o (i) curto (o "sem sinal, sobe sozinho" vale para tudo no app) */
export const DICA_COMENTARIOS = "Só o escritório vê. O cliente não vê.";
/** g2-56: o botão abre a conversa com o escritório (todas as OS), não uma conversa desta OS: o rótulo diz isso */
export const ROTULO_ABRIR_CHAT = "Abrir o Chat";

/** g2-55: o mesmo nome escrito com outra caixa ("Escritório" e "escritório") */
const mesmoNome = (a: string, b: string) => a.trim().toLocaleLowerCase("pt-BR") === b.trim().toLocaleLowerCase("pt-BR");
/** g2-55: hoje, só a hora ("16:27"); outro dia, dia/mês e a hora ("07/12 16:27") — no fuso da operação */
export function quandoCurto(iso: string, agora: number): string {
  const hora = horaBR(iso);
  if (chaveDiaBR(iso) === chaveDiaBR(agora)) return hora;
  const [, mes, dia] = chaveDiaBR(iso).split("-");
  return `${dia}/${mes} ${hora}`;
}

/**
 * O contador do ícone de comentários no topo da OS: os novos (do escritório, depois do "visto" deste aparelho) e o
 * total. `releitura` muda quando a folha fecha (abrir a conversa marca como visto).
 */
export function useContagemComentarios(x: ExecucaoTela, releitura: unknown): { novos: number; total: number } {
  const { motor } = useTecnico();
  const osId = x.os.id;
  const [visto, setVisto] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    void motor.banco.ler<string>(chaveVisto(osId)).then((v) => { if (vivo) setVisto(v ?? null); });
    return () => { vivo = false; };
  }, [motor, osId, releitura]);
  const lista = x.comentarios ?? [];
  return { novos: visto === undefined ? 0 : novosComentarios(lista, visto), total: lista.length };
}

/** O ícone de comentários do topo da OS: o contador e a conversa numa folha (sem sair da OS). */
export function BotaoComentarios({ x, registrar, className }: { x: ExecucaoTela; registrar: (ops: NovaOperacao[]) => Promise<void>; className?: string }) {
  const [aberto, setAberto] = useState(false);
  const { novos, total } = useContagemComentarios(x, aberto);
  // g2-57: o número só com novos (o total em cinza aparecia sempre, sem nada a ler)
  const n = novos;
  const rotulo = novos ? `Comentários: ${novos === 1 ? "1 novo" : `${novos} novos`}` : total ? `Comentários (${total})` : "Comentários";
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} aria-label={rotulo} title={rotulo} data-abrir-comentarios={novos}
        className={cn("relative inline-flex items-center justify-center rounded-full text-ink active:bg-surface-alt touch-target", className)}>
        <MessageSquare className="w-6 h-6" aria-hidden />
        {n > 0 && (
          <span className={cn("absolute top-0.5 right-0.5 min-w-[20px] h-5 px-1 rounded-full text-[11px] font-bold leading-5 text-center", novos ? "bg-acento text-white" : "bg-surface-linha text-ink")}
            data-contador-comentarios={n}>{n > 99 ? "99+" : n}</span>
        )}
      </button>
      {/* T1 (19): o botão mora na barra fina do topo (dentro do cabeçalho fixo, que tem camada própria): a folha vai
          para o fim da página, senão ficaria presa na camada do cabeçalho, sob a barra de baixo */}
      {aberto && createPortal(
        <Modal aberto folha titulo="Comentários" onFechar={() => setAberto(false)}>
          <ComentariosDaOs x={x} registrar={registrar} semTitulo />
        </Modal>,
        document.body,
      )}
    </>
  );
}

/**
 * Comentários da OS: a conversa interna com o escritório (o cliente nunca vê). Grava no aparelho (sem sinal também);
 * as respostas do escritório chegam no retrato. Abrir a OS marca como visto neste aparelho.
 */
export function ComentariosDaOs({ x, registrar, semTitulo, textoInicial = "", aoEnviar }: {
  x: ExecucaoTela; registrar: (ops: NovaOperacao[]) => Promise<void>; /** Dentro da folha "Comentários" o título já está no topo */ semTitulo?: boolean;
  /** Item 7 ("Corrigir" na ficha do equipamento): o começo da mensagem já escrito (o técnico completa e envia) */
  textoInicial?: string;
  /** Item 7: depois de enviar (a ficha fecha a folha e avisa) */
  aoEnviar?: () => void;
}) {
  const { motor, usuario } = useTecnico();
  // CHAT-1.3: o nome da conversa (Configurações); sem ele, "escritório" como sempre
  const conversa = usuario.conversa ?? IDENTIDADE_PADRAO;
  const osId = x.os.id;
  const lista = useMemo(() => preencherCitacoes(ordenarComentarios(x.comentarios ?? [])), [x.comentarios]);
  const [vistoAntes, setVistoAntes] = useState<string | null | undefined>(undefined);
  const [todos, setTodos] = useState(false);
  const [texto, setTexto] = useState(textoInicial);
  const [enviando, setEnviando] = useState(false);

  // O que era novo quando a OS abriu fica destacado nesta visita; o "visto" do aparelho avança para o mais recente
  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    void motor.banco.ler<string>(chaveVisto(osId)).then((v) => { if (vivo) setVistoAntes((atual) => (atual === undefined ? v ?? null : atual)); });
    return () => { vivo = false; };
  }, [motor, osId]);
  const ultimo = lista.filter((c) => !c.pendente).at(-1)?.criadoEm ?? null;
  // Só depois de ler o "visto" anterior (senão a gravação ganha a corrida e o novo some antes de aparecer)
  const lido = vistoAntes !== undefined;
  useEffect(() => { if (motor && ultimo && lido) void motor.banco.gravar(chaveVisto(osId), ultimo); }, [motor, osId, ultimo, lido]);

  const novos = vistoAntes === undefined ? 0 : novosComentarios(lista, vistoAntes);
  const mostrar = todos ? lista : lista.slice(-VISIVEIS);
  const ehNovo = (c: ComentarioTela) => vistoAntes !== undefined && !c.meu && (!vistoAntes || c.criadoEm > vistoAntes);

  async function enviar() {
    const t = texto.trim();
    if (!t || enviando) return;
    setEnviando(true);
    try {
      await registrar([{ tipo: "comentario", atividadeId: x.atividade.id, dados: { clientId: novoClientId(), texto: t } }]);
      setTexto("");
      aoEnviar?.();
    } finally { setEnviando(false); }
  }

  return (
    <section className="space-y-2" data-comentarios id="comentarios">
      <h2 className={cn("text-base font-bold text-ink inline-flex items-center gap-1.5", semTitulo && "sr-only")}>
        <MessageSquare className="w-4 h-4 text-ink-muted" /> Comentários
        {novos > 0 && <span className="text-sm font-bold text-acento" data-comentarios-novos={novos}>{novos === 1 ? "1 novo" : `${novos} novos`}</span>}
        {!semTitulo && <Dica rotulo="Comentários" texto={DICA_COMENTARIOS} />}
      </h2>
      {/* CHAT-1: a conversa com o Escritório (todas as OS; aqui ficam só as desta) */}
      <button type="button" onClick={() => irPara({ ver: "chat", c: "principal", a: x.atividade.id })} data-abrir-chat
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 touch-target">
        <MessageCircle className="w-4 h-4" aria-hidden /> {ROTULO_ABRIR_CHAT}
      </button>
      {lista.length > VISIVEIS && !todos && (
        <button type="button" onClick={() => setTodos(true)} className="text-sm font-semibold text-primary-700 touch-target" data-ver-todos-comentarios>
          Ver os {lista.length} comentários
        </button>
      )}
      {mostrar.length > 0 && (
        <ul className="space-y-2">
          {mostrar.map((c) => (
            <li key={c.clientId ?? c.id} data-comentario={c.origem} data-pendente={c.pendente || undefined} data-novo={ehNovo(c) || undefined}
              className={cn("rounded-card border p-3 space-y-1", c.meu ? "bg-primary-50 border-primary-200 ml-6" : "bg-white border-surface-border mr-6", ehNovo(c) && "ring-2 ring-acento/40")}>
              {/* g2-55: o autor uma vez só ("Escritório · escritório" repetia) e a hora curta (hoje "16:27"; outro dia "07/12 16:27") */}
              <p className="text-xs text-ink-muted" data-cabecalho-comentario>
                <span className="font-semibold text-ink">{c.meu ? "Minha mensagem" : c.autor}</span>{c.papel ? ROTULO_PAPEL[c.papel] : c.origem === "ESCRITORIO" && !mesmoNome(c.autor, rotuloEscritorio(conversa)) ? ` · ${rotuloEscritorio(conversa)}` : ""} · {c.pendente ? "no celular" : quandoCurto(c.criadoEm, Date.now())}
              </p>
              {/* CHAT-1: a resposta mostra a citação, igual à do Chat (responder é pelo Chat) */}
              {c.respostaA && <Citacao c={c.respostaA} />}
              <p className="text-base text-ink whitespace-pre-line break-words">{c.texto}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={TEXTO_MAX} rows={2} placeholder={placeholderDaConversa(conversa)} aria-label="Comentário para o escritório" data-novo-comentario
          className="flex-1 min-w-0 rounded-card border border-surface-border px-3 py-2.5 text-base resize-none" />
        <button type="button" onClick={enviar} disabled={!texto.trim() || enviando} aria-label="Enviar comentário" data-enviar-comentario
          className="shrink-0 rounded-card bg-primary-600 text-white w-14 h-14 inline-flex items-center justify-center disabled:opacity-40 touch-target">
          <Send className="w-6 h-6" />
        </button>
      </div>
      <BotaoDitar valor={texto} onChange={(t) => setTexto(t.slice(0, TEXTO_MAX))} rotulo="comentário" />
    </section>
  );
}

/** Meu dia: quantos comentários novos há em cada OS do dia (pelo retrato guardado e o "visto" deste aparelho). */
export function useComentariosNovos(cartoes: { atividadeId: string; osId: string }[]): Map<string, number> {
  const { motor, estado } = useTecnico();
  const [mapa, setMapa] = useState<Map<string, number>>(() => new Map());
  const chave = cartoes.map((c) => c.atividadeId).join(",");
  useEffect(() => {
    if (!motor || !chave) return;
    let vivo = true;
    void Promise.all(cartoes.map(async (c) => {
      const [g, visto] = await Promise.all([motor.banco.retrato(c.atividadeId), motor.banco.ler<string>(chaveVisto(c.osId))]);
      return [c.atividadeId, novosComentarios(g?.retrato.execucao.comentarios, visto)] as const;
    })).then((l) => { if (vivo) setMapa(new Map(l.filter(([, n]) => n > 0))); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motor, chave, estado.versao]);
  return mapa;
}
