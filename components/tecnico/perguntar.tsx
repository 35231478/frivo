"use client";

/**
 * Frivo IA no app do técnico: PERGUNTAR, por voz ou digitado, com uma mão só.
 *  - Próxima visita, visitas do dia, o que levar e endereço saem do que está no celular: na hora, sem sinal e sem custo.
 *  - O resto vai ao servidor. Sem sinal (ou com o sinal caindo no meio), a pergunta fica guardada e sai sozinha depois.
 *  - A resposta é curta, em letra grande; a pergunta feita por voz também é lida em voz alta.
 *  - Só consulta: nada é gravado na OS. As linhas abaixo da resposta abrem a OS no próprio app.
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ArrowUp, ChevronRight, Loader2, MessageCircleQuestion, Mic, Square, Volume2, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { useDitado } from "@/components/voz/use-ditado";
import { irPara, lerVista, useTecnico } from "@/components/tecnico/contexto";
import { horaBR } from "@/lib/fuso";
import { estadoDaPergunta, respostaCurta, responderDoAparelho, textoDoAparelho, type EstadoPergunta, type PerguntaGuardada, type RespostaCampo } from "@/lib/ia/campo";
import { falar, pararDeFalar, podeFalar, textoParaFalar } from "@/lib/ia/voz";
import { aoMudarPerguntas, apagar, atualizar, enviarPergunta, guardar, lerPerguntas, listasDoCelular, mandarGuardadas, marcarLidas, saindo } from "@/lib/tecnico/perguntar-guardadas";
import { agoraAcertado, agoraMs } from "@/lib/tecnico/relogio";
import { cn } from "@/lib/utils";

/** De quanto em quanto tempo a guardada tenta de novo com o celular dizendo que há sinal */
const NOVA_TENTATIVA_MS = 30_000;
export const SUGESTOES_DIA = ["Próxima visita", "O que levar amanhã", "Visitas de amanhã"];
export const SUGESTOES_OS = ["O que levar", "Endereço", "Última manutenção"];
export const MSG_GUARDADA = "Sem sinal: pergunta guardada no celular. A resposta chega quando o sinal voltar.";
const SEM_VOZ = "Sem sinal para ditar: digite ou use o microfone do teclado.";
const ESTADO: Record<EstadoPergunta, string> = {
  aguardando: "Esperando o sinal", vencida: "Não enviada", respondida: "Respondida", erro: "Sem resposta",
};

/** As perguntas guardadas neste celular; com sinal, as que esperam saem sozinhas */
function usePerguntas() {
  const { motor } = useTecnico();
  const banco = motor?.banco;
  const [lista, setLista] = useState<PerguntaGuardada[]>([]);
  useEffect(() => {
    if (!banco) return;
    let vivo = true;
    let relogio: ReturnType<typeof setTimeout> | null = null;
    const mandar = () => { if (navigator.onLine !== false) void mandarGuardadas(banco).catch(() => undefined); };
    const ler = () => void lerPerguntas(banco).then((l) => {
      if (!vivo) return;
      setLista(l);
      // Sinal que diz que voltou e não voltou: a que ainda espera tenta de novo daqui a pouco
      if (!relogio && l.some((p) => p.tentativas && !saindo.has(p.id) && estadoDaPergunta(p, agoraMs()) === "aguardando")) {
        relogio = setTimeout(() => { relogio = null; mandar(); }, NOVA_TENTATIVA_MS);
      }
    });
    ler();
    const sair = aoMudarPerguntas(ler);
    mandar();
    const voltou = () => mandar();
    window.addEventListener("online", voltou);
    return () => { vivo = false; sair(); if (relogio) clearTimeout(relogio); window.removeEventListener("online", voltou); };
  }, [banco]);
  return { banco, lista };
}

