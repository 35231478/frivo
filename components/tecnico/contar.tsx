"use client";

/**
 * Frivo IA no app: "CONTAR O QUE FOI FEITO". Dentro do equipamento (e no fim da OS) um botão grande, de uma mão só: o
 * técnico fala (ou digita), a regra e, com sinal, a IA separam o que foi dito, e a folha mostra a PROPOSTA para ele
 * conferir. O que a IA preencheu fica destacado, com o trecho da fala; só grava o que ele confirma, pelas mesmas
 * gravações do toque (a fila do aparelho). Item de segurança, pergunta obrigatória e item de OS do PMOC pedem o toque
 * um a um; resposta já dada por outra pessoa mostra as duas. Sem sinal, o áudio fica guardado no aparelho e nada
 * trava a OS. O formulário de sempre continua igual, para quem prefere tocar.
 * Módulo Frivo IA desligado ou sem permissão: o retrato não traz `contar` e o botão não aparece.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Mic, Square } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { cn } from "@/lib/utils";
import { MAX_AUDIO_S, blobParaDataUrl, podeGravar, useDitado } from "@/components/tecnico/captura";
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import {
  ROTULO_BOTAO_CONTAR, ROTULO_UM_A_UM, contarPelaRegra, contarTrechoNoEquipamento, textoProposta,
  type ContextoContar, type EquipamentoContado, type ItemProposto, type PerguntaContar, type ResultadoContar, type StatusContar,
} from "@/lib/ia/contar";
import { contextoContar } from "@/lib/tecnico/contar";
import { estadoDaConferencia, operacoesDaConferencia, textoGravados, type Conferencia } from "@/lib/tecnico/contar-gravar";
import { TEXTO_ESTADO_RELATO, aoMudarGuardados, apagarRelato, estadoDoRelato, guardarRelato, relatosDaAtividade, type RelatoGuardado } from "@/lib/tecnico/contar-guardados";
import type { ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { horaBR } from "@/lib/fuso";

/** O prazo do pedido ao servidor: passou, fica a regra do aparelho */
export const PRAZO_CONTAR_MS = 25_000;
export const DICA_CONTAR = "Fale como contaria ao colega: o que limpou, o que mediu, o que trocou e o que ficou pendente. Nada grava sem a conferência.";

