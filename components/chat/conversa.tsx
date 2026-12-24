"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Send, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { horaBR } from "@/lib/fuso";
import { Balao } from "@/components/chat/balao";
import { Citacao } from "@/components/chat/citacao";
import { ChipEquipamento } from "@/components/chat/chip-equipamento";
import { BotaoFotosChat, type OrigemFotosChat } from "@/components/chat/botao-fotos";
import { FilaFotosChat } from "@/components/chat/fila-fotos";
import { MOTIVO_EQUIPAMENTO, vinculoDaFoto, type EquipamentoFotoTela } from "@/lib/chat/equipamento-foto";
import { Lightbox, type ItemLightbox } from "@/components/ui/lightbox";
import {
  acharCitada, citacaoDe, DESTAQUE_MS, filtrarPorOs, intercalarAvisos, type AvisoNaConversa, mostraAutor, MSG_CITADA_NAO_ENCONTRADA, preencherCitacoes, refDaCitada,
  enterEnvia, temTecladoFisico, TEXTO_MAX, trechosDaConversa, filtroAposEscolhaDaOs, rotuloDoFiltroOs, MSG_SEM_MENSAGENS_NA_OS, type FiltroOs,
} from "@/lib/chat/regras";
import { TituloDoTrecho } from "@/components/chat/titulo-trecho";
import { prepararFoto } from "@/lib/chat/foto-cliente";
import { enviosDoLote, escolhaDaFoto, msgFotosDeFora, vagasNaFila, type EnvioMensagem, type FotoNaFila } from "@/lib/chat/lote-fotos";
import { confirmar } from "@/components/ui/avisos";
import { dataUrlParaArquivo } from "@/lib/imagem-cliente";
import type { ComentarioTela } from "@/lib/tecnico/comentarios";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

export type { EnvioMensagem } from "@/lib/chat/lote-fotos";

/** Os equipamentos de uma OS para a foto: a lista e, no app, o da atividade em andamento do técnico */
export type InfoEquipamentos = { equipamentos: EquipamentoFotoTela[]; emAndamento: string | null };
/** O QR lido na foto, resolvido no aparelho (o servidor confere de novo) */
export type QrResolvido = { equipamentoId: string; mesmoCliente: boolean; titulo: string };

export const CONFIRMAR_APAGAR = { titulo: "Excluir a mensagem?", mensagem: "Quem está na conversa passa a ver \"Mensagem apagada\".", confirmarTexto: "Excluir", cancelarTexto: "Voltar", perigo: true } as const;

const chave = (m: Pick<ComentarioTela, "clientId" | "id">) => m.clientId ?? m.id ?? "";

/**
 * A CONVERSA de uma OS — a mesma no escritório (tela Conversas e dentro da OS) e no app do técnico: os balões com o
 * separador de dia, a foto que amplia e a caixa de escrever (texto, foto da câmera ou da galeria, Enter envia com
 * teclado físico e Shift+Enter quebra a linha). Quem envia de fato é a tela (`onEnviar`): o escritório pela rota; o app pela fila do aparelho.
 */