/** O cartão do Meu dia: um toque abre a folha; diz quando há resposta esperando */
export function PerguntarDoDia() {
  const { usuario } = useTecnico();
  const { lista } = usePerguntas();
  const [aberta, setAberta] = useState(false);
  if (!usuario.perguntar) return null;
  const prontas = lista.filter((p) => p.resposta && !p.lida).length;
  const esperando = lista.filter((p) => estadoDaPergunta(p, agoraMs()) === "aguardando").length;
  const situacao = prontas ? `${prontas} ${prontas === 1 ? "resposta pronta" : "respostas prontas"}`
    : esperando ? `${esperando} ${esperando === 1 ? "pergunta espera" : "perguntas esperam"} o sinal` : "Próxima visita, o que levar, histórico";
  return (
    <>
      <button type="button" onClick={() => setAberta(true)} aria-haspopup="dialog" data-abrir-perguntar data-prontas={prontas || undefined}
        className="w-full bg-white rounded-card border border-surface-border flex items-center gap-3 pl-4 pr-3 py-2.5 text-left active:bg-surface-alt touch-target">
        <MessageCircleQuestion className="w-5 h-5 text-primary-700 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-ink">Perguntar</span>
          <span className={cn("block text-xs truncate", prontas ? "font-semibold text-ok-texto" : "text-ink-muted")} data-situacao-perguntas>{situacao}</span>
        </span>
        <span className="shrink-0 w-10 h-10 rounded-full bg-primary-50 text-primary-700 inline-flex items-center justify-center"><Mic className="w-5 h-5" aria-hidden /></span>
      </button>
      {aberta && <FolhaPerguntar atividadeId={null} onFechar={() => setAberta(false)} />}
    </>
  );
}

/** A linha do "Mais ações" da OS: a folha já sabe qual é a OS */
export function PerguntarDaOs({ atividadeId, className, aoFechar }: { atividadeId: string; className: string; aoFechar?: () => void }) {
  const { usuario } = useTecnico();
  const [aberta, setAberta] = useState(false);
  if (!usuario.perguntar) return null;
  return (
    <>
      <button type="button" onClick={() => setAberta(true)} aria-haspopup="dialog" data-perguntar-os className={className}>
        <MessageCircleQuestion className="w-5 h-5 text-primary-700" aria-hidden /> Perguntar
      </button>
      {aberta && <FolhaPerguntar atividadeId={atividadeId} onFechar={() => { setAberta(false); aoFechar?.(); }} />}
    </>
  );
}

type Tela = { pergunta: string; estado: "enviando" } | { pergunta: string; estado: "guardada" } | { pergunta: string; estado: "erro"; erro: string }
  | { pergunta: string; estado: "resposta"; resposta: RespostaCampo };

