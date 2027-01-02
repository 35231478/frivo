"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, AlertTriangle, Check, Copy, FileText, Loader2, Mic, Paperclip, RotateCw, Send, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ListaIA } from "@/lib/ia/lista";
import type { OpcaoIA } from "@/lib/ia/duvida";
import { OpcoesRespostaIA, opcoesDaResposta } from "@/components/ia/opcoes-resposta-ia";
import { ListaRespostaIA } from "@/components/ia/lista-resposta-ia";
import { CartaoPropostaIA, textoDoDesfecho, type DesfechoProposta, type PropostaNaConversa } from "@/components/ia/cartao-proposta-ia";
import { feitoValido, propostaValida, type FeitoIA } from "@/lib/ia/proposta";
import { ESPERA_AVISO_MS, ESPERA_MAXIMA_MS, MSG_FALHA, MSG_SEM_CONEXAO, falhaDoStatus, valeRepetir } from "@/lib/ia/falhas-mensagens";
import type { SituacaoLimite } from "@/lib/ia/limite";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { corpoDaLeitura, resumoDaLeitura, type ResumoDocumento } from "@/components/financeiro/lancamento/ler-documento";
import { guardarDocumento, hrefNovaDespesaComDocumento, temDocumento } from "@/components/financeiro/lancamento/documento-pendente";
import type { LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";
import { useDitado } from "@/components/voz/use-ditado";
import { pegarEntradaIA } from "@/lib/ia/entrada-inicio";
import { falar, pararDeFalar, textoParaFalar } from "@/lib/ia/voz";

/**
 * A CONVERSA do Frivo IA: as mensagens, as listas com link e o campo de pergunta. A mesma no painel do topo
 * (components/ia/frivo-ia) e na página inteira (/frivo-ia, a opção de tela inicial). Pergunta e mostra respostas:
 * a IA lê dados do sistema conforme o perfil. FASE 5: o que ela prepara (nova OS, agendamento, cobrança) vem num cartão
 * com Confirmar e Cancelar (components/ia/cartao-proposta-ia); só o Confirmar grava.
 *
 * FASE 2 (PR4): quem pode criar conta a pagar anexa aqui a nota, o boleto, o recibo ou o XML da NF-e. A leitura é a
 * mesma do Ler documento da Nova despesa (/api/contas-pagar/ler-documento); a resposta é um cartão com o que foi lido
 * e o "Abrir na Nova despesa", que abre a tela preenchida. Gravar continua sendo o Salvar de lá.
 */

export interface Mensagem {
  papel: "usuario" | "assistente";
  texto: string;
  erro?: boolean;
  listas?: ListaIA[];
  /** O arquivo que a pessoa anexou (o nome) */
  anexo?: string;
  /** Fase 5: o que o chat preparou para confirmar na tela (cartão com Confirmar e Cancelar) e o desfecho */
  propostas?: PropostaNaConversa[];
  /** O documento lido, em texto (o cartão com o "Abrir na Nova despesa") */
  documento?: ResumoDocumento;
  /** Linhas fixas do servidor abaixo da resposta (registro com texto com cara de instrução) */
  avisos?: string[];
  /** A resposta é uma pergunta (qual período, qual cliente): cada opção é um botão */
  opcoes?: OpcaoIA[];
}

/** Os arquivos que o clipe aceita: os mesmos do Ler documento (XML da NF-e, foto e PDF) */
const ACEITA_DOCUMENTO = ".xml,text/xml,application/xml,image/*,application/pdf";

/** O cartão do documento lido: o que veio, o que faltou, os avisos e o botão para a Nova despesa */
function CartaoDocumento({ doc, aoAbrir }: { doc: ResumoDocumento; aoAbrir?: () => void }) {
  // A leitura mora na memória da aba: depois de recarregar, o cartão continua na conversa, mas pede o arquivo de novo
  const disponivel = temDocumento(doc.id);
  return (
    <div className="text-sm" data-documento-lido>
      <p className="flex items-start gap-1.5 font-semibold text-ink break-words">
        <FileText className="w-4 h-4 mt-0.5 shrink-0 text-acento" aria-hidden />{doc.titulo}
      </p>
      <ul className="mt-1.5 space-y-0.5 pl-[1.375rem] text-ink">
        {doc.linhas.map((l) => <li key={l} className="break-words">{l}</li>)}
      </ul>
      {doc.avisos.map((a) => (
        <p key={a} className="mt-1.5 flex items-start gap-1.5 text-atencao-texto" data-aviso-documento>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />{a}
        </p>
      ))}
      {disponivel ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Link href={hrefNovaDespesaComDocumento(doc.id)} onClick={aoAbrir} data-abrir-nova-despesa
            className="inline-flex items-center rounded-card bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700">
            Abrir na Nova despesa
          </Link>
          <span className="text-xs text-ink-muted">Nada é gravado antes do Salvar.</span>
        </div>
      ) : (
        <p className="mt-2 text-xs text-ink-muted" data-documento-expirado>Para abrir na Nova despesa, anexe o arquivo de novo.</p>
      )}
    </div>
  );
}
export interface EstadoIA {
  disponivel: boolean; ferramentas: string[];
  /** O teste grátis ou o limite de gasto do mês: a partir de 80%, o aviso; ao acabar, o campo para */
  limite?: SituacaoLimite;
}
export interface Sugestao { texto: string; detalhe?: string }