const BOTAO_GRANDE = "w-full min-h-[56px] rounded-card text-base font-bold inline-flex items-center justify-center gap-2 touch-target";
const ROTULO_STATUS_CURTO: Record<StatusContar, string> = { OK: "OK", ATENCAO: "Atenção", NAO_SE_APLICA: "N/A" };
/** Número digitado ("12,5", "1.234,5"); vazio = null; inválido = NaN (o mesmo do campo de medição) */
function lerNumero(t: string): number | null {
  const s = t.trim().replace(/\s/g, "");
  if (!s) return null;
  const normal = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  return /^-?\d+(\.\d+)?$/.test(normal) ? Number(normal) : Number.NaN;
}
const idRelato = () => `relato-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const a = () => setOnline(navigator.onLine !== false);
    a();
    window.addEventListener("online", a); window.addEventListener("offline", a);
    return () => { window.removeEventListener("online", a); window.removeEventListener("offline", a); };
  }, []);
  return online;
}

/** A proposta pelo servidor (regra + IA); sem resposta: null (a tela usa a regra do aparelho) */
export async function pedirContar(atividadeId: string, fala: string, equipamentoId: string | null, fazer: typeof fetch = fetch): Promise<ResultadoContar | null> {
  try {
    const res = await buscarComPrazo(`/api/tecnico/atividades/${encodeURIComponent(atividadeId)}/contar`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fala, equipamentoId }),
    }, PRAZO_CONTAR_MS, fazer);
    if (!res.ok) return null;
    const corpo = await res.json().catch(() => null);
    return corpo?.resultado && Array.isArray(corpo.resultado.equipamentos) ? (corpo.resultado as ResultadoContar) : null;
  } catch { return null; }
}

interface Props {
  x: ExecucaoTela;
  r: Pick<RetratoAtividade, "contar"> | undefined;
  /** O equipamento aberto; null = o fim da OS */
  equipamentoId: string | null;
  registrar: (ops: NovaOperacao[]) => Promise<void>;
}

/** O botão e a folha. Sem `r.contar` (módulo desligado ou sem permissão) ou OS só leitura: nada aparece */
export function ContarOQueFoiFeito({ x, r, equipamentoId, registrar }: Props) {
  const atividadeId = x.atividade.id;
  const online = useOnline();
  const [aberto, setAberto] = useState(false);
  const [guardados, setGuardados] = useState<RelatoGuardado[]>([]);
  const [deRelato, setDeRelato] = useState<RelatoGuardado | null>(null);
  const contexto = useMemo<ContextoContar>(() => contextoContar(
    x.equipamentos, equipamentoId, !!r?.contar?.pmoc,
  ), [x.equipamentos, equipamentoId, r?.contar?.pmoc]);

  // Os relatos guardados no aparelho desta atividade (os deste equipamento, ou todos no fim da OS)
  useEffect(() => {
    let vivo = true;
    const ler = () => void relatosDaAtividade(atividadeId).then((l) => { if (vivo) setGuardados(l.filter((g) => !equipamentoId || g.equipamentoId === equipamentoId)); });
    ler();
    const sair = aoMudarGuardados(ler);
    return () => { vivo = false; sair(); };
  }, [atividadeId, equipamentoId]);
  // O sinal voltou: o texto guardado é processado sozinho e fica pronto para conferir
  const processando = useRef(false);
  useEffect(() => {
    if (!online || processando.current) return;
    const fila = guardados.filter((g) => estadoDoRelato(g) === "aguardando");
    if (!fila.length) return;
    processando.current = true;
    void (async () => {
      for (const g of fila) {
        const resultado = await pedirContar(atividadeId, g.texto, g.equipamentoId);
        if (resultado) await guardarRelato({ ...g, resultado });
      }
      processando.current = false;
    })();
  }, [online, guardados, atividadeId]);

  if (!r?.contar || x.bloqueada || !contexto.equipamentos.length) return null;
  return (
    <div className="space-y-2" data-contar>
      <button type="button" onClick={() => { setDeRelato(null); setAberto(true); }} data-abrir-contar
        className={cn(BOTAO_GRANDE, "bg-acento text-white active:bg-acento-hover")}>
        <Mic className="w-5 h-5" aria-hidden /> {ROTULO_BOTAO_CONTAR}
      </button>
      {guardados.map((g) => (
        <button key={g.id} type="button" onClick={() => { setDeRelato(g); setAberto(true); }} data-relato-guardado={estadoDoRelato(g)}
          className="w-full rounded-card border border-surface-border bg-white px-3 py-2 text-left text-sm active:bg-surface-alt touch-target">
          <span className="block font-semibold text-ink">Relato das {horaBR(g.em)}</span>
          <span className={cn("block", estadoDoRelato(g) === "pronto" ? "text-ok-texto" : "text-ink-muted")}>{TEXTO_ESTADO_RELATO[estadoDoRelato(g)]}</span>
        </button>
      ))}
      {aberto && (
        <FolhaContar x={x} contexto={contexto} equipamentoId={equipamentoId} online={online} registrar={registrar} relato={deRelato}
          onFechar={() => { setAberto(false); setDeRelato(null); }} />
      )}
    </div>
  );
}

function FolhaContar({ x, contexto, equipamentoId, online, registrar, relato, onFechar }: {
  x: ExecucaoTela; contexto: ContextoContar; equipamentoId: string | null; online: boolean; registrar: Props["registrar"];
  relato: RelatoGuardado | null; onFechar: () => void;
}) {
  const atividadeId = x.atividade.id;
  const [texto, setTexto] = useState(relato?.texto ?? "");
  const [resultado, setResultado] = useState<ResultadoContar | null>(relato?.resultado ?? null);
  const [lendo, setLendo] = useState(false);
  const [semIa, setSemIa] = useState(false);
  const [passo, setPasso] = useState(0);
  const voz = useDitado({ texto, aoMudar: setTexto, continuo: true, semSinal: "Sem sinal para ditar: grave o áudio ou digite." });
  // Sem sinal: o áudio (o reconhecimento do aparelho precisa de sinal)
  const [gravando, setGravando] = useState(0);
  const [audio, setAudio] = useState<string | null>(relato?.audio ?? null);
  const gravador = useRef<{ parar: () => void } | null>(null);
  const gravarAudio = podeGravar() && !voz.pode;

  async function iniciarGravacao() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const MR = (window as unknown as { MediaRecorder: { new (s: MediaStream, o?: unknown): MediaRecorder; isTypeSupported?: (t: string) => boolean } }).MediaRecorder;
      const tipo = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"].find((t) => MR.isTypeSupported?.(t));
      const mr = new MR(stream, tipo ? { mimeType: tipo, audioBitsPerSecond: 32000 } : undefined);
      const pedacos: Blob[] = [];
      mr.ondataavailable = (ev) => { if (ev.data.size) pedacos.push(ev.data); };
      let s = 0;
      const relogio = setInterval(() => { s += 1; setGravando(s); if (s >= MAX_AUDIO_S) parar(); }, 1000);
      const parar = () => { clearInterval(relogio); if (mr.state !== "inactive") mr.stop(); };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setGravando(0); gravador.current = null;
        if (pedacos.length) setAudio(await blobParaDataUrl(new Blob(pedacos, { type: mr.mimeType || tipo || "audio/webm" })));
      };
      gravador.current = { parar };
      setGravando(1);
      mr.start();
    } catch { toast("Não foi possível usar o microfone. Libere o acesso ou digite.", "erro"); }
  }

  async function guardar() {
    await guardarRelato({ id: relato?.id ?? idRelato(), atividadeId, equipamentoId: relato?.equipamentoId ?? equipamentoId, texto: texto.trim(), audio, em: relato?.em ?? new Date().toISOString(), resultado: null });
    toast("Relato guardado no celular. Processa quando o sinal voltar.", "info");
    onFechar();
  }

  async function conferir() {
    const fala = texto.trim();
    if (fala.length < 3) return;
    if (voz.ouvindo) voz.alternar();
    setLendo(true);
    const doServidor = online ? await pedirContar(atividadeId, fala, equipamentoId) : null;
    // Sem sinal ou sem resposta: a regra do aparelho (o mesmo filtro; só não tem a IA por cima)
    setSemIa(!doServidor);
    setResultado(doServidor ?? contarPelaRegra(fala, contexto));
    setPasso(0);
    setLendo(false);
  }

  /** O trecho sem equipamento, depois de ele escolher de qual é */
  function escolherEquipamento(p: PerguntaContar, id: string) {
    if (!resultado) return;
    const extra = contarTrechoNoEquipamento(p.trecho, id, contexto);
    const equipamentos = [...resultado.equipamentos];
    for (const s of extra.equipamentos) {
      const i = equipamentos.findIndex((q) => q.equipamentoId === s.equipamentoId);
      if (i < 0) { equipamentos.push(s); continue; }
      const a = equipamentos[i];
      equipamentos[i] = { ...a, itens: [...a.itens, ...s.itens.filter((n) => !a.itens.some((o) => o.itemId === n.itemId))], pecas: [...a.pecas, ...s.pecas],
        perguntas: [...a.perguntas, ...s.perguntas], observacao: [a.observacao, s.observacao].filter(Boolean).join(". ") || null, parado: a.parado ?? s.parado };
    }
    setResultado({ ...resultado, equipamentos, semEquipamento: resultado.semEquipamento.filter((q) => q.chave !== p.chave) });
  }

  async function gravar(s: EquipamentoContado, c: Conferencia) {
    const e = x.equipamentos.find((q) => q.equipamento.id === s.equipamentoId);
    if (!e) return;
    const ops = operacoesDaConferencia(atividadeId, e, c);
    if (ops.length) await registrar(ops);
    toast(textoGravados(c));
    seguir();
  }
  function seguir() {
    if (!resultado) return;
    if (passo + 1 < resultado.equipamentos.length) { setPasso(passo + 1); document.querySelector("[data-painel-modal]")?.scrollTo?.({ top: 0 }); return; }
    if (relato) void apagarRelato(relato.id);
    onFechar();
  }

  const atual = resultado?.equipamentos[passo] ?? null;
  return (
    <Modal aberto folha titulo={ROTULO_BOTAO_CONTAR} onFechar={onFechar}>
      <div className="px-4 pb-4 space-y-4" data-folha-contar>
        {!resultado && (
          <>
            <div className="flex flex-col items-center gap-2 pt-1">
              {voz.pode || voz.ouvindo ? (
                <button type="button" onClick={voz.alternar} aria-pressed={voz.ouvindo} data-falar
                  aria-label={voz.ouvindo ? "Parar de ouvir" : "Falar o que foi feito"}
                  className={cn("w-20 h-20 rounded-full inline-flex items-center justify-center touch-target", voz.ouvindo ? "bg-atrasado text-white animate-pulse" : "bg-acento text-white")}>
                  {voz.ouvindo ? <Square className="w-7 h-7" aria-hidden /> : <Mic className="w-8 h-8" aria-hidden />}
                </button>
              ) : gravarAudio ? (
                <button type="button" onClick={() => (gravando ? gravador.current?.parar() : void iniciarGravacao())} aria-pressed={!!gravando} data-gravar-relato
                  aria-label={gravando ? "Parar a gravação" : "Iniciar a gravação"}
                  className={cn("w-20 h-20 rounded-full inline-flex items-center justify-center touch-target", gravando ? "bg-atrasado text-white animate-pulse" : "bg-acento text-white")}>
                  {gravando ? <Square className="w-7 h-7" aria-hidden /> : <Mic className="w-8 h-8" aria-hidden />}
                </button>
              ) : null}
              <p className="text-sm text-ink-muted text-center" role="status" data-estado-fala>
                {voz.ouvindo ? "Ouvindo. Toque para parar." : gravando ? `Gravando ${gravando} s. Toque para parar.`
                  : voz.pode ? "Toque e fale o que foi feito." : gravarAudio ? (online ? "Grave o relato ou digite." : "Sem sinal: o áudio fica guardado no celular.") : "Digite o que foi feito."}
              </p>
              {voz.aviso && <p className="text-sm text-atencao-texto text-center">{voz.aviso}</p>}
            </div>
            {audio && (
              <div className="space-y-1" data-audio-relato>
                <p className="text-sm font-semibold text-ink">Áudio guardado</p>
                <audio controls src={audio} className="w-full" />
                {online && !texto.trim() && <p className="text-sm text-ink-muted">Conte pelo microfone ou digite.</p>}
              </div>
            )}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="texto-contar" className="text-sm font-semibold text-ink">O que foi feito</label>
                <Dica texto={DICA_CONTAR} rotulo="Contar o que foi feito" />
              </div>
              <textarea id="texto-contar" value={texto} onChange={(ev) => setTexto(ev.target.value)} rows={5} maxLength={4000} data-texto-contar
                placeholder="Ex.: limpei os filtros, dreno ok, sucção 118 psi"
                className="w-full rounded-card border border-surface-border px-3 py-2 text-base text-ink focus:outline-none focus:ring-2 focus:ring-acento" />
            </div>
            <div className="space-y-2">
              <button type="button" onClick={() => void conferir()} disabled={texto.trim().length < 3 || lendo || !!gravando} data-conferir-relato
                className={cn(BOTAO_GRANDE, "bg-acento text-white disabled:bg-surface-alt disabled:text-ink-muted")}>
                {lendo ? "Lendo o relato…" : "Conferir"}
              </button>
              {(audio || !online) && (
                <button type="button" onClick={() => void guardar()} disabled={(!audio && texto.trim().length < 3) || !!gravando} data-guardar-relato
                  className={cn(BOTAO_GRANDE, "border border-surface-border bg-white text-ink disabled:text-ink-muted")}>
                  Guardar no celular
                </button>
              )}
              {relato && (
                <button type="button" onClick={() => { void apagarRelato(relato.id); onFechar(); }} data-descartar-relato className="w-full py-2 text-sm font-semibold text-ink-muted touch-target">
                  Descartar o relato guardado
                </button>
              )}
            </div>
          </>
        )}

        {resultado && (
          <>
            {semIa && <p className="text-sm text-ink-muted" data-sem-ia>Conferido pela regra do celular, sem a IA.</p>}
            {resultado.semEquipamento.map((p) => (
              <div key={p.chave} className="rounded-card border border-surface-border bg-white p-3 space-y-2" data-pergunta-equipamento>
                <p className="text-sm font-semibold text-ink">{p.texto}</p>
                <p className="text-sm text-ink-muted">“{p.trecho}”</p>
                <div className="flex flex-wrap gap-2">
                  {(p.opcoes ?? []).map((o) => (
                    <button key={o.id} type="button" onClick={() => escolherEquipamento(p, o.id)} data-escolher-equipamento={o.id}
                      className="min-h-[44px] px-3 rounded-card border border-surface-border bg-white text-sm font-semibold text-ink active:bg-surface-alt touch-target">{o.nome}</button>
                  ))}
                </div>
              </div>
            ))}
            {atual ? (
              <ConferirEquipamento key={atual.equipamentoId} s={atual} passo={passo} total={resultado.equipamentos.length}
                onGravar={(c) => void gravar(atual, c)} onPular={seguir} />
            ) : !resultado.semEquipamento.length && (
              <div className="space-y-3" data-nada-a-conferir>
                <p className="text-sm text-ink">Nada do checklist foi reconhecido no relato.</p>
                <button type="button" onClick={() => setResultado(null)} className={cn(BOTAO_GRANDE, "border border-surface-border bg-white text-ink")}>Contar de novo</button>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

type Escolha = "manter" | "trocar";

/** Um equipamento: a proposta destacada, as perguntas e o que faltou. Grava só o que ficou confirmado */
export function ConferirEquipamento({ s, passo, total, onGravar, onPular, inicial }: {
  s: EquipamentoContado; passo: number; total: number; onGravar: (c: Conferencia) => void; onPular: () => void;
  /** O que já tinha sido confirmado (Serviço já feito, antes de registrar): a folha reabre do jeito que ficou */ inicial?: Conferencia;
}) {
  // Entram sem toque: os itens comuns (ele tira o que não quer). Um a um e resposta de outra pessoa: esperam o toque
  const [antes] = useState(() => (inicial ? estadoDaConferencia(s, inicial) : null));
  const [tirados, setTirados] = useState<ReadonlySet<string>>(antes?.tirados ?? new Set());
  const [confirmados, setConfirmados] = useState<ReadonlySet<string>>(antes?.confirmados ?? new Set());
  const [escolhas, setEscolhas] = useState<Record<string, Escolha>>(antes?.escolhas ?? {});
  const [respostas, setRespostas] = useState<Record<string, ItemProposto>>(antes?.respostas ?? {});
  const [observacao, setObservacao] = useState((inicial ? inicial.observacao : s.observacao) ?? "");
  const [tudoNormal, setTudoNormal] = useState(!!inicial?.tudoNormal.length);
  const alternar = (set: ReadonlySet<string>, k: string) => { const n = new Set(set); if (n.has(k)) n.delete(k); else n.add(k); return n; };

  const entra = (p: { umAUm: unknown; atual: unknown }, k: string) => {
    if (tirados.has(k)) return false;
    if (p.atual) return escolhas[k] === "trocar";
    if (p.umAUm) return confirmados.has(k);
    return true;
  };
  const conferencia: Conferencia = {
    itens: [...s.itens.filter((p) => entra(p, `item:${p.itemId}`)), ...Object.values(respostas)],
    campos: s.campos.filter((f) => entra(f, `campo:${f.campoId}`)),
    pecas: s.pecas.filter((_, i) => !tirados.has(`peca:${i}`)),
    observacao: tirados.has("obs") ? null : observacao.trim() || null,
    parado: !!s.parado && !tirados.has("parado"),
    tudoNormal: tudoNormal ? s.faltam.filter((f) => f.tipoResposta === "OK_ATENCAO_NA" && !respostas[f.itemId]).map((f) => f.itemId) : [],
  };
  const total_ = conferencia.itens.length + conferencia.campos.length + conferencia.pecas.length + (conferencia.observacao ? 1 : 0) + (conferencia.parado ? 1 : 0) + conferencia.tudoNormal.length;
  const responder = (p: ItemProposto) => setRespostas((r) => ({ ...r, [p.itemId]: p }));
  const perguntasAbertas = s.perguntas.filter((p) => !p.itemId || !respostas[p.itemId]);

  return (
    <section className="space-y-4" data-conferir-equipamento={s.equipamentoId}>
      <header className="flex items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold text-ink">{s.nome}</h3>
        {total > 1 && <span className="text-sm font-semibold text-ink-muted tabular-nums" data-passo-contar>{passo + 1} de {total}</span>}
      </header>

      {(s.itens.length > 0 || s.campos.length > 0) && (
        <div className="space-y-2" data-para-conferir>
          <p className="text-sm font-semibold text-ink">Preenchido pela fala</p>
          {s.itens.map((p) => <CartaoProposta key={p.itemId} chave={`item:${p.itemId}`} titulo={p.texto} valor={textoProposta(p)} trecho={p.trecho} umAUm={p.umAUm} atual={p.atual}
            tirado={tirados.has(`item:${p.itemId}`)} confirmado={confirmados.has(`item:${p.itemId}`)} escolha={escolhas[`item:${p.itemId}`]}
            onTirar={(k) => setTirados((t) => alternar(t, k))} onConfirmar={(k) => setConfirmados((c) => alternar(c, k))} onEscolher={(k, e) => setEscolhas((x) => ({ ...x, [k]: e }))} />)}
          {s.campos.map((f) => <CartaoProposta key={f.campoId} chave={`campo:${f.campoId}`} titulo={f.label} valor={f.resposta} trecho={f.trecho} umAUm={f.umAUm} atual={f.atual}
            tirado={tirados.has(`campo:${f.campoId}`)} confirmado={confirmados.has(`campo:${f.campoId}`)} escolha={escolhas[`campo:${f.campoId}`]}
            onTirar={(k) => setTirados((t) => alternar(t, k))} onConfirmar={(k) => setConfirmados((c) => alternar(c, k))} onEscolher={(k, e) => setEscolhas((x) => ({ ...x, [k]: e }))} />)}
        </div>
      )}

      {perguntasAbertas.length > 0 && (
        <div className="space-y-2" data-perguntas-contar>
          <p className="text-sm font-semibold text-ink">Para responder</p>
          {perguntasAbertas.map((p) => <CartaoPergunta key={p.chave} p={p} onResponder={responder} />)}
        </div>
      )}

      {s.parado && (
        <LinhaExtra chave="parado" titulo="Situação: Parado" trecho={s.parado} tirado={tirados.has("parado")} onTirar={(k) => setTirados((t) => alternar(t, k))} />
      )}
      {s.pecas.length > 0 && (
        <div className="space-y-2" data-pecas-contar>
          <p className="text-sm font-semibold text-ink">Materiais citados</p>
          {s.pecas.map((p, i) => (
            <LinhaExtra key={i} chave={`peca:${i}`} titulo={`${p.descricao} · ${String(p.quantidade).replace(".", ",")} ${p.unidade}`} trecho={p.trecho}
              tirado={tirados.has(`peca:${i}`)} onTirar={(k) => setTirados((t) => alternar(t, k))} />
          ))}
        </div>
      )}
      {s.observacao !== null && (
        <div className="space-y-1" data-observacao-contar>
          <label htmlFor={`obs-contar-${s.equipamentoId}`} className="text-sm font-semibold text-ink">Observação</label>
          <textarea id={`obs-contar-${s.equipamentoId}`} value={observacao} onChange={(ev) => setObservacao(ev.target.value)} rows={3} maxLength={2000}
            className="w-full rounded-card border border-acento bg-acento-claro px-3 py-2 text-base text-ink focus:outline-none focus:ring-2 focus:ring-acento" />
        </div>
      )}

      {s.faltam.length > 0 && (
        <div className="space-y-2" data-faltou-contar>
          <p className="text-sm font-semibold text-ink">Faltou falar de</p>
          {s.tudoNormal && s.faltam.some((f) => f.tipoResposta === "OK_ATENCAO_NA") && (
            <button type="button" onClick={() => setTudoNormal((v) => !v)} aria-pressed={tudoNormal} data-tudo-normal-contar
              className={cn("w-full min-h-[48px] rounded-card border px-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target", tudoNormal ? "border-acento bg-acento-claro text-ink" : "border-surface-border bg-white text-ink")}>
              {tudoNormal && <Check className="w-4 h-4" aria-hidden />} Marcar OK os itens não citados
            </button>
          )}
          <ul className="rounded-card border border-surface-border bg-white divide-y divide-surface-border">
            {s.faltam.map((f) => (
              <li key={f.itemId} className="p-3 space-y-2" data-faltou-item={f.itemId}>
                <p className="text-sm text-ink">{f.texto}</p>
                {f.tipoResposta === "OK_ATENCAO_NA" ? (
                  <Chips valor={respostas[f.itemId]?.status} onEscolher={(st) => responder({ itemId: f.itemId, texto: f.texto, trecho: "", status: st, umAUm: null, atual: null, origem: "regra" })} />
                ) : f.tipoResposta === "MEDICAO" ? (
                  <CampoMedicao titulo={f.texto} unidade={f.unidade ?? null} usado={respostas[f.itemId]?.valor} sugestao={antes?.respostas[f.itemId]?.valor}
                    onUsar={(valor) => responder({ itemId: f.itemId, texto: f.texto, trecho: "", valor, unidade: f.unidade ?? null, umAUm: null, atual: null, origem: "regra" })} />
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="sticky bottom-0 -mx-4 px-4 pt-2 pb-2 bg-white border-t border-surface-border space-y-2">
        <button type="button" onClick={() => onGravar(conferencia)} disabled={!total_} data-confirmar-contar
          className={cn(BOTAO_GRANDE, "bg-acento text-white disabled:bg-surface-alt disabled:text-ink-muted")}>
          {total_ ? `Confirmar e salvar (${total_})` : "Nada confirmado"}
        </button>
        <button type="button" onClick={onPular} data-pular-contar className="w-full py-2 text-sm font-semibold text-ink-muted touch-target">
          {total > 1 && passo + 1 < total ? "Pular este equipamento" : "Fechar sem gravar"}
        </button>
      </div>
    </section>
  );
}

function CartaoProposta({ chave, titulo, valor, trecho, umAUm, atual, tirado, confirmado, escolha, onTirar, onConfirmar, onEscolher }: {
  chave: string; titulo: string; valor: string; trecho: string; umAUm: ItemProposto["umAUm"]; atual: ItemProposto["atual"];
  tirado: boolean; confirmado: boolean; escolha?: Escolha;
  onTirar: (k: string) => void; onConfirmar: (k: string) => void; onEscolher: (k: string, e: Escolha) => void;
}) {
  const vale = !tirado && (atual ? escolha === "trocar" : umAUm ? confirmado : true);
  return (
    <div className={cn("rounded-card border p-3 space-y-2", tirado ? "border-surface-border bg-surface-alt opacity-70" : "border-acento bg-acento-claro")}
      data-proposta-contar={chave} data-vale={vale || undefined} data-um-a-um={umAUm ?? undefined}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-ink min-w-0">{titulo}</p>
        <p className="shrink-0 text-base font-bold text-ink" data-valor-proposto>{valor}</p>
      </div>
      {umAUm && <p className="text-xs font-semibold text-atencao-texto" data-motivo-um-a-um>{ROTULO_UM_A_UM[umAUm]}: confirme este item</p>}
      {trecho && <p className="text-sm text-ink-muted" data-trecho>“{trecho}”</p>}
      {atual ? (
        <div className="grid grid-cols-2 gap-2" data-duas-respostas>
          <button type="button" onClick={() => onEscolher(chave, "manter")} aria-pressed={escolha === "manter"} data-manter-resposta
            className={cn("min-h-[48px] rounded-card border px-2 text-sm text-left touch-target", escolha === "manter" ? "border-ink bg-white font-bold" : "border-surface-border bg-white")}>
            <span className="block text-xs text-ink-muted">Agora{atual.quem ? `, por ${atual.quem}` : ""}</span>{atual.texto}
          </button>
          <button type="button" onClick={() => onEscolher(chave, "trocar")} aria-pressed={escolha === "trocar"} data-trocar-resposta
            className={cn("min-h-[48px] rounded-card border px-2 text-sm text-left touch-target", escolha === "trocar" ? "border-ink bg-white font-bold" : "border-surface-border bg-white")}>
            <span className="block text-xs text-ink-muted">Na fala</span>{valor}
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          {umAUm && !tirado && (
            <button type="button" onClick={() => onConfirmar(chave)} aria-pressed={confirmado} data-confirmar-item
              className={cn("flex-1 min-h-[44px] rounded-card border text-sm font-semibold inline-flex items-center justify-center gap-1 touch-target", confirmado ? "border-ink bg-white text-ink" : "border-acento bg-white text-acento")}>
              {confirmado ? <><Check className="w-4 h-4" aria-hidden /> Confirmado</> : "Confirmar"}
            </button>
          )}
          <button type="button" onClick={() => onTirar(chave)} data-tirar-proposta className="min-h-[44px] px-3 text-sm font-semibold text-ink-muted touch-target">
            {tirado ? "Voltar" : "Tirar"}
          </button>
        </div>
      )}
    </div>
  );
}

function LinhaExtra({ chave, titulo, trecho, tirado, onTirar }: { chave: string; titulo: string; trecho: string; tirado: boolean; onTirar: (k: string) => void }) {
  return (
    <div className={cn("rounded-card border p-3 flex items-start justify-between gap-3", tirado ? "border-surface-border bg-surface-alt opacity-70" : "border-acento bg-acento-claro")} data-extra-contar={chave}>
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-semibold text-ink">{titulo}</p>
        <p className="text-sm text-ink-muted">“{trecho}”</p>
      </div>
      <button type="button" onClick={() => onTirar(chave)} className="shrink-0 min-h-[44px] px-2 text-sm font-semibold text-ink-muted touch-target">{tirado ? "Voltar" : "Tirar"}</button>
    </div>
  );
}

/** O número da medição ali mesmo (a que faltou falar), com a unidade do item */
function CampoMedicao({ titulo, unidade, usado, sugestao, onUsar }: {
  titulo: string; unidade: string | null; usado?: number; sugestao?: number; onUsar: (valor: number) => void;
}) {
  const [num, setNum] = useState(sugestao !== undefined ? String(sugestao).replace(".", ",") : "");
  const n = lerNumero(num);
  const igual = usado !== undefined && n === usado;
  return (
    <div className="flex items-center gap-2" data-campo-medicao>
      <div className="flex-1 min-w-0 flex items-center rounded-card border border-surface-border bg-white focus-within:ring-2 focus-within:ring-acento">
        <input value={num} onChange={(ev) => setNum(ev.target.value)} inputMode="decimal" aria-label={`Valor: ${titulo}`} data-valor-medicao
          className="flex-1 min-w-0 min-h-[44px] rounded-card px-3 text-base text-ink focus:outline-none" />
        {unidade && <span className="shrink-0 pr-3 text-sm text-ink-muted" data-unidade-medicao>{unidade}</span>}
      </div>
      <button type="button" disabled={n === null || Number.isNaN(n) || igual} onClick={() => onUsar(n!)} data-usar-valor
        className={cn("shrink-0 min-h-[44px] px-4 rounded-card text-sm font-semibold inline-flex items-center gap-1 touch-target",
          igual ? "border border-ink bg-white text-ink" : "bg-acento text-white disabled:bg-surface-alt disabled:text-ink-muted")}>
        {igual ? <><Check className="w-4 h-4" aria-hidden /> Usado</> : "Usar"}
      </button>
    </div>
  );
}

function Chips({ valor, onEscolher, opcoes = ["OK", "ATENCAO", "NAO_SE_APLICA"] }: { valor?: StatusContar; onEscolher: (s: StatusContar) => void; opcoes?: StatusContar[] }) {
  return (
    <div className={cn("grid gap-2", opcoes.length === 2 ? "grid-cols-2" : "grid-cols-3")}>
      {opcoes.map((st) => (
        <button key={st} type="button" onClick={() => onEscolher(st)} aria-pressed={valor === st} data-chip-contar={st}
          className={cn("min-h-[44px] rounded-card border text-sm font-semibold touch-target", valor === st ? "border-ink bg-surface-alt text-ink" : "border-surface-border bg-white text-ink")}>
          {ROTULO_STATUS_CURTO[st]}
        </button>
      ))}
    </div>
  );
}

/** A pergunta: medição a confirmar (fora da faixa, unidade, frase cortada) ou item citado sem dizer como ficou */
function CartaoPergunta({ p, onResponder }: { p: PerguntaContar; onResponder: (r: ItemProposto) => void }) {
  const [num, setNum] = useState(p.sugestao ? String(p.sugestao.valor).replace(".", ",") : "");
  const n = lerNumero(num);
  const titulo = p.texto.split(":")[0];
  return (
    <div className="rounded-card border border-surface-border bg-white p-3 space-y-2" data-pergunta-contar={p.tipo}>
      <p className="text-sm font-semibold text-ink">{p.texto}</p>
      {p.trecho && <p className="text-sm text-ink-muted">“{p.trecho}”</p>}
      {p.itemId && p.tipo === "sem_status" && (
        <Chips onEscolher={(st) => onResponder({ itemId: p.itemId!, texto: titulo, trecho: p.trecho, status: st, umAUm: null, atual: null, origem: "regra" })} />
      )}
      {/* o problema e a solução na fala: ele diz a situação final; o que houve vai na observação do item */}
      {p.itemId && p.tipo === "situacao_final" && (
        <Chips opcoes={["OK", "ATENCAO"]}
          onEscolher={(st) => onResponder({ itemId: p.itemId!, texto: titulo, trecho: p.trecho, status: st, observacao: p.trecho.slice(0, 2000), umAUm: null, atual: null, origem: "regra" })} />
      )}
      {p.itemId && p.tipo !== "sem_status" && p.tipo !== "situacao_final" && (
        <div className="flex gap-2">
          <input value={num} onChange={(ev) => setNum(ev.target.value)} inputMode="decimal" aria-label={`Valor: ${titulo}`} data-valor-pergunta
            className="flex-1 min-w-0 min-h-[44px] rounded-card border border-surface-border px-3 text-base text-ink" />
          <button type="button" disabled={n === null || Number.isNaN(n)} data-usar-valor
            onClick={() => onResponder({ itemId: p.itemId!, texto: titulo, trecho: p.trecho, valor: n!, unidade: p.tipo === "unidade" ? null : p.sugestao?.unidade ?? null, umAUm: null, atual: null, origem: "regra" })}
            className="shrink-0 min-h-[44px] px-4 rounded-card bg-acento text-white text-sm font-semibold disabled:bg-surface-alt disabled:text-ink-muted touch-target">
            Usar
          </button>
        </div>
      )}
    </div>
  );
}