export function FolhaPerguntar({ atividadeId, onFechar }: { atividadeId: string | null; onFechar: () => void }) {
  const { motor, config } = useTecnico();
  const { lista } = usePerguntas();
  const [texto, setTexto] = useState("");
  const [tela, setTela] = useState<Tela | null>(null);
  const campo = useId();
  const viva = useRef(true);
  useEffect(() => { viva.current = true; return () => { viva.current = false; pararDeFalar(); }; }, []);
  const banco = motor?.banco;
  useEffect(() => () => { if (banco) void marcarLidas(banco); }, [banco]);
  /** Só a última pergunta manda na tela: a resposta atrasada de outra fica nas guardadas */
  const atual = useRef("");

  const perguntar = useCallback(async (bruta: string, porVoz = false, daOs = atividadeId) => {
    const pergunta = bruta.replace(/\s+/g, " ").trim().slice(0, 300);
    if (pergunta.length < 2 || !motor) return;
    pararDeFalar();
    const id = `p${agoraMs()}-${Math.round(Math.random() * 1e6)}`;
    atual.current = id;
    const naTela = () => viva.current && atual.current === id;
    const mostrar = (t: Tela) => {
      if (!naTela()) return;
      setTela(t);
      if (porVoz && t.estado === "resposta") falar(textoParaFalar(respostaCurta(t.resposta.resposta).curta));
    };
    setTexto("");
    const historico = tela?.estado === "resposta" ? [{ papel: "usuario" as const, texto: tela.pergunta }, { papel: "assistente" as const, texto: tela.resposta.resposta.slice(0, 600) }] : [];
    // 1. O que o celular já sabe: na hora, com ou sem sinal
    const guardado = await listasDoCelular(motor, config.oQueLevar).catch(() => null);
    const daqui = guardado && responderDoAparelho(pergunta, guardado, agoraAcertado(), daOs);
    if (daqui) { mostrar({ pergunta, estado: "resposta", resposta: daqui }); return; }
    // 2. Guardada antes de sair do celular; respondida na tela, sai da lista
    const p: PerguntaGuardada = { id, pergunta, atividadeId: daOs, em: agoraAcertado().toISOString() };
    const offline = navigator.onLine === false;
    if (!offline) saindo.add(id);
    mostrar({ pergunta, estado: offline ? "guardada" : "enviando" });
    await guardar(motor.banco, p);
    if (offline) return;
    const r = await enviarPergunta(p, { historico });
    saindo.delete(id);
    if (r.tipo === "sem-sinal") { mostrar({ pergunta, estado: "guardada" }); await atualizar(motor.banco, id, { tentativas: 1 }); }
    else if (naTela()) { mostrar(r.tipo === "resposta" ? { pergunta, estado: "resposta", resposta: r.resposta } : { pergunta, estado: "erro", erro: r.erro }); await apagar(motor.banco, id); }
    else await atualizar(motor.banco, id, r.tipo === "resposta" ? { resposta: r.resposta } : { erro: r.erro });
  }, [motor, config.oQueLevar, atividadeId, tela]);

  const voz = useDitado({
    texto, aoMudar: setTexto, semSinal: SEM_VOZ,
    // Falou e parou: a pergunta sai sozinha. Com erro no ditado, o texto fica no campo para conferir
    aoFim: (t, falhou) => { if (!falhou && viva.current) void perguntar(t, true); },
  });
  // A que está em cima, na tela, só entra na lista quando a resposta chega
  const outras = lista.filter((p) => p.id !== atual.current || p.resposta || p.erro);
  const enviando = tela?.estado === "enviando";
  return (
    <Modal aberto folha titulo="Perguntar" onFechar={onFechar}>
      {/* A pergunta não é formulário: fechar não pede para descartar edições */}
      <div className="space-y-4" data-folha-perguntar data-sem-aviso>
        {tela && <Resposta tela={tela} onRepetir={() => void perguntar(tela.pergunta)} onFechar={onFechar} />}
        <div className="flex flex-col items-center gap-2">
          {(voz.pode || voz.ouvindo) && (
            <button type="button" onClick={() => { pararDeFalar(); voz.alternar(); }} disabled={enviando} aria-pressed={voz.ouvindo} aria-label={voz.ouvindo ? "Parar de ouvir" : "Falar a pergunta"} data-falar-pergunta
              className={cn("w-20 h-20 rounded-full inline-flex items-center justify-center touch-target text-white disabled:opacity-60", voz.ouvindo ? "bg-atrasado animate-pulse" : "bg-acento")}>
              {voz.ouvindo ? <Square className="w-7 h-7" aria-hidden /> : <Mic className="w-8 h-8" aria-hidden />}
            </button>
          )}
          <p className="text-sm text-ink-muted text-center" role="status" data-estado-voz>
            {voz.ouvindo ? "Ouvindo. Toque para parar." : voz.pode ? "Toque e fale a pergunta." : voz.suportado && !voz.online ? SEM_VOZ : "Digite a pergunta."}
          </p>
          {voz.aviso && voz.online && <p className="text-sm text-atencao-texto text-center">{voz.aviso}</p>}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); if (voz.ouvindo) return; void perguntar(texto); }} className="flex items-end gap-2">
          <label htmlFor={campo} className="sr-only">Pergunta</label>
          <input id={campo} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={300} enterKeyHint="send" autoComplete="off" data-texto-pergunta
            placeholder={atividadeId ? "Ex.: o que é para fazer" : "Ex.: última limpeza do split"}
            className="min-w-0 flex-1 min-h-[48px] rounded-card border border-surface-border bg-white px-3 text-base text-ink focus:outline-none focus:ring-2 focus:ring-acento" />
          <button type="submit" disabled={texto.trim().length < 2 || enviando || voz.ouvindo} aria-label="Enviar pergunta" data-enviar-pergunta
            className="shrink-0 w-12 h-12 rounded-card bg-acento text-white inline-flex items-center justify-center disabled:bg-surface-alt disabled:text-ink-muted touch-target">
            <ArrowUp className="w-6 h-6" aria-hidden />
          </button>
        </form>
        <div className="flex flex-wrap gap-2" data-sugestoes-pergunta>
          {(atividadeId ? SUGESTOES_OS : SUGESTOES_DIA).filter((s) => config.oQueLevar || !s.startsWith("O que levar")).map((s) => (
            <button key={s} type="button" disabled={enviando} onClick={() => void perguntar(s)}
              className="min-h-[44px] px-3 rounded-full border border-surface-border bg-white text-sm font-semibold text-primary-700 active:bg-surface-alt disabled:opacity-60 touch-target">{s}</button>
          ))}
        </div>
        {outras.length > 0 && motor && (
          <section className="space-y-2" data-perguntas-guardadas>
            <h3 className="text-sm font-semibold text-ink">Perguntas guardadas</h3>
            {outras.map((p) => (
              <Guardada key={p.id} p={p} onApagar={() => void apagar(motor.banco, p.id)} onFechar={onFechar}
                onRepetir={() => { void apagar(motor.banco, p.id); void perguntar(p.pergunta, false, p.atividadeId); }} />
            ))}
          </section>
        )}
      </div>
    </Modal>
  );
}