/** Negrito **assim**, sem HTML: o texto da IA nunca vira marcação crua. */
function linhaFormatada(linha: string) {
  return linha.split(/(\*\*[^*]+\*\*)/g).map((parte, i) =>
    parte.startsWith("**") && parte.endsWith("**") && parte.length > 4
      ? <strong key={i} className="font-semibold">{parte.slice(2, -2)}</strong>
      : <Fragment key={i}>{parte}</Fragment>,
  );
}

function TextoIA({ texto }: { texto: string }) {
  return (
    <div className="space-y-1.5 text-sm leading-relaxed break-words">
      {texto.split("\n").map((l, i) => {
        const s = l.trimEnd();
        if (!s.trim()) return <div key={i} className="h-1" />;
        const titulo = /^#{1,4}\s+(.*)$/.exec(s);
        if (titulo) return <p key={i} className="font-semibold text-ink pt-1">{linhaFormatada(titulo[1])}</p>;
        const item = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(s);
        if (item) return <p key={i} className="pl-4 relative before:content-['•'] before:absolute before:left-1 before:text-ink-subtle">{linhaFormatada(item[1])}</p>;
        return <p key={i}>{linhaFormatada(s)}</p>;
      })}
    </div>
  );
}

function BotaoCopiar({ texto }: { texto: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" onClick={() => { navigator.clipboard?.writeText(texto).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); }); }}
      className="inline-flex items-center gap-1 text-[11px] text-ink-subtle hover:text-ink" aria-label="Copiar resposta">
      {ok ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} {ok ? "Copiado" : "Copiar"}
    </button>
  );
}

const listaDeTexto = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");
const documentoValido = (d: ResumoDocumento) =>
  typeof d.id === "string" && typeof d.titulo === "string" && listaDeTexto(d.linhas) && listaDeTexto(d.avisos);

/** Lê a conversa guardada na aba (página inteira): volta da tela que a lista abriu e a conversa continua lá */
function lerGuardada(chave?: string): Mensagem[] {
  if (!chave || typeof window === "undefined") return [];
  try {
    const v = JSON.parse(window.sessionStorage.getItem(chave) ?? "[]");
    if (!Array.isArray(v)) return [];
    return v.filter((m) => m && (m.papel === "usuario" || m.papel === "assistente") && typeof m.texto === "string")
      // O cartão do documento só volta inteiro (texto nas linhas e nos avisos); torto, fica só o texto
      .map((m) => (m.documento && !documentoValido(m.documento) ? { ...m, documento: undefined } : m))
      .map((m) => (m.opcoes ? { ...m, opcoes: opcoesDaResposta(m.opcoes) } : m))
      .map((m) => (m.propostas ? { ...m, propostas: propostasDaResposta(m.propostas) } : m))
      .slice(-40);
  } catch { return []; }
}