export function ConversaChat({
  mensagens, carregando, erro, onTentarCarga, semTextoVazio = false, somenteLeitura, podeEscrever = true, semPermissao, onEnviar, urlFoto, onTentarDeNovo, className, placeholder = "Mensagem",
  mostrarOs = false, abrirOs, podeAbrirOs, acimaDoTexto, onCitar, carregarAte,
  origem = "ESCRITORIO", osDaMensagem, rotuloDaOs, onFiltrarOs, equipamentosDaOs, lerQr, resolverQr, onCorrigirEquipamento, onRelatorio, recusa, rotuloEscritorio, avisos, onCancelar,
  origemFotos, urlFotoEquipamento, filtroInicial, ditar, onApagar, comentario,
}: {
  /** Apagar a própria mensagem no servidor (até 15 minutos); devolve o erro, ou null. A confirmação é daqui */
  onApagar?: (m: ComentarioTela) => Promise<string | null>;
  /** Aba Comentários da OS: o campo como no Field; aqui vai o "Comentar para". Sem isso, a caixa de sempre (app e Conversas) */
  comentario?: React.ReactNode;
  /** P-09 (app): a conversa abre já filtrada nesta OS (o "Comentários" da OS); vale uma vez, quando chega */
  filtroInicial?: FiltroOs | null;
  /** P-09 (app): o "Ditar" ao lado do campo (o app tem; o escritório, não) */
  ditar?: (texto: string, aoMudar: (t: string) => void) => React.ReactNode;
  /** A27: a miniatura da foto do cadastro do equipamento no seletor (app e escritório têm rotas diferentes) */
  urlFotoEquipamento?: (equipamentoId: string) => string;
  /** A21 (app): de onde as fotos vêm (a galeria, se a empresa deixa, e a câmera em sequência); sem isso, a galeria */
  origemFotos?: OrigemFotosChat;
  /** N5 (app): cancelar a mensagem que ainda está "Enviando…" no aparelho (ver Balao) */
  onCancelar?: (m: ComentarioTela) => void;
  /** CHAT-2 (PR B): os avisos de transferência, no lugar da hora deles ("Conversa passada para Financeiro") */
  avisos?: AvisoNaConversa[];
  /** CHAT-1.3 (app): o nome da conversa no lugar de "escritório" no balão */
  rotuloEscritorio?: string;
  /** App: o que fazer com a mensagem que a fila recusou de vez (ver Balao) */
  recusa?: React.ComponentProps<typeof Balao>["recusa"];
  /** CHAT-1.1: quem escreve (o app usa a atividade em andamento e o QR; o escritório, só "um equipamento" e a escolha) */
  origem?: "APP" | "ESCRITORIO";
  /** A OS da próxima mensagem (a foto se vincula a um equipamento dela) */
  osDaMensagem?: string | null;
  /** Hotfix do chat: o rótulo da OS escolhida nos chips, para a faixa do filtro ("OS-4476 · Colégio …") */
  rotuloDaOs?: (osId: string) => string | null | undefined;
  /** Hotfix do chat: o filtro ligou numa OS (segurar o título): a tela escolhe a mesma OS nos chips */
  onFiltrarOs?: (osId: string | null) => void;
  equipamentosDaOs?: (osId: string) => InfoEquipamentos | undefined;
  /** App: lê o QR code Frivo na foto escolhida (o leitor que o app já usa) */
  lerQr?: (arquivo: Blob) => Promise<string | null>;
  resolverQr?: (valor: string) => QrResolvido | null;
  onCorrigirEquipamento?: (m: ComentarioTela, equipamentoId: string | null) => Promise<string | null>;
  onRelatorio?: (m: ComentarioTela, noRelatorio: boolean) => Promise<string | null>;
  /** Começou a responder (a tela herda a OS da citada) ou cancelou (null) */
  onCitar?: (m: ComentarioTela | null) => void;
  /** A citada não está entre as carregadas: a tela carrega a conversa desde ela (pelo id) */
  carregarAte?: (id: string) => Promise<void>;
  /** Esta etiqueta abre a OS? (app: só a OS em que o técnico tem atividade); sem isso, todas abrem quando há abrirOs */
  podeAbrirOs?: (osId: string) => boolean;
  /** Conversa da PESSOA: a etiqueta da OS (nº + cliente, abre a OS) quando a OS muda; seguidas da mesma OS agrupam */
  mostrarOs?: boolean;
  abrirOs?: (osId: string) => void;
  /** O seletor de OS (1 toque) acima do campo de texto */
  acimaDoTexto?: React.ReactNode;
  mensagens: ComentarioTela[];
  carregando?: boolean;
  erro?: string | null;
  /** Lê a conversa de novo (o "Tentar de novo" da falha) */
  onTentarCarga?: () => void;
  /** Varredura do chat: sem a conversa (nem guardada), o aviso de cima já diz por quê — sem "Nenhuma mensagem ainda" embaixo */
  semTextoVazio?: boolean;
  /** Motivo de a conversa ser só leitura (OS cancelada) */
  somenteLeitura?: string | null;
  /** Tem a permissão de escrever (escritório: editar OS) */
  podeEscrever?: boolean;
  semPermissao?: string;
  /** Envia; devolve a mensagem de erro (ou null quando deu certo). `citada`: a mensagem respondida (a citação na hora) */
  onEnviar: (d: EnvioMensagem, citada?: ComentarioTela) => Promise<string | null>;
  /** O endereço da foto inteira (ampliar) */
  urlFoto: (fotoId: string) => string;
  onTentarDeNovo?: (m: ComentarioTela) => void;
  className?: string;
  placeholder?: string;
}) {
  const [texto, setTexto] = useState("");
  // A21: a fila de fotos antes de enviar; `lote` = o equipamento escolhido para todas (undefined = não escolheu: valem
  // as regras); `alvo` = a foto escolhida para ter o equipamento só dela (null = o lote)
  const [fila, setFila] = useState<FotoNaFila[]>([]);
  const [lote, setLote] = useState<string | null | undefined>(undefined);
  const [alvo, setAlvo] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ampliar, setAmpliar] = useState<number | null>(null);
  const [citando, setCitando] = useState<ComentarioTela | null>(null);
  const [destaque, setDestaque] = useState<string | null>(null);
  // Indo até uma citada que não estava carregada: `buscou` = a tela já carregou desde ela
  const [indo, setIndo] = useState<{ c: NonNullable<ComentarioTela["respostaA"]>; buscou: boolean } | null>(null);
  // A28: segurar o título de um trecho mostra só as mensagens daquela OS (undefined = todas; null = as sem OS)
  const [filtroOs, setFiltroOs] = useState<FiltroOs | undefined>(filtroInicial ?? undefined);
  // P-09: o filtro de entrada pode chegar depois (a OS de origem sai da conversa ou do aparelho): liga uma vez só.
  // Depois, só o rótulo acompanha (chegaram as OS do dia), enquanto o filtro for o da entrada
  const filtroAplicado = useRef(!!filtroInicial);
  useEffect(() => {
    if (!filtroInicial) return;
    if (!filtroAplicado.current) { filtroAplicado.current = true; setFiltroOs(filtroInicial); return; }
    setFiltroOs((f) => (f && f.id === filtroInicial.id && f.rotulo !== filtroInicial.rotulo ? filtroInicial : f));
  }, [filtroInicial]);
  const lista = useRef<HTMLDivElement>(null);
  // Está no fim da conversa? Se a área encolher (o teclado abriu), continua no fim — a última mensagem à vista
  const noFim = useRef(true);
  const irProFim = () => { const el = lista.current; if (el) el.scrollTop = el.scrollHeight; };
  useEffect(() => {
    const el = lista.current;
    if (!el || typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(() => { if (noFim.current) irProFim(); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const campo = useRef<HTMLTextAreaElement>(null);
  // A fila do aparelho guarda só a referência da citada: a citação vem da própria conversa
  mensagens = useMemo(() => preencherCitacoes(mensagens), [mensagens]);
  const visiveis = useMemo(() => (filtroOs ? filtrarPorOs(mensagens, filtroOs.id) : mensagens), [mensagens, filtroOs]);
  // Hotfix do chat (06/12): escolher a OS nos chips é trocar de conversa — com o filtro ligado, ele passa para a OS
  // escolhida (a faixa acompanha); sem filtro, nada muda. Só a TROCA da escolha conta (ligar o filtro não a desfaz).
  const osAnterior = useRef(osDaMensagem);
  useEffect(() => {
    if (osAnterior.current === osDaMensagem) return;
    osAnterior.current = osDaMensagem;
    if (osDaMensagem === undefined) return;
    const daMensagem = osDaMensagem ? mensagens.find((m) => m.os?.id === osDaMensagem)?.os : null;
    const rotulo = osDaMensagem === null ? rotuloDoFiltroOs(null) : rotuloDaOs?.(osDaMensagem) ?? (daMensagem ? rotuloDoFiltroOs(daMensagem) : "OS");
    setFiltroOs((f) => filtroAposEscolhaDaOs(f, osDaMensagem, rotulo));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só a troca da OS escolhida
  }, [osDaMensagem]);
  const filtrar = (id: string | null, rotulo: string) => { setFiltroOs({ id, rotulo }); onFiltrarOs?.(id); };

  // Rola para o fim quando chega mensagem (e na 1ª vez)
  const ultima = mensagens.at(-1)?.clientId ?? mensagens.at(-1)?.id ?? null;
  useEffect(() => {
    const el = lista.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [ultima, mensagens.length]);

  const fotos = useMemo(() => mensagens.filter((m) => m.foto?.id), [mensagens]);
  const itensLightbox: ItemLightbox[] = fotos.map((m) => ({
    src: urlFoto(m.foto!.id!), baixar: urlFoto(m.foto!.id!), nomeArquivo: `foto-${m.foto!.id}.jpg`,
    titulo: m.texto || "Foto da conversa", detalhes: [`${m.meu ? "Enviada" : m.autor} às ${horaBR(m.criadoEm)}`],
  }));

  /** Prepara uma foto (reduz e faz a miniatura) e lê o QR nela; não deu: o aviso */
  async function preparar(f: Blob): Promise<FotoNaFila | null> {
    const r = await prepararFoto(f);
    if (!r.ok) { setAviso(r.erro); return null; }
    const qr = lerQr ? await lerQr(f).catch(() => null) : null;
    return { id: `f${Math.random().toString(36).slice(2, 10)}`, foto: r.foto, miniatura: r.miniatura, qr };
  }
  // A ordem da fila é a da escolha: cada foto entra no fim
  const entrar = (f: FotoNaFila) => setFila((atual) => (vagasNaFila(atual.length) ? [...atual, f] : atual));
  /** Fotos da galeria (ou da câmera do sistema): até encher a fila; o resto fica de fora, com o aviso */
  async function adicionarArquivos(arquivos: File[]) {
    setAviso(null);
    const cabem = arquivos.slice(0, vagasNaFila(fila.length));
    setPreparando(true);
    try {
      for (const f of cabem) { const p = await preparar(f); if (p) entrar(p); }
    } finally { setPreparando(false); }
    if (cabem.length < arquivos.length) setAviso(msgFotosDeFora(arquivos.length - cabem.length));
  }
  /** Uma foto da câmera em sequência: entra na fila na hora */
  async function fotoDaCamera(dataUrl: string) {
    const p = await preparar(dataUrlParaArquivo(dataUrl, "camera.jpg"));
    if (p) entrar(p);
  }
  function tirarDaFila(id: string) {
    setFila((atual) => atual.filter((f) => f.id !== id));
    if (alvo === id) setAlvo(null);
  }
  function limparFotos() { setFila([]); setLote(undefined); setAlvo(null); }

  // A prévia do equipamento: as mesmas regras do servidor, com o que o aparelho sabe (o servidor decide). Com uma foto
  // só, é a dela; com várias, a da foto escolhida (o alvo) ou a do lote
  const daFoto = fila.length === 1 ? fila[0] : fila.find((f) => f.id === alvo) ?? null;
  const infoEquip = fila.length && osDaMensagem ? equipamentosDaOs?.(osDaMensagem) : undefined;
  const qr = daFoto?.qr ?? null;
  const qrResolvido = qr ? resolverQr?.(qr) ?? null : null;
  const escolhaVista = daFoto ? escolhaDaFoto(daFoto, lote) : lote;
  const previa = infoEquip ? vinculoDaFoto({
    origem, temOs: true, equipamentosDaOs: infoEquip.equipamentos.map((e) => e.id), emAndamento: infoEquip.emAndamento,
    qr: qrResolvido, escolha: escolhaVista,
  }) : null;
  /** Escolher o equipamento: da foto (uma só, ou a escolhida) ou do lote */
  /** A escolha atual de quem envia, no alvo (o que o "Desfazer" do chip devolve) */
  const escolhaDoAlvo = !daFoto || (fila.length === 1 && !daFoto.qr && daFoto.escolha === undefined) ? lote : daFoto.escolha;
  function escolherEquipamento(id: string | null | undefined) {
    if (!daFoto) { setLote(id); return; }
    // Uma foto só, sem QR: a escolha é do lote (vale também para as próximas que entrarem)
    if (fila.length === 1 && !daFoto.qr && daFoto.escolha === undefined) { setLote(id); return; }
    setFila((atual) => atual.map((f) => (f.id === daFoto.id ? { ...f, escolha: id } : f)));
  }
  const opcoesEquip = infoEquip
    ? (qrResolvido?.mesmoCliente && !infoEquip.equipamentos.some((e) => e.id === qrResolvido.equipamentoId)
      ? [...infoEquip.equipamentos, { id: qrResolvido.equipamentoId, titulo: qrResolvido.titulo }] : infoEquip.equipamentos)
    : [];

  // A27: o porquê do vínculo no (i) do chip (a frase saiu da tela); as sugestões do seletor; o QR lido no seletor
  const dicaDoEquipamento = [
    previa?.origem && previa.origem !== "ESCOLHA" ? MOTIVO_EQUIPAMENTO[previa.origem] : null,
    qr && !qrResolvido ? "QR code lido na foto: o escritório confere no envio." : null,
    qrResolvido && !qrResolvido.mesmoCliente ? `O QR code na foto é de outro cliente (${qrResolvido.titulo}): não será vinculada.` : null,
  ].filter(Boolean).join(" ") || null;
  const ultimoNoChat = osDaMensagem ? mensagens.findLast((m) => m.os?.id === osDaMensagem && m.foto?.equipamento)?.foto?.equipamento?.id ?? null : null;
  const sugestoesEquip = { execucao: infoEquip?.emAndamento ?? null, chat: ultimoNoChat, qr: qrResolvido?.mesmoCliente ? qrResolvido.equipamentoId : null };
  const qrNoSeletor = (v: string) => {
    const q = resolverQr?.(v);
    return q?.mesmoCliente && opcoesEquip.some((e) => e.id === q.equipamentoId) ? q.equipamentoId : null;
  };

  async function enviar() {
    const t = texto.trim();
    if ((!t && !fila.length) || enviando) return;
    setEnviando(true); setAviso(null);
    const ref = citando ? refDaCitada(citando) : null;
    // A21: uma mensagem por foto, na ordem da fila (o texto e a citação na primeira). Uma a uma: a que não foi aceita
    // para tudo, e ela e as seguintes ficam na fila (nada se perde; a que foi já está na conversa)
    const envios = enviosDoLote({ texto: t, fotos: fila, lote, respostaA: ref });
    let foram = 0;
    let e: string | null = null;
    for (const d of envios) {
      e = await onEnviar(d, foram === 0 ? citando ?? undefined : undefined);
      if (e) break;
      foram++;
    }
    setEnviando(false);
    if (fila.length && foram) {
      const enviadas = new Set(fila.slice(0, foram).map((f) => f.id));
      setFila((atual) => atual.filter((f) => !enviadas.has(f.id)));
      if (alvo && enviadas.has(alvo)) setAlvo(null);
    }
    // Varredura do chat: só limpa o campo se ele ainda tem o texto enviado (o que se digitou durante o envio fica);
    // o texto e a citação foram com a primeira
    if (foram) { setTexto((atual) => (atual.trim() === t ? "" : atual)); setCitando(null); }
    if (e) { setAviso(e); return; }
    limparFotos();
  }

  function aoTeclar(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Escape" && citando) { e.preventDefault(); cancelarCitacao(); return; }
    // D7: com teclado físico (o computador, mesmo com tela de toque), Enter envia; Shift+Enter quebra a linha
    if (enterEnvia({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing }, temTecladoFisico(window.matchMedia?.bind(window)))) { e.preventDefault(); void enviar(); }
  }

  function responder(m: ComentarioTela) {
    setCitando(m); setAviso(null);
    onCitar?.(m);
    campo.current?.focus();
  }
  function cancelarCitacao() {
    setCitando(null);
    onCitar?.(null);
  }

  // Ir até a original: rola até ela e a destaca por um instante; fora do que foi carregado, a tela carrega desde ela
  function irPara(m: ComentarioTela) {
    const c = m.respostaA;
    if (!c || c.indisponivel) return;
    if (mostrar(c)) return;
    if (carregarAte && c.id) { setIndo({ c, buscou: false }); void carregarAte(c.id).finally(() => setIndo((x) => (x && x.c === c ? { ...x, buscou: true } : x))); }
    else setAviso(MSG_CITADA_NAO_ENCONTRADA);
  }
  function mostrar(c: NonNullable<ComentarioTela["respostaA"]>): boolean {
    const alvo = acharCitada(mensagens, c);
    if (!alvo) return false;
    const k = chave(alvo);
    const el = [...(lista.current?.querySelectorAll<HTMLElement>("[data-mensagem]") ?? [])].find((x) => x.dataset.mensagem === k);
    el?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    setDestaque(k);
    return true;
  }
  useEffect(() => {
    if (!indo) return;
    if (mostrar(indo.c)) { setIndo(null); return; }
    if (indo.buscou) { setIndo(null); setAviso(MSG_CITADA_NAO_ENCONTRADA); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indo, mensagens]);
  useEffect(() => {
    if (!destaque) return;
    const t = setTimeout(() => setDestaque(null), DESTAQUE_MS);
    return () => clearTimeout(t);
  }, [destaque]);

  const bloqueio = somenteLeitura ?? (!podeEscrever ? semPermissao ?? "Sem permissão para escrever nesta conversa. Fale com o administrador." : null);
  // Responder só onde se escreve (OS cancelada ou sem permissão: só leitura)
  const aoResponder = bloqueio ? undefined : responder;
  const aoApagar = bloqueio || !onApagar ? undefined : async (m: ComentarioTela) => {
    if (!(await confirmar(CONFIRMAR_APAGAR))) return null;
    const e = await onApagar(m);
    // Estava respondendo a mensagem apagada: a citação sai da caixa de escrever
    if (!e && citando && chave(citando) === chave(m)) cancelarCitacao();
    return e;
  };

  return (
    <div className={cn("flex flex-col min-h-0", className)} data-conversa>
      {filtroOs && (
        <div className="flex items-center gap-2 border-b border-surface-border bg-white px-4 py-1.5" data-filtro-os={filtroOs.id ?? "sem-os"}>
          <span className="flex-1 min-w-0 truncate text-xs font-semibold text-ink" data-filtro-os-rotulo>{filtroOs.rotulo}</span>
          <button type="button" onClick={() => setFiltroOs(undefined)} aria-label="Ver a conversa inteira" title="Ver a conversa inteira" data-limpar-filtro-os
            className="shrink-0 rounded-full w-9 h-9 inline-flex items-center justify-center text-ink-muted hover:bg-surface-alt touch-target">
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>
      )}
      <div ref={lista} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pt-3 pb-4 bg-surface-page" data-mensagens
        onScroll={(e) => { const el = e.currentTarget; noFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        {carregando && !mensagens.length ? (
          <p className="flex justify-center py-8 text-ink-muted"><Loader2 className="w-5 h-5 animate-spin" aria-label="Carregando" /></p>
        ) : erro ? (
          <ErroAoCarregar compacto oque="a conversa" motivo={erro} onTentar={onTentarCarga ?? (() => window.location.reload())} />
        ) : filtroOs && !visiveis.length ? (
          <PrimeiraVez compacto frase={MSG_SEM_MENSAGENS_NA_OS} data-sem-mensagens-os />
        ) : !mensagens.length && !avisos?.length ? (semTextoVazio ? null :
          <PrimeiraVez compacto frase="Nenhuma mensagem." texto="A conversa é interna: o cliente não vê." data-sem-mensagens />
        ) : (
          // A28: um trecho por dia e OS; o título dele fica preso no topo ao rolar e o do trecho seguinte empurra o anterior
          // (cada título é `sticky` dentro do próprio trecho — nada fixo na tela: o iPhone não prende nada no rodapé)
          <ul className="space-y-1.5">
            {trechosDaConversa(intercalarAvisos(visiveis, filtroOs ? [] : avisos), visiveis, mostrarOs).map((t) => (
              <li key={t.chave} className="space-y-1.5" data-trecho>
                {/* Com o filtro ligado, a OS já está na faixa de cima: o título mostra só a data */}
                <TituloDoTrecho t={t} soData={!!filtroOs} abrirOs={abrirOs} podeAbrirOs={podeAbrirOs}
                  onFiltrar={mostrarOs ? filtrar : undefined} />
                <ul className="space-y-1.5">
                  {t.itens.map((item) => {
                    if (item.tipo === "aviso") {
                      const a = item.a;
                      return (
                        <li key={`aviso-${a.id}`} className="flex justify-center py-1" data-aviso-transferencia={a.id}>
                          <span className="max-w-[90%] text-center text-xs text-ink-muted bg-surface-alt border border-surface-border rounded-full px-3 py-1">
                            {a.texto} · {horaBR(a.criadoEm)}
                            {a.onAbrir && <> · <button type="button" onClick={a.onAbrir} className="font-semibold text-primary-700 hover:underline" data-abrir-destino>{a.rotuloAbrir ?? "Abrir"}</button></>}
                          </span>
                        </li>
                      );
                    }
                    const { m, i } = item;
                    const ant = visiveis[i - 1];
                    const mostrarAutor = mostraAutor(m, ant, { comEtiquetaOs: mostrarOs });
                    return (
                      <Balao key={m.clientId ?? m.id ?? i} m={m} mostrarAutor={mostrarAutor} onTentarDeNovo={onTentarDeNovo} recusa={recusa} onCancelar={onCancelar} rotuloEscritorio={rotuloEscritorio} onResponder={aoResponder} onIrParaCitada={irPara}
                        destacada={!!destaque && destaque === chave(m)}
                        equipamentos={m.os ? equipamentosDaOs?.(m.os.id)?.equipamentos : undefined} urlFotoEquipamento={urlFotoEquipamento}
                        onCorrigirEquipamento={bloqueio ? undefined : onCorrigirEquipamento} onRelatorio={bloqueio ? undefined : onRelatorio} onApagar={aoApagar}
                        onAmpliar={(x) => { const k = fotos.findIndex((f) => f.foto?.id === x.foto?.id); if (k >= 0) setAmpliar(k); }} />
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>

      {bloqueio ? (
        <p className="border-t border-surface-border bg-white px-4 py-3 text-sm text-ink-muted text-center" data-somente-leitura>{bloqueio}</p>
      ) : (
        <div className="border-t border-surface-border bg-white p-2 space-y-2" data-escrever>
          {acimaDoTexto}
          {aviso && <p className="text-xs text-atrasado px-1" role="alert" data-aviso-chat>{aviso}</p>}
          {citando && (
            <div className="flex items-center gap-2" data-citando>
              <Citacao c={citacaoDe(citando)} className="flex-1" />
              <button type="button" onClick={cancelarCitacao} aria-label="Cancelar a resposta" title="Cancelar a resposta" data-cancelar-citacao
                className="shrink-0 rounded-full w-9 h-9 inline-flex items-center justify-center text-ink-muted hover:bg-surface-alt touch-target">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          <FilaFotosChat fotos={fila} alvo={alvo} onAlvo={setAlvo} onTirar={tirarDaFila} />
          {fila.length > 0 && previa && opcoesEquip.length > 0 && (
            // A27: o chip do equipamento embaixo da foto (pela sala); com várias, de todas ou da foto escolhida
            <div className="flex items-center gap-2 px-1" data-equipamento-da-foto data-equipamento-do={daFoto && fila.length > 1 ? "foto" : "lote"}>
              {fila.length > 1 && (
                <span className="shrink-0 text-[11px] font-semibold text-ink-muted" data-alvo-equipamento>{daFoto ? `Foto ${fila.indexOf(daFoto) + 1}` : "Todas"}</span>
              )}
              <div className="flex-1 min-w-0">
                <ChipEquipamento key={daFoto && fila.length > 1 ? daFoto.id : "lote"} opcoes={opcoesEquip}
                  valor={previa.equipamentoId ?? (escolhaVista === null ? null : undefined)}
                  automatico={!!previa.origem && previa.origem !== "ESCOLHA"} dica={dicaDoEquipamento}
                  escolha={escolhaDoAlvo} onEscolha={escolherEquipamento}
                  sugestoes={sugestoesEquip} urlFoto={urlFotoEquipamento} resolverQr={resolverQr ? qrNoSeletor : undefined}
                  titulo={daFoto && fila.length > 1 ? `Equipamento da foto ${fila.indexOf(daFoto) + 1}` : fila.length > 1 ? "Equipamento das fotos" : "Equipamento da foto"} />
              </div>
              {daFoto && fila.length > 1 && (
                <button type="button" onClick={() => setAlvo(null)} className="shrink-0 text-xs font-semibold text-primary-700 touch-target px-1" data-voltar-lote>Todas</button>
              )}
            </div>
          )}
          {comentario ? (
            // Aba Comentários da OS, como no Field: o campo largo, "Comentar para", "Adicionar anexo" e "Responder"
            <div className="space-y-2" data-compositor-comentario>
              <textarea ref={campo} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={TEXTO_MAX} rows={3} placeholder="Digite aqui" aria-label="Mensagem" onKeyDown={aoTeclar}
                className="block w-full max-h-48 rounded-lg border border-surface-border px-3 py-2.5 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-primary-500/40" data-texto-mensagem />
              <div className="flex flex-wrap items-center gap-2">
                {comentario}
                <span className="ml-auto flex flex-wrap items-center gap-2">
                  <BotaoFotosChat rotulo="Adicionar anexo" vagas={vagasNaFila(fila.length)} preparando={preparando} desabilitado={enviando}
                    onArquivos={(a) => void adicionarArquivos(a)} onFotoDaCamera={fotoDaCamera} onAviso={setAviso} />
                  <button type="button" onClick={() => void enviar()} disabled={(!texto.trim() && !fila.length) || enviando || preparando} data-enviar-mensagem
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-acento px-4 text-sm font-semibold text-white disabled:opacity-40">
                    {enviando && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Responder
                  </button>
                </span>
              </div>
            </div>
          ) : (
          <div className="flex items-end gap-2">
            <BotaoFotosChat origem={origemFotos} vagas={vagasNaFila(fila.length)} preparando={preparando} desabilitado={enviando}
              onArquivos={(a) => void adicionarArquivos(a)} onFotoDaCamera={fotoDaCamera} onAviso={setAviso} />
            <textarea ref={campo} value={texto} onFocus={() => { noFim.current = true; setTimeout(irProFim, 350); }} onChange={(e) => setTexto(e.target.value)} maxLength={TEXTO_MAX} rows={1} placeholder={placeholder} aria-label="Mensagem"
              onKeyDown={aoTeclar}
              className="flex-1 min-w-0 max-h-32 rounded-2xl border border-surface-border px-3.5 py-2.5 text-[15px] resize-none placeholder:truncate placeholder:text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/40" data-texto-mensagem />
            {ditar?.(texto, (t) => setTexto(t.slice(0, TEXTO_MAX)))}
            <button type="button" onClick={() => void enviar()} disabled={(!texto.trim() && !fila.length) || enviando || preparando} aria-label="Enviar mensagem"
              className="shrink-0 rounded-full bg-primary-600 text-white w-11 h-11 inline-flex items-center justify-center disabled:opacity-40 touch-target" data-enviar-mensagem>
              {enviando ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            </button>
          </div>
          )}
        </div>
      )}
      {ampliar !== null && itensLightbox[ampliar] && <Lightbox itens={itensLightbox} indice={ampliar} onIndice={setAmpliar} onFechar={() => setAmpliar(null)} />}
    </div>
  );
}