function Resposta({ tela, onRepetir, onFechar }: { tela: Tela; onRepetir: () => void; onFechar: () => void }) {
  return (
    <section className="rounded-card border border-surface-border bg-white p-4 space-y-3" aria-live="polite" data-resposta-campo={tela.estado}>
      <p className="text-sm text-ink-muted break-words" data-pergunta-feita>{tela.pergunta}</p>
      {tela.estado === "enviando" && <p className="inline-flex items-center gap-2 text-base text-ink"><Loader2 className="w-5 h-5 animate-spin text-primary-700" aria-hidden /> Consultando</p>}
      {tela.estado === "guardada" && <p className="text-base font-semibold text-ink">{MSG_GUARDADA}</p>}
      {tela.estado === "erro" && <><p className="text-base font-semibold text-ink" role="alert">{tela.erro}</p><Repetir onClick={onRepetir} /></>}
      {tela.estado === "resposta" && <CorpoResposta r={tela.resposta} onFechar={onFechar} />}
    </section>
  );
}

const Repetir = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={onClick} data-repetir-pergunta className="min-h-[44px] px-4 rounded-card border border-surface-border bg-white text-sm font-semibold text-primary-700 active:bg-surface-alt touch-target">Tentar de novo</button>
);

/** O máximo de linhas antes do "Ver tudo" */
const LINHAS_A_VISTA = 4;