/** A mensagem ao cliente (WhatsApp, e-mail) não volta da conversa guardada: ela abre só na hora */
const semMensagem = ({ abrir: _abrir, mensagens: _mensagens, ...feito }: FeitoIA): FeitoIA => feito;

/** As propostas que vieram do servidor (ou da conversa guardada): só as inteiras, com o desfecho conhecido */
function propostasDaResposta(v: unknown): PropostaNaConversa[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const p = propostaValida(x);
    if (!p) return [];
    const d = (x as { desfecho?: DesfechoProposta }).desfecho;
    const desfecho = d?.situacao === "cancelada" ? d
      : d?.situacao === "feita" && feitoValido(d.feito) ? { situacao: "feita" as const, feito: semMensagem(feitoValido(d.feito)!) }
        : d?.situacao === "encerrada" && typeof d.motivo === "string" ? d : undefined;
    return [{ ...p, ...(desfecho && { desfecho }) }];
  });
}

export function ConversaFrivoIA({ estado, sugestoes, introducao, aoNavegar, guardarEm, pagina = false, focar = false }: {
  /** null = ainda carregando (o painel só pergunta ao servidor quando abre) */
  estado: EstadoIA | null;
  sugestoes: Sugestao[];
  introducao?: ReactNode;
  /** Ao abrir um registro da lista (o painel fecha) */
  aoNavegar?: () => void;
  /** Chave da sessionStorage onde a conversa fica guardada (só na página inteira) */
  guardarEm?: string;
  pagina?: boolean;
  focar?: boolean;
}) {
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [lendoDocumento, setLendoDocumento] = useState(false);
  const [demorando, setDemorando] = useState(false);
  const cancelarRef = useRef<(() => void) | null>(null);
  // O limite do mês: o que veio ao abrir, trocado pelo que cada resposta traz
  const [limiteLido, setLimiteLido] = useState<SituacaoLimite>();
  const limite = limiteLido ?? estado?.limite;
  const acabou = limite?.fase === "acabou";
  const fimRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  // O clipe: a mesma regra de criar conta a pagar (o servidor confere de novo, com o módulo Frivo IA)
  const { pode, somenteLeitura } = usePermissoes();
  const modulos = useModulos();
  const podeAnexar = modulos.tem("financeiro") && pode("financeiro", "fluxoCaixa");

  useEffect(() => { setMensagens(lerGuardada(guardarEm)); }, [guardarEm]);
  useEffect(() => {
    if (!guardarEm) return;
    try { window.sessionStorage.setItem(guardarEm, JSON.stringify(mensagens.slice(-40))); } catch { /* aba sem storage: segue sem guardar */ }
  }, [guardarEm, mensagens]);
  useEffect(() => { if (mensagens.length || enviando) fimRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [mensagens, enviando]);
  useEffect(() => { if (focar) setTimeout(() => inputRef.current?.focus(), 50); }, [focar]);
  // A 390, com o clipe e o microfone, o campo é estreito: o texto de exemplo fica curto (a dica do Enter só com
  // teclado, na tela larga) e a pergunta digitada faz o campo crescer até 128px em vez de cortar a 2ª linha
  const [telaLarga, setTelaLarga] = useState(false);
  useEffect(() => {
    const mq = typeof window !== "undefined" ? window.matchMedia?.("(min-width: 640px)") : undefined;
    if (!mq) return;
    const ver = () => setTelaLarga(mq.matches);
    ver();
    mq.addEventListener?.("change", ver);
    return () => mq.removeEventListener?.("change", ver);
  }, []);
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    if (el.scrollHeight > 0) el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [texto]);
  // Fase 9: a pergunta por voz (o ditado do aparelho, pt-BR). Ao parar de falar, a pergunta vai sozinha
  const [falando, setFalando] = useState(false);
  useEffect(() => () => pararDeFalar(), []);
  const voz = useDitado({
    texto, aoMudar: setTexto, desabilitado: enviando || acabou || estado?.disponivel === false,
    aoFim: (t) => { if (t.trim()) void perguntar(t, true); },
  });

  async function perguntar(p: string, porVoz = false, base = mensagens) {
    const pergunta = p.trim();
    if (!pergunta || enviando || acabou) return;
    // O documento anexado não vai para o histórico: o texto dele é do documento, não da conversa
    // As propostas entram no histórico como o desfecho (o modelo sabe o que foi confirmado, sem o selo)
    const historico = base.filter((m) => !m.erro && !m.anexo && !m.documento)
      .map(({ papel, texto, propostas }) => ({ papel, texto: [texto, ...(propostas ?? []).map(textoDoDesfecho)].join("\n") }));
    setMensagens([...base, { papel: "usuario", texto: pergunta }]);
    setTexto("");
    setEnviando(true);
    // A tela não fica esperando para sempre: passou do prazo, mensagem curta e o campo volta
    const parar = new AbortController();
    let cancelada = false;
    cancelarRef.current = () => { cancelada = true; parar.abort(); };
    const prazo = setTimeout(() => parar.abort(), ESPERA_MAXIMA_MS);
    const aviso = setTimeout(() => setDemorando(true), ESPERA_AVISO_MS);
    try {
      const res = await fetch("/api/ia/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pergunta, historico }), signal: parar.signal,
      });
      const d = await res.json().catch(() => ({}));
      if (d.limite?.fase) setLimiteLido(d.limite);
      // O limite acabou antes desta pergunta: ela volta para o campo, e o motivo fica na faixa
      if (!res.ok && d.limite?.fase === "acabou") { setMensagens((m) => m.slice(0, -1)); setTexto(pergunta); return; }
      const avisos = Array.isArray(d.avisos) ? d.avisos.filter((x: unknown): x is string => typeof x === "string").slice(0, 2) : [];
      const opcoes = opcoesDaResposta(d.opcoes);
      setMensagens((m) => [...m, res.ok
        ? { papel: "assistente", ...(opcoes.length && { opcoes }), texto: d.resposta ?? "", listas: Array.isArray(d.listas) ? d.listas : [], propostas: propostasDaResposta(d.propostas), ...(avisos.length && { avisos }) }
        // sem JSON (o 504 da hospedagem): a mensagem sai do status
        : { papel: "assistente", texto: typeof d.erro === "string" ? d.erro : MSG_FALHA[falhaDoStatus(res.status)], erro: true }]);
      // Fase 9: a pergunta feita por voz tem a resposta lida em voz alta (o começo; a lista fica na tela)
      if (porVoz && res.ok && d.resposta && falar(textoParaFalar(d.resposta), () => setFalando(false))) setFalando(true);
    } catch {
      // Cancelada pela pessoa: a pergunta volta para o campo, para mudar ou mandar de novo
      if (cancelada) { setMensagens((m) => m.slice(0, -1)); setTexto(pergunta); return; }
      setMensagens((m) => [...m, { papel: "assistente", texto: parar.signal.aborted ? MSG_FALHA.lento : MSG_SEM_CONEXAO, erro: true }]);
    } finally {
      clearTimeout(prazo); clearTimeout(aviso);
      cancelarRef.current = null;
      setDemorando(false);
      setEnviando(false);
    }
  }

  /** A última pergunta falhou por demora, queda ou falta de sinal: sai a falha e a mesma pergunta vai de novo */
  const ultima = mensagens[mensagens.length - 1], anterior = mensagens[mensagens.length - 2];
  const repetir = !enviando && !acabou && ultima?.erro && valeRepetir(ultima.texto) && anterior?.papel === "usuario" && !anterior.anexo ? anterior.texto : null;
  function tentarDeNovo() {
    if (!repetir) return;
    void perguntar(repetir, false, mensagens.slice(0, -2));
  }

  /** O desfecho do cartão (confirmado, cancelado ou encerrado) e o que a pessoa editou nele ficam na mensagem e vão junto na conversa guardada */
  function mudarProposta(i: number, k: number, muda: Partial<Pick<PropostaNaConversa, "desfecho" | "formulario" | "fechamento" | "orcar">>) {
    setMensagens((ms) => ms.map((m, j) => (j !== i || !m.propostas ? m
      : { ...m, propostas: m.propostas.map((p, n) => (n === k ? { ...p, ...muda } : p)) })));
  }

  /** O arquivo anexado: lido como no Ler documento da Nova despesa; nada é gravado aqui */
  async function lerDocumento(f: File | undefined) {
    if (!f || enviando) return;
    const nome = f.name || "documento";
    setMensagens((m) => [...m, { papel: "usuario", texto: nome, anexo: nome }]);
    setEnviando(true); setLendoDocumento(true);
    try {
      const { corpo, arquivo } = await corpoDaLeitura(f);
      const res = await fetch("/api/contas-pagar/ler-documento", { method: "POST", body: corpo });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMensagens((m) => [...m, { papel: "assistente", texto: typeof d?.erro === "string" ? d.erro : "Não foi possível ler o documento. Tente de novo.", erro: true }]);
        return;
      }
      const resumo = resumoDaLeitura(d as LeituraCompleta, guardarDocumento(d as LeituraCompleta, arquivo));
      setMensagens((m) => [...m, { papel: "assistente", texto: resumo.titulo, documento: resumo }]);
    } catch {
      setMensagens((m) => [...m, { papel: "assistente", texto: "Sem conexão. Tente de novo.", erro: true }]);
    } finally {
      setEnviando(false); setLendoDocumento(false);
    }
  }

  // A pergunta (ou o arquivo) que veio do campo do Início: perguntada uma vez, com a conversa guardada já na tela
  const disponivel = estado?.disponivel === true;
  useEffect(() => {
    if (!pagina || !disponivel || somenteLeitura) return;
    const e = pegarEntradaIA();
    if (e?.arquivo) void lerDocumento(e.arquivo);
    else if (e?.pergunta) void perguntar(e.pergunta);
  }, [pagina, disponivel]); // eslint-disable-line react-hooks/exhaustive-deps

  // Somente leitura (o contador): o servidor recusa a pergunta e o documento, então o campo não aparece
  if (somenteLeitura) {
    return (
      <div /* largura-propria: conversa da Frivo IA: linha de leitura curta (lib/layout/largura-conteudo.ts) */ className="max-w-3xl mx-auto w-full space-y-3 p-4" data-ia-somente-leitura>
        <p className="text-sm text-ink-muted">Acesso somente leitura: perguntas indisponíveis.</p>
        {introducao}
      </div>
    );
  }

  return (
    <>
      <div className={cn("flex-1 overflow-y-auto", pagina ? "py-6" : "px-4 py-4 bg-surface-alt/50")} aria-live="polite">
        <div /* largura-propria: conversa da Frivo IA: linha de leitura curta (lib/layout/largura-conteudo.ts) */ className={cn("space-y-3", pagina && "max-w-3xl mx-auto px-4")}>
          {!estado && (
            <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</p>
          )}
          {estado && !estado.disponivel && (
            <div className="flex gap-2 rounded-lg border border-atencao/20 bg-atencao-claro p-3 text-sm text-atencao-texto">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
              O Frivo IA está indisponível no momento. O resto do sistema funciona normalmente.
            </div>
          )}
          {mensagens.length === 0 && estado?.disponivel && (
            <div className="space-y-3">
              {introducao}
              {podeAnexar && (
                <p className="text-xs text-ink-muted" data-dica-anexar>
                  Para lançar uma despesa, anexe a nota fiscal, o boleto, o recibo ou o XML da NF-e no clipe ao lado do campo.
                </p>
              )}
              {sugestoes.length > 0 && !acabou && (pagina ? (
                <ul className="rounded-card border border-surface-border bg-white divide-y divide-surface-border" data-perguntas-prontas>
                  {sugestoes.map((s) => (
                    <li key={s.texto}>
                      <button type="button" onClick={() => perguntar(s.texto)} data-pergunta-pronta
                        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-alt">
                        <span className="text-sm text-ink">{s.texto}</span>
                        {s.detalhe && <span className="text-xs text-ink-muted tabular-nums shrink-0">{s.detalhe}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {sugestoes.map((s) => (
                    <button key={s.texto} type="button" onClick={() => perguntar(s.texto)}
                      className="text-xs rounded-full border border-surface-border bg-white px-3 py-1.5 text-ink hover:border-primary-300 hover:bg-primary-50">
                      {s.texto}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
          {mensagens.map((m, i) => (
            <div key={i} className={cn("flex", m.papel === "usuario" ? "justify-end" : "justify-start")}>
              <div className={cn(
                "rounded-card px-3.5 py-2.5",
                pagina && m.papel === "assistente" ? "w-full max-w-2xl" : m.propostas?.some((p) => (p.formulario || p.fechamento || p.orcar) && !p.desfecho) ? "w-full" : "max-w-[88%]",
                m.papel === "usuario" ? "bg-primary-600 text-white rounded-br-md text-sm whitespace-pre-wrap break-words"
                  : m.erro ? "bg-atrasado-claro border border-atrasado/20 text-atrasado-texto rounded-bl-md text-sm"
                    : "bg-white border border-surface-border text-ink rounded-bl-md",
              )}>
                {m.documento && !m.erro ? (
                  <CartaoDocumento doc={m.documento} aoAbrir={aoNavegar} />
                ) : m.anexo ? (
                  <span className="inline-flex items-center gap-1.5 break-all" data-anexo-conversa>
                    <Paperclip className="w-3.5 h-3.5 shrink-0" aria-hidden />{m.anexo}
                  </span>
                ) : m.papel === "assistente" && !m.erro ? (
                  <>
                    <TextoIA texto={m.texto} />
                    {m.avisos?.map((a) => (
                      <p key={a} className="mt-2 flex items-start gap-1.5 text-xs text-atencao-texto" data-aviso-ia>
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden />{a}
                      </p>
                    ))}
                    {/* só a última pergunta ainda espera resposta */}
                    {m.opcoes && i === mensagens.length - 1 && <OpcoesRespostaIA opcoes={m.opcoes} aoEscolher={(p) => void perguntar(p)} />}
                    {m.listas?.map((l, k) => <ListaRespostaIA key={k} lista={l} aoAbrir={aoNavegar} />)}
                    {m.propostas?.map((p, k) => (
                      <CartaoPropostaIA key={p.token} proposta={p} aoAbrir={aoNavegar} aoMudar={(x) => mudarProposta(i, k, { desfecho: x })} aoEditar={(x) => mudarProposta(i, k, x)} />
                    ))}
                    <div className="mt-2 flex justify-end"><BotaoCopiar texto={m.texto} /></div>
                  </>
                ) : (
                  <>
                    {m.texto}
                    {repetir && m === ultima && (
                      <button type="button" onClick={tentarDeNovo} data-tentar-de-novo
                        className="mt-2 flex min-h-[36px] items-center gap-1.5 font-medium underline-offset-2 hover:underline">
                        <RotateCw className="w-3.5 h-3.5" aria-hidden />Tentar de novo
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
          {enviando && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted" data-esperando-ia>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> {lendoDocumento ? "Lendo o documento…" : demorando ? "Demorando mais que o normal…" : "Consultando o sistema…"}
              {demorando && !lendoDocumento && (
                <button type="button" onClick={() => cancelarRef.current?.()} data-cancelar-pergunta
                  className="min-h-[36px] px-1 font-medium text-primary-600 underline-offset-2 hover:underline">Cancelar</button>
              )}
            </div>
          )}
          <div ref={fimRef} />
        </div>
      </div>

      <form className={cn("border-t border-surface-border bg-white", pagina ? "py-3" : "p-3")} onSubmit={(e) => { e.preventDefault(); perguntar(texto); }}>
        {limite?.texto && estado?.disponivel && (
          <p /* largura-propria: conversa da Frivo IA: o aviso do limite alinhado à caixa de pergunta (lib/layout/largura-conteudo.ts) */ className={cn("mb-2 text-xs text-atencao-texto", pagina && "max-w-3xl mx-auto px-4")} role="status" data-limite-ia={limite.fase}>
            <span className={cn("flex items-start gap-1.5", acabou && "rounded-lg border border-atencao/20 bg-atencao-claro p-2.5 text-sm")}>
              <AlertTriangle className={cn("shrink-0", acabou ? "w-4 h-4 mt-0.5" : "w-3.5 h-3.5 mt-px")} aria-hidden />{limite.texto}
            </span>
          </p>
        )}
        <div /* largura-propria: conversa da Frivo IA: linha de leitura curta (lib/layout/largura-conteudo.ts) */ className={cn("flex items-end gap-2", pagina && "max-w-3xl mx-auto px-4")}>
          {podeAnexar && (
            <>
              <input ref={arquivoRef} type="file" accept={ACEITA_DOCUMENTO} className="sr-only" tabIndex={-1} aria-label="Arquivo do documento"
                data-arquivo-conversa onChange={(e) => { void lerDocumento(e.target.files?.[0]); e.target.value = ""; }} />
              <button type="button" onClick={() => arquivoRef.current?.click()} disabled={enviando || estado?.disponivel === false}
                title="Anexar nota, boleto ou recibo" aria-label="Anexar nota, boleto ou recibo" data-anexar-documento
                className="p-2.5 rounded-card border border-surface-border text-ink-muted hover:text-ink hover:bg-surface-alt disabled:opacity-40">
                <Paperclip className="w-4 h-4" aria-hidden />
              </button>
            </>
          )}
          <textarea ref={inputRef} value={texto} onChange={(e) => setTexto(e.target.value)} rows={1} maxLength={2000}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); perguntar(texto); } }}
            placeholder={estado?.disponivel === false ? "Indisponível no momento" : acabou ? "Limite atingido" : telaLarga ? "Pergunte algo… (Enter envia)" : "Pergunte algo…"}
            disabled={enviando || acabou || estado?.disponivel === false} aria-label="Pergunta para o Frivo IA"
            className="flex-1 resize-none max-h-32 rounded-card border border-surface-border px-3 py-2.5 text-sm focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 disabled:bg-surface-alt" />
          {falando ? (
            <button type="button" onClick={() => { pararDeFalar(); setFalando(false); }} aria-label="Parar a leitura" data-parar-leitura
              className="p-2.5 rounded-card border border-surface-border text-ink hover:bg-surface-alt">
              <VolumeX className="w-4 h-4" aria-hidden />
            </button>
          ) : voz.suportado && (
            <button type="button" onClick={voz.alternar} disabled={!voz.pode && !voz.ouvindo} aria-pressed={voz.ouvindo}
              aria-label={voz.ouvindo ? "Parar de ouvir" : "Perguntar por voz"} title={voz.ouvindo ? "Parar de ouvir" : "Perguntar por voz"} data-perguntar-voz
              className={cn("p-2.5 rounded-card border disabled:opacity-40",
                voz.ouvindo ? "bg-atrasado border-atrasado text-white animate-pulse" : "border-surface-border text-ink-muted hover:text-ink hover:bg-surface-alt")}>
              <Mic className="w-4 h-4" aria-hidden />
            </button>
          )}
          <button type="submit" disabled={enviando || acabou || !texto.trim() || estado?.disponivel === false} aria-label="Enviar"
            className="p-2.5 rounded-card bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-40">
            <Send className="w-4 h-4" />
          </button>
        </div>
        {(voz.ouvindo || voz.aviso) && (
          <p /* largura-propria: conversa da Frivo IA: o aviso do microfone alinhado à caixa de pergunta (lib/layout/largura-conteudo.ts) */ className={cn("text-xs mt-1.5", pagina && "max-w-3xl mx-auto px-4", voz.aviso ? "text-atencao-texto" : "text-ink-muted")} data-voz-estado aria-live="polite">
            {voz.aviso ?? "Ouvindo. Ao parar de falar, a pergunta é enviada."}
          </p>
        )}
      </form>
    </>
  );
}