export function CorpoResposta({ r, onFechar }: { r: RespostaCampo; onFechar: () => void }) {
  const [tudo, setTudo] = useState(false);
  const { curta, cortada } = respostaCurta(r.resposta);
  const linhas = tudo ? r.linhas : r.linhas.slice(0, LINHAS_A_VISTA);
  const escondidas = r.linhas.length - linhas.length;
  /** Só endereço do próprio app: troca de vista sem recarregar (abre sem sinal também) */
  const abrir = (href: string) => { onFechar(); irPara(lerVista(new URL(href, window.location.origin).search)); };
  return (
    <>
      <p className="text-xl font-semibold leading-snug text-ink whitespace-pre-line break-words" data-texto-resposta>{tudo ? r.resposta : curta}</p>
      {r.trechos?.map((t, i) => (
        <article key={i} className="space-y-1" data-trecho-manual>
          <blockquote className="border-l-2 border-surface-border pl-3 text-base text-ink break-words whitespace-pre-line">{t.texto}</blockquote>
          <a href={t.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center min-h-[44px] pl-3 text-sm font-semibold text-primary-700 touch-target">{t.fonte}</a>
        </article>
      ))}
      {linhas.length > 0 && (
        <ul className="divide-y divide-surface-border border-y border-surface-border" data-linhas-resposta>
          {linhas.map((l, i) => {
            const corpo = (
              <span className="min-w-0 flex-1">
                <span className="block text-base text-ink break-words">{l.rotulo}</span>
                {l.detalhe && <span className="block text-sm text-ink-muted break-words">{l.detalhe}</span>}
              </span>
            );
            return (
              <li key={i}>
                {l.href?.startsWith("/tecnico?")
                  ? <button type="button" onClick={() => abrir(l.href!)} data-abrir-linha className="w-full min-h-[48px] py-2 flex items-center gap-2 text-left active:bg-surface-alt touch-target">{corpo}<ChevronRight className="w-5 h-5 shrink-0 text-ink-subtle" aria-hidden /></button>
                  : <div className="py-2 flex">{corpo}</div>}
              </li>
            );
          })}
        </ul>
      )}
      {r.avisos?.map((a) => <p key={a} className="text-sm text-atencao-texto" role="note">{a}</p>)}
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {(escondidas > 0 || (cortada && !tudo)) && (
          <button type="button" onClick={() => setTudo(true)} data-ver-tudo className="min-h-[44px] px-4 rounded-card border border-surface-border bg-white text-sm font-semibold text-primary-700 active:bg-surface-alt touch-target">Ver tudo</button>
        )}
        {podeFalar() && (
          <button type="button" onClick={() => falar(textoParaFalar(curta))} data-ouvir-resposta className="min-h-[44px] px-4 rounded-card border border-surface-border bg-white text-sm font-semibold text-primary-700 inline-flex items-center gap-2 active:bg-surface-alt touch-target"><Volume2 className="w-5 h-5" aria-hidden /> Ouvir</button>
        )}
      </div>
      <p className="text-xs text-ink-muted" data-origem-resposta>{r.doAparelhoDe !== undefined ? textoDoAparelho(r.doAparelhoDe, agoraAcertado()) : "Resposta da Frivo IA. Confira no registro."}</p>
    </>
  );
}

function Guardada({ p, onApagar, onRepetir, onFechar }: { p: PerguntaGuardada; onApagar: () => void; onRepetir: () => void; onFechar: () => void }) {
  const estado = estadoDaPergunta(p, agoraMs());
  return (
    <div className="rounded-card border border-surface-border bg-white p-3 space-y-3" data-pergunta-guardada={estado}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ink break-words">{p.pergunta}</p>
          <p className={cn("text-xs", estado === "respondida" ? "text-ok-texto" : "text-ink-muted")}>{ESTADO[estado]}. Feita às {horaBR(p.em)}.</p>
        </div>
        <button type="button" onClick={onApagar} aria-label="Excluir pergunta" data-apagar-pergunta className="shrink-0 -mr-2 -mt-2 w-11 h-11 inline-flex items-center justify-center text-ink-muted touch-target"><X className="w-5 h-5" aria-hidden /></button>
      </div>
      {p.resposta && <CorpoResposta r={p.resposta} onFechar={onFechar} />}
      {estado === "erro" && <p className="text-sm text-ink" role="alert">{p.erro}</p>}
      {(estado === "erro" || estado === "vencida") && <Repetir onClick={onRepetir} />}
    </div>
  );
}
