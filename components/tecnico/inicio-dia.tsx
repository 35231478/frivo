"use client";

/**
 * NOVA TELA INICIAL do app do técnico (Meu dia, direção A escolhida pelo Edione, 20/12). Antes tudo tinha o mesmo
 * peso e a tela parecia uma folha de papel; agora o técnico abre e sabe na hora o que fazer:
 *  - o topo diz só a data (pequena, cinza), "Hoje" e quantos serviços; a lista atualiza ao puxar a tela para baixo e
 *    o aviso aparece só sem internet, com a lista velha ou com gravação que não subiu;
 *  - o CARTÃO DE DESTAQUE (fundo na cor primária escura) é a OS de agora: a situação, a hora e o número, o tipo de
 *    serviço grande, a unidade, a barra dos equipamentos, o próximo equipamento (toque abre direto nele), "Continuar"
 *    (ou "Cheguei" antes de chegar) e a rota;
 *  - PARADO: as pausadas e as de dias anteriores (menos a que atravessou a meia-noite, que segue em destaque), com o motivo e desde quando, e "Retomar";
 *  - DEPOIS: as outras OS do dia, em cartões compactos (sem mais nada: "Nada mais agendado hoje");
 *  - o "+" na linha do "Hoje" abre a gaveta com "Nova OS", "Escanear etiqueta" e "Lançar despesa".
 * Movimento só com função e curto (150 a 250 ms), desligado com prefers-reduced-motion (app/globals.css, "inicio").
 * Sem gradiente, sem borda colorida na esquerda dos cartões, toques de 44 px ou mais.
 */
import { ROTULO_NO_APP } from "@/lib/visitas/confirmacao";
import { agoraMs, horaCertaDe } from "@/lib/tecnico/relogio";
import { MSG_FALTA_ASSINATURA } from "@/lib/os/aceite";
import { osJaComecou } from "@/lib/tecnico/assinatura-pendente";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, ClipboardPlus, CloudOff, Clock3, Pause, Plus, QrCode, Receipt, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { CAMADA } from "@/lib/ui/camadas";
import { toqueLeve } from "@/lib/haptico";
import { toast } from "@/components/ui/avisos";
import { useCamadaModal } from "@/components/ui/modal";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { CARTAO, TITULO_GRUPO } from "@/components/tecnico/grade";
import { BotaoRota, RotaSemEndereco } from "@/components/tecnico/rota";
import { RegistroAviso, RotuloCheguei, useAcoesDeChegada, useAgora } from "@/components/tecnico/aviso-cliente";
import { andamentoDoCartao, type DadosAndamento } from "@/components/tecnico/andamento";
import { useLiberarParaIniciar } from "@/components/tecnico/simultaneas";
import { LeitorQrDoDia, ROTULO_ESCANEAR } from "@/components/tecnico/qr-equipamento";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { NovaOs } from "@/components/tecnico/nova-os";
import { ModalDespesa, podeLancarDespesa } from "@/components/tecnico/despesas";
import { ComissoesDoDia, useTotaisComissao } from "@/components/tecnico/comissoes-do-dia";
import { DETALHE_GAVETA, ICONE_GAVETA, ITEM_GAVETA, ROTULO_GAVETA } from "@/components/tecnico/atalho-dia";
import { rotuloSync } from "@/components/tecnico/indicador-sync";
import { areaDeRolagem } from "@/components/tecnico/rolagem";
import { duracaoTexto } from "@/lib/tecnico/andamento";
import { listaAindaNaoSabe, situacaoDoCartao, type Guardado } from "@/lib/tecnico/chegada";
import { pausaDoCartao } from "@/lib/pausas/regras";
import { identidadeDaOs } from "@/lib/tecnico/linha-os";
import { dataLongaBR, linhaParado, listaVelha, localDoInicio, proximoEquipamento, textoNaoIniciadas, type SituacaoInicio } from "@/lib/tecnico/inicio-dia";
import { LocalDoCartao } from "@/components/tecnico/local-cartao";
import { LinhaDaAssumida } from "@/components/tecnico/visitas-da-equipe";
import type { VisitaDaEquipe } from "@/lib/tecnico/assumir-visita";
import { SEM_OS } from "@/lib/tecnico/despesas";
import { MSG_SEM_ESPACO } from "@/lib/tecnico/offline/armazenamento";
import type { EstadoSync } from "@/lib/tecnico/offline/motor";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { PrimeiraVez } from "@/components/ui/sem-dado";

/** Prioridades que merecem destaque no cartão (texto simples, sem cor de alerta) */
const PRIORIDADE: Record<string, string> = { ALTA: "Prioridade alta", URGENTE: "Urgente", CRITICO: "Crítica" };
const textoComentarios = (n: number) => (n === 1 ? "1 comentário novo" : `${n} comentários novos`);

/** O que vai junto do tipo no cartão, em texto simples (sem pílula nem cor de alerta; sem prazo nem "Atrasada") */
function extrasDoCartao(c: CartaoTela, comentariosNovos: number, op: { aguardando?: boolean; materiais?: boolean; /** A visita ainda não começou: mostra a resposta do cliente */ confirmacao?: boolean } = {}): { chave: string; texto: string; dados: Record<`data-${string}`, string | number> }[] {
  const x: { chave: string; texto: string; dados: Record<`data-${string}`, string | number> }[] = [];
  // "O que levar" ligado: quantos materiais previstos (a lista fica na OS)
  const materiais = op.materiais ? c.materiais?.length ?? 0 : 0;
  if (PRIORIDADE[c.prioridade]) x.push({ chave: "prioridade", texto: PRIORIDADE[c.prioridade], dados: { "data-prioridade": c.prioridade } });
  if (c.visita) x.push({ chave: "visita", texto: `Visita ${c.visita.numero} de ${c.visita.total}`, dados: { "data-visita": c.visita.numero } });
  if (op.confirmacao && c.confirmacao) x.push({ chave: "confirmacao", texto: ROTULO_NO_APP[c.confirmacao], dados: { "data-confirmacao-cartao": c.confirmacao } });
  if (materiais) x.push({ chave: "materiais", texto: materiais === 1 ? "1 material" : `${materiais} materiais`, dados: { "data-materiais-cartao": materiais } });
  if (op.aguardando && c.aguardandoPedido) x.push({ chave: "pedido", texto: "Aguardando pedido", dados: { "data-linha-aguardando-pedido": 1 } });
  if (comentariosNovos > 0) x.push({ chave: "coment", texto: textoComentarios(comentariosNovos), dados: { "data-cartao-comentarios": comentariosNovos } });
  return x;
}

/** Como a OS entra na tela inicial: a mesma leitura da linha (lista, cópia guardada no aparelho e fila) */

/** O que o app põe logo abaixo do "Hoje" (o atalho do checklist do veículo depois do "não vou usar"): o topo da tela
 *  continua sendo a data e o "Hoje", e o aviso vem em seguida */
export const DepoisDoTituloInicio = createContext<ReactNode>(null);
export const useDepoisDoTituloInicio = () => useContext(DepoisDoTituloInicio);

export function situacaoNoInicio(c: CartaoTela, fila: OperacaoFila[], op: { guardado?: Guardado | null; listaEm?: number | null }): SituacaoInicio {
  const { status } = situacaoDoCartao(c, fila, op);
  if (status === "CONCLUIDA" || status === "CANCELADA") return "encerrada";
  if (c.faltaCompletar && !pausaDoCartao(c.atividadeId, c.pausa, fila)) return "completar";
  if (status !== "EM_ANDAMENTO") return "a-fazer";
  // Encerrada como "não concluída" (ainda na fila) volta a Agendada (a regra das OS simultâneas)
  if (fila.some((o) => o.atividadeId === c.atividadeId && listaAindaNaoSabe(o, op.listaEm) && o.tipo === "naoConcluida")) return "a-fazer";
  return pausaDoCartao(c.atividadeId, c.pausa, fila) ? "pausada" : "andamento";
}

/* ───────── topo ───────── */

/** O topo da tela inicial: a data pequena em cinza, "Hoje" grande, a quantidade de serviços e o "+" (`acao`) à direita */
export function CabecalhoInicio({ contador, acao }: { contador: string | null; acao?: ReactNode }) {
  return (
    <header className="space-y-0.5" data-cabecalho-inicio>
      <p className="text-sm text-ink-muted" data-data-dia>{dataLongaBR()}</p>
      <div className="flex items-center gap-3">
        <h1 className="mr-auto text-3xl font-bold text-ink leading-tight">Hoje</h1>
        {contador && <p className="text-base font-semibold text-ink-muted tabular-nums whitespace-nowrap" data-resumo-dia>{contador}</p>}
        {acao}
      </div>
    </header>
  );
}

/* ───────── puxar para atualizar ───────── */

/** Quanto puxar (px, depois da resistência) para soltar e atualizar */
export const PUXAR_LIMITE = 64;
const PUXAR_MAX = 96;

/**
 * Puxar a tela para baixo, no topo da lista, atualiza (o lugar do antigo "Atualizado às / Atualizar"). Quem rola é a
 * área do app (components/tecnico/rolagem), sem o elástico do navegador: o gesto é lido aqui, no toque. Toque dentro
 * de uma camada aberta (gaveta, leitor, modal) não conta.
 */
export function usePuxarParaAtualizar(atualizar: () => Promise<void> | void) {
  const [puxado, setPuxado] = useState(0);
  const [atualizando, setAtualizando] = useState(false);
  const inicio = useRef<number | null>(null);
  const valor = useRef(0);
  const ocupado = useRef(false);
  const fn = useRef(atualizar);
  fn.current = atualizar;
  useEffect(() => {
    const area = areaDeRolagem();
    const alvo: HTMLElement | Window = area ?? window;
    const topo = () => (area ? area.scrollTop : window.scrollY) <= 0;
    const naCamada = (e: Event) => e.target instanceof Element && !!e.target.closest("[role=dialog],[data-modal],[data-scanner-qr]");
    const comeca = (e: Event) => {
      const t = (e as TouchEvent).touches;
      inicio.current = !ocupado.current && t?.length === 1 && topo() && !naCamada(e) ? t[0].clientY : null;
    };
    const move = (e: Event) => {
      if (inicio.current === null) return;
      const dy = (e as TouchEvent).touches[0].clientY - inicio.current;
      if (dy <= 0 || !topo()) { if (valor.current) { valor.current = 0; setPuxado(0); } return; }
      const v = Math.min(PUXAR_MAX, dy * 0.5);
      valor.current = v;
      setPuxado(v);
    };
    const solta = () => {
      const v = valor.current;
      inicio.current = null;
      valor.current = 0;
      setPuxado(0);
      if (v < PUXAR_LIMITE || ocupado.current) return;
      ocupado.current = true;
      setAtualizando(true);
      toqueLeve();
      void Promise.resolve(fn.current()).finally(() => { ocupado.current = false; setAtualizando(false); });
    };
    alvo.addEventListener("touchstart", comeca, { passive: true });
    alvo.addEventListener("touchmove", move, { passive: true });
    alvo.addEventListener("touchend", solta);
    alvo.addEventListener("touchcancel", solta);
    return () => {
      alvo.removeEventListener("touchstart", comeca);
      alvo.removeEventListener("touchmove", move);
      alvo.removeEventListener("touchend", solta);
      alvo.removeEventListener("touchcancel", solta);
    };
  }, []);
  return { puxado, atualizando };
}

/** O círculo que desce com o dedo e gira enquanto a lista atualiza (sem giro com prefers-reduced-motion) */
export function IndicadorPuxar({ puxado, atualizando }: { puxado: number; atualizando: boolean }) {
  const altura = atualizando ? 44 : Math.round(puxado * 0.6);
  const pronto = puxado >= PUXAR_LIMITE;
  return (
    <div className={cn("-mt-4 flex items-end justify-center overflow-hidden", !puxado && "transition-[height] duration-200 ease-out motion-reduce:transition-none")}
      style={{ height: altura }} data-puxar={atualizando ? "atualizando" : pronto ? "pronto" : puxado ? "puxando" : undefined} aria-hidden={!atualizando}>
      <span className={cn("mb-1.5 w-8 h-8 rounded-full bg-white border border-surface-border shadow-sm inline-flex items-center justify-center", pronto || atualizando ? "text-acento" : "text-ink-muted")}>
        <RefreshCw className={cn("w-4 h-4", atualizando && "animate-spin motion-reduce:animate-none")} style={atualizando ? undefined : { transform: `rotate(${Math.round(puxado * 3)}deg)` }} aria-hidden />
      </span>
      {atualizando && <span className="sr-only" role="status">Atualizando</span>}
    </div>
  );
}

/* ───────── aviso de conexão ───────── */

export interface ListaDoAparelho {
  baixadoEm: number | null; doAparelho: boolean; erro?: string; dados: unknown;
  /** A guardada está na tela e a nova ainda está vindo: ainda não se sabe se a lista está velha */ conferindo?: boolean;
}

const diaMes = (ms: number) => chaveDiaBR(new Date(ms)).split("-").slice(1).reverse().join("/");
const mesmoDia = (a: number, b: number) => chaveDiaBR(new Date(a)) === chaveDiaBR(new Date(b));
/** "às 10:45"; a lista de outro dia diz o dia: "em 22/12 às 18:02" */
const quandoFoi = (em: number, agora: number) => `${mesmoDia(em, agora) ? "" : `em ${diaMes(em)} `}às ${horaBR(em)}`;
/** "Lista das 10:45."; a de outro dia: "Lista de 22/12, 18:02." */
const listaDe = (em: number, agora: number) => (mesmoDia(em, agora) ? `Lista das ${horaBR(em)}.` : `Lista de ${diaMes(em)}, ${horaBR(em)}.`);

export type AvisoConexao = { causa: "sem-internet" | "nao-enviada" | "sessao" | "recusado" | "nao-atualizou" | "lista-velha"; texto: string; acao: "sincronizacao" | "tentar" | null };

/**
 * O aviso do topo, só quando importa: sem internet (com a hora da lista guardada), gravação que não subiu (vai à
 * Sincronização), a lista que não atualizou (o servidor não respondeu) ou que ficou velha (mais de 1 h). Fora disso,
 * nada: o "Atualizado às" saiu (puxar a tela atualiza).
 */
export function avisoDaConexao(e: Pick<EstadoSync, "situacao" | "pendentes" | "erros" | "recusaEnvio">, lista: ListaDoAparelho | null, agora: number = agoraMs()): AvisoConexao | null {
  const em = lista?.baixadoEm ? horaCertaDe(lista.baixadoEm) : null;
  if (e.situacao === "offline") {
    const fila = e.pendentes === 1 ? "1 gravação" : `${e.pendentes} gravações`;
    return { causa: "sem-internet", texto: `Sem sinal.${em && lista?.dados ? ` Lista guardada ${quandoFoi(em, agora)}.` : ""}${e.pendentes ? ` ${fila} no celular, sobe quando voltar.` : ""}`, acao: null };
  }
  if (e.situacao === "erro" || e.situacao === "sessao" || e.situacao === "recusado") {
    const r = rotuloSync(e as EstadoSync);
    const texto = e.situacao === "erro" ? `${r.texto}.` : `${r.texto}. ${r.detalhe}.`;
    return { causa: e.situacao === "erro" ? "nao-enviada" : e.situacao, texto, acao: "sincronizacao" };
  }
  if (!lista?.dados || !em || lista.conferindo) return null;
  if (lista.doAparelho) return { causa: "nao-atualizou", texto: `Não foi possível atualizar. ${listaDe(em, agora)}`, acao: "tentar" };
  if (listaVelha(em, agora)) return { causa: "lista-velha", texto: listaDe(em, agora), acao: "tentar" };
  return null;
}

export function AvisoConexaoInicio({ lista, onTentar, atualizando }: { lista: ListaDoAparelho | null; onTentar: () => void; atualizando: boolean }) {
  const { estado } = useTecnico();
  const agora = useAgora();
  const a = avisoDaConexao(estado, lista, agora);
  if (!a) return null;
  const Icone = a.causa === "sem-internet" ? CloudOff : a.acao === "sincronizacao" ? AlertTriangle : Clock3;
  return (
    <div role="status" className="flex items-center gap-2 rounded-card border border-surface-border bg-surface-alt pl-3 pr-1 py-1 min-h-[48px] text-sm text-ink"
      data-aviso-conexao={a.causa} data-origem={lista?.doAparelho && lista.baixadoEm ? "aparelho" : undefined}>
      <Icone className={cn("w-4 h-4 shrink-0", a.acao === "sincronizacao" ? "text-atrasado-texto" : "text-ink-muted")} aria-hidden />
      <p className="min-w-0 flex-1 leading-snug">{a.texto}</p>
      {a.acao === "sincronizacao" && (
        <button type="button" onClick={() => irPara({ ver: "perfil", sec: "sincronizacao" })} className="shrink-0 px-3 text-sm font-semibold text-primary-700 touch-target" data-ver-sincronizacao>Ver</button>
      )}
      {a.acao === "tentar" && (
        <button type="button" onClick={onTentar} disabled={atualizando} className="shrink-0 inline-flex items-center gap-1 px-3 text-sm font-semibold text-primary-700 disabled:opacity-60 touch-target" data-atualizar-lista>
          <RefreshCw className={cn("w-4 h-4", atualizando && "animate-spin motion-reduce:animate-none")} aria-hidden /> Atualizar
        </button>
      )}
    </div>
  );
}

/* ───────── cartão de destaque ───────── */

/**
 * A OS de agora (em andamento; sem nenhuma, a próxima do dia), em destaque. O botão grande: "Continuar" depois de
 * chegar; antes, "Cheguei" (P-17: com outra OS em andamento, a seguinte fica sem o "Cheguei" e o botão abre a OS).
 */
export function CartaoDestaque({ c, fila, guardado, listaEm, emAndamento, outraEmAndamento, comentariosNovos = 0, andamento, deOutroDia = false, assumida }: {
  c: CartaoTela; fila: OperacaoFila[]; guardado?: Guardado | null; listaEm?: number | null;
  emAndamento: boolean; outraEmAndamento: boolean; comentariosNovos?: number; andamento?: DadosAndamento | null;
  /** A visita que atravessou a meia-noite: a hora sai com o dia ("31/12 23:00") */ deOutroDia?: boolean;
  /** Assumida de um colega: o "Desfazer" embaixo do cartão, até ele começar */ assumida?: VisitaDaEquipe;
}) {
  const { config } = useTecnico();
  const agora = useAgora();
  const { status, avisos, estado, entra, aCaminho, chegou } = situacaoDoCartao(c, fila, { guardado, listaEm, agora });
  const { chegar, aCaminho: aCaminhoAgora, tocando, futuro, podeRegistrar } = useAcoesDeChegada(c, undefined, osJaComecou(status, avisos));
  const verDados = config.exibirDadosCliente;
  const id = identidadeDaOs(c, { verDados });
  const onde = localDoInicio(c, verDados);
  const rota = verDados ? c.rota : null;
  // Sem endereço no cadastro (não é a privacidade): a rota fica no lugar, apagada, com o porquê embaixo do local
  const semEndereco = verDados && !c.rota && !!c.cliente;
  const eq = guardado?.equipamentos;
  const total = eq?.total ?? c.equipamentos;
  const proximo = entra ? proximoEquipamento(guardado?.listaEquipamentos) : null;
  const esquecida = emAndamento ? andamentoDoCartao(c, fila, andamento, agora) : null;
  const chip = emAndamento ? "Em andamento" : estado === "a-caminho" ? "A caminho" : estado === "chegou" ? "No local" : "Próxima";
  const podeChegar = !entra && !futuro && !outraEmAndamento && podeRegistrar;
  const registro = estado === "chegou" && chegou ? { evento: "CHEGOU" as const, aviso: chegou } : estado === "a-caminho" && aCaminho ? { evento: "A_CAMINHO" as const, aviso: aCaminho } : null;
  const abrir = () => irPara({ ver: "os", a: c.atividadeId });
  const extras = extrasDoCartao(c, comentariosNovos, { materiais: config.oQueLevar, confirmacao: !emAndamento });
  const pct = eq && eq.total ? Math.round((eq.resolvidos / eq.total) * 100) : 0;
  const BOTAO = "toque-inicio flex-1 min-h-[52px] rounded-card bg-white text-primary-800 text-base font-bold active:bg-primary-50 disabled:opacity-60 touch-target";
  return (
    <div className="space-y-2">
      <section className="anim-inicio-entra rounded-card bg-primary-800 text-white p-4 space-y-3" aria-label={`${chip}: ${id.tipo}`}
        data-destaque={c.atividadeId} data-cartao={c.atividadeId} data-estado={estado} data-proxima={(!emAndamento && !outraEmAndamento) || undefined}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold" data-chip-destaque={emAndamento ? "andamento" : estado}>
            <span className={cn("w-2 h-2 rounded-full", emAndamento ? "bg-success-300" : "bg-white/70")} aria-hidden />
            {chip}
            {esquecida?.alerta && <>{" "}<span className="font-normal text-white/85" data-tempo-andamento={`há ${duracaoTexto(esquecida.minutos)}`}>há {duracaoTexto(esquecida.minutos)}</span></>}
          </span>
          <span className="text-sm text-white/85 tabular-nums">
            <span data-hora>{deOutroDia && c.dia ? `${c.dia.slice(8, 10)}/${c.dia.slice(5, 7)} ` : ""}{c.hora ?? "Sem hora"}</span> · <span data-os-linha>{c.osNumero}</span>
          </span>
        </div>

        <button type="button" onClick={abrir} className="block w-full text-left rounded-lg active:bg-white/10 touch-target" data-corpo-cartao>
          <h2 className="text-2xl font-bold leading-tight break-words" data-tipo-os-texto>{id.tipo}</h2>
          {/* Para onde ele vai: o cliente; a unidade quando ajuda; a cidade menor, ao lado */}
          <LocalDoCartao onde={onde} destaque />
          {semEndereco && <p className="mt-1 text-sm text-white/75" data-aviso-sem-endereco>Sem endereço no cadastro</p>}
          {extras.length > 0 && (
            <p className="mt-1 flex flex-wrap gap-x-3 text-sm font-semibold text-white/85" data-extras-destaque>
              {extras.map((x) => <span key={x.chave} {...x.dados}>{x.texto}</span>)}
            </p>
          )}
        </button>

        {total > 0 && (
          <div data-equipamentos-destaque={eq ? `${eq.resolvidos}/${eq.total}` : total}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-white/85">Equipamentos</span>
              <span className="font-semibold tabular-nums">{eq ? `${eq.resolvidos} de ${eq.total}` : total}</span>
            </div>
            {eq && (
              <div className="mt-1.5 h-1.5 rounded-full bg-white/20 overflow-hidden" role="progressbar" aria-label="Equipamentos resolvidos" aria-valuemin={0} aria-valuemax={eq.total} aria-valuenow={eq.resolvidos}>
                <div className="h-full rounded-full bg-white transition-[width] duration-200 ease-out motion-reduce:transition-none" style={{ width: `${pct}%` }} />
              </div>
            )}
          </div>
        )}

        {proximo ? (
          <button type="button" onClick={() => { toqueLeve(); irPara({ ver: "os", a: c.atividadeId, e: proximo.id }); }}
            className="toque-inicio w-full min-h-[56px] rounded-card bg-white/10 px-3 py-2 flex items-center gap-2 text-left active:bg-white/20 touch-target" data-proximo-equip={proximo.id}>
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-white/75">Próximo</span>
              <span className="block font-semibold leading-snug break-words">{proximo.sala}{proximo.curto ? ` · ${proximo.curto}` : ""}</span>
            </span>
            <ChevronRight className="w-5 h-5 shrink-0 text-white/75" aria-hidden />
          </button>
        ) : entra && eq && eq.total > 0 && eq.resolvidos >= eq.total ? (
          <p className="text-sm text-white/85" data-equipamentos-prontos>Equipamentos resolvidos. Falta concluir a OS.</p>
        ) : null}

        {podeChegar && c.aguardandoPedido && (
          <p className="text-sm font-semibold text-white" data-cartao-aguardando-pedido>
            Aguardando pedido do cliente: o escritório precisa informar o pedido antes do início.
          </p>
        )}

        <div className="space-y-1" data-acoes-cartao>
        {/* A rota à esquerda: o botão largo fica à direita, ao alcance do polegar */}
        <div className="flex gap-2">
          {rota ? <BotaoRota rota={rota} icone className="toque-inicio w-[52px] h-[52px] rounded-card bg-white/15 text-white active:bg-white/25" />
            : semEndereco && <RotaSemEndereco icone className="w-[52px] h-[52px] rounded-card bg-white/10 text-white/50" />}
          {entra ? (
            <button type="button" onClick={() => { toqueLeve(); abrir(); }} className={BOTAO} data-continuar>Continuar</button>
          ) : podeChegar ? (
            <button type="button" onClick={chegar} disabled={!!tocando} className={BOTAO} data-aviso="CHEGOU" data-cheguei><RotuloCheguei registrando={tocando === "CHEGOU"} /></button>
          ) : (
            <button type="button" onClick={abrir} className={BOTAO} data-abrir-os>Abrir OS</button>
          )}
        </div>
        {podeChegar && estado === "antes" && config.avisarCliente && (
          <button type="button" onClick={aCaminhoAgora} disabled={!!tocando} data-aviso="A_CAMINHO"
            className="w-full min-h-[44px] text-sm font-semibold text-white/90 active:text-white disabled:opacity-60 touch-target">
            Avisar que estou a caminho
          </button>
        )}
        </div>
      </section>
      {registro && <RegistroAviso evento={registro.evento} aviso={registro.aviso} agora={agora} linha className="px-1" />}
      {assumida && estado === "antes" && <LinhaDaAssumida v={assumida} className="pl-1" />}
    </div>
  );
}

/* ───────── parado ───────── */

/**
 * A OS pausada ou de outro dia, compacta: o ícone de pausa, o tipo, a unidade, o motivo e desde quando ("Pausada por
 * chuva · desde 06/12") e "Retomar" (grava a retomada, como o botão da OS, e abre a OS). Sem prazo nem "Atrasada".
 */
export function CartaoParado({ c, fila, guardado, listaEm, comentariosNovos = 0 }: {
  c: CartaoTela; fila: OperacaoFila[]; guardado?: Guardado | null; listaEm?: number | null; comentariosNovos?: number;
}) {
  const { config, usuario, motor } = useTecnico();
  const agora = useAgora();
  const liberar = useLiberarParaIniciar();
  const [retomando, setRetomando] = useState(false);
  const { status, estado } = situacaoDoCartao(c, fila, { guardado, listaEm, agora });
  const pausa = status === "EM_ANDAMENTO" ? pausaDoCartao(c.atividadeId, c.pausa, fila) : null;
  const linha = linhaParado({ pausa, iniciadaEm: c.iniciadaEm, dia: c.dia }, !!pausa, agora);
  const id = identidadeDaOs(c, { verDados: config.exibirDadosCliente });
  const onde = localDoInicio(c, config.exibirDadosCliente);
  const podeRetomar = !!pausa && usuario.podeGravar && !!motor;
  const abrir = () => irPara({ ver: "os", a: c.atividadeId });
  async function retomar() {
    if (!pausa || !motor || retomando) return;
    setRetomando(true);
    try {
      // OS simultâneas: retomar é voltar a ocupar o técnico (a regra da empresa confere antes), como na OS
      if (!(await liberar(c.atividadeId))) return;
      await motor.registrar([{ tipo: "retomar", atividadeId: c.atividadeId, dados: { pausaClientId: pausa.clientId } }]);
      toqueLeve();
      toast("Atividade retomada.");
      abrir();
    } catch { toast(MSG_SEM_ESPACO, "erro"); }
    finally { setRetomando(false); }
  }
  return (
    <li className={cn(CARTAO, "anim-inicio-entra flex items-center gap-1 pr-1")} data-cartao={c.atividadeId} data-estado={estado} data-parado={pausa ? "pausada" : "andamento"}>
      <button type="button" onClick={abrir} className="toque-inicio min-w-0 flex-1 flex items-start gap-3 pl-3 py-3 text-left rounded-card active:bg-surface-alt touch-target" data-corpo-cartao>
        <span className={cn("mt-0.5 w-10 h-10 shrink-0 rounded-full inline-flex items-center justify-center", pausa ? "bg-atencao-claro text-atencao" : "bg-surface-alt text-ink-muted")} aria-hidden>
          {pausa ? <Pause className="w-5 h-5" fill="currentColor" /> : <Clock3 className="w-5 h-5" />}
        </span>
        <span className="min-w-0 flex-1 leading-snug">
          <span className="block font-semibold text-ink break-words" data-tipo-os-texto>{id.tipo}</span>
          <LocalDoCartao onde={onde} />
          {/* 23/12 (um dia inteiro): o número, como nos outros cartões: duas OS do mesmo tipo e cliente ficavam iguais */}
          <span className="block text-xs text-ink-subtle whitespace-nowrap" data-os-linha>{c.osNumero}</span>
          <span className={cn("line-clamp-4 text-sm font-semibold", pausa ? "text-atencao-texto" : "text-ink-muted")} data-linha-parado data-pausa-linha={pausa?.motivo}>{linha.texto}</span>
          {comentariosNovos > 0 && <span className="block text-sm font-semibold text-ink" data-cartao-comentarios={comentariosNovos}>{textoComentarios(comentariosNovos)}</span>}
        </span>
      </button>
      <span className="shrink-0" data-acoes-cartao>
      {podeRetomar ? (
        <button type="button" onClick={() => void retomar()} disabled={retomando} className="toque-inicio shrink-0 min-h-[44px] px-3 rounded-lg text-sm font-bold text-primary-700 active:bg-primary-50 disabled:opacity-60 touch-target" data-retomar-dia>
          Retomar
        </button>
      ) : (
        <button type="button" onClick={abrir} className="toque-inicio shrink-0 min-h-[44px] px-3 rounded-lg text-sm font-bold text-primary-700 active:bg-primary-50 touch-target" data-abrir-parado>
          Abrir
        </button>
      )}
      </span>
    </li>
  );
}

/* ───────── depois e concluídas ───────── */

/** A OS que vem depois (ou já encerrada), compacta: a hora, o tipo e a unidade; tocar abre a OS */
export function CartaoCompacto({ c, fila, guardado, listaEm, comentariosNovos = 0, assumida }: {
  c: CartaoTela; fila: OperacaoFila[]; guardado?: Guardado | null; listaEm?: number | null; comentariosNovos?: number;
  /** Assumida de um colega: de quem veio e o "Desfazer", no mesmo cartão, até começar */ assumida?: VisitaDaEquipe;
}) {
  const { config } = useTecnico();
  const agora = useAgora();
  const { estado } = situacaoDoCartao(c, fila, { guardado, listaEm, agora });
  const id = identidadeDaOs(c, { verDados: config.exibirDadosCliente });
  const onde = localDoInicio(c, config.exibirDadosCliente);
  const encerrada = estado === "concluida" || estado === "cancelada";
  const completar = !encerrada && !!c.faltaCompletar;
  const rotulo = estado === "concluida" ? "Concluída" : estado === "cancelada" ? "Cancelada" : completar ? "Serviço já feito" : estado === "em-andamento" ? "Em andamento"
    : estado === "a-caminho" ? "A caminho" : estado === "chegou" ? "No local" : null;
  const extras = encerrada ? [] : extrasDoCartao(c, comentariosNovos, { aguardando: estado === "antes" || estado === "a-caminho", materiais: config.oQueLevar, confirmacao: estado !== "em-andamento" });
  return (
    <li className={cn(CARTAO, "anim-inicio-entra")} data-cartao={c.atividadeId} data-estado={estado}>
      <button type="button" onClick={() => irPara({ ver: "os", a: c.atividadeId })} data-corpo-cartao
        className="toque-inicio w-full min-h-[60px] rounded-card flex items-center gap-3 pl-4 pr-2 py-3 text-left active:bg-surface-alt touch-target">
        <span className={cn("w-[4.5rem] shrink-0 tabular-nums leading-tight", encerrada ? "text-ink-muted" : "text-ink")}>
          <span className={cn("block font-bold", c.hora ? "text-base" : "text-xs")} data-hora>{c.hora ?? "Sem hora"}</span>
          {completar && c.dia && c.dia !== chaveDiaBR(new Date(agora)) && <span className="block text-xs text-ink-muted" data-dia-linha>{c.dia.split("-").slice(1).reverse().join("/")}</span>}
          <span className="block text-xs text-ink-subtle whitespace-nowrap" data-os-linha>{c.osNumero}</span>
        </span>
        <span className="min-w-0 flex-1 leading-snug">
          <span className={cn("block font-semibold break-words", encerrada ? "text-ink-muted" : "text-ink")} data-tipo-os-texto>{id.tipo}</span>
          <LocalDoCartao onde={onde} />
          {(rotulo || extras.length > 0) && (
            <span className="flex flex-wrap gap-x-3 text-sm text-ink-muted" data-estado-linha>
              {rotulo && <span data-status={estado}>{rotulo}</span>}
              {/* O app fechado entre o Concluir e a assinatura: sem o aviso, a falta só aparecia no escritório */}
              {estado === "concluida" && guardado?.faltaAssinatura && <span className="font-semibold text-ink" data-falta-assinatura>{MSG_FALTA_ASSINATURA}</span>}
              {extras.map((x) => <span key={x.chave} className="font-semibold text-ink" {...x.dados}>{x.texto}</span>)}
            </span>
          )}
        </span>
        <ChevronRight className="w-5 h-5 shrink-0 text-ink-subtle" aria-hidden />
      </button>
      {assumida && estado === "antes" && <LinhaDaAssumida v={assumida} className="ml-4 pl-[5.25rem] pr-1 -mt-2" />}
    </li>
  );
}

/** Sem mais nada depois: "Nada mais agendado hoje" e "Ver agenda" (o dia vazio, num cartão) */
export function NadaMaisHoje({ vazio, naoDesceu }: { vazio: boolean; /** A lista guardada é de outro dia: os serviços de hoje não estão no celular */ naoDesceu?: boolean }) {
  // Dia vazio: um cartão com o aviso e o "Ver agenda" ao lado. Depois dos cartões: a linha discreta, com o "Ver agenda"
  // embaixo (como no desenho)
  if (vazio) return (
    <div className={CARTAO} data-nada-mais data-dia-vazio data-nao-desceu={naoDesceu || undefined}>
      <PrimeiraVez compacto frase={naoDesceu ? "Serviços de hoje não baixados." : "Nada agendado hoje."}
        acao={<button type="button" onClick={() => irPara({ ver: "agenda" })} className="px-3 text-sm font-semibold text-primary-700 touch-target" data-ver-agenda>Ver agenda</button>} />
    </div>
  );
  return (
    <div className="flex flex-col items-start px-1 pt-1" data-nada-mais data-nao-desceu={naoDesceu || undefined}>
      <p className="text-sm text-ink-muted">{naoDesceu ? "Serviços de hoje não baixados. Abrir o app com internet." : "Nada mais agendado hoje"}</p>
      <button type="button" onClick={() => irPara({ ver: "agenda" })} className="min-h-[44px] text-sm font-semibold text-primary-700 touch-target" data-ver-agenda>Ver agenda</button>
    </div>
  );
}

/**
 * 24/12: a OS que ninguém iniciou, numa linha discreta no fim do dia. Uma só: tocar abre a OS. Mais de uma: a linha abre
 * a lista ali mesmo (funciona sem sinal).
 */
export function NaoIniciadas({ lista, hoje, children }: { lista: CartaoTela[]; hoje: string; children: ReactNode }) {
  const [aberta, setAberta] = useState(false);
  const texto = textoNaoIniciadas(lista, hoje);
  if (!texto) return null;
  const uma = lista.length === 1;
  return (
    <section className="space-y-2" data-nao-iniciadas={lista.length}>
      <button type="button" onClick={() => (uma ? irPara({ ver: "os", a: lista[0].atividadeId }) : setAberta((v) => !v))} aria-expanded={uma ? undefined : aberta}
        className="w-full min-h-[44px] px-1 flex items-center gap-2 text-left text-sm text-ink-muted active:text-ink touch-target" data-linha-nao-iniciadas>
        <span className="min-w-0 flex-1">{texto}</span>
        {uma ? <ChevronRight className="w-4 h-4 shrink-0 text-ink-subtle" aria-hidden />
          : <ChevronDown className={cn("w-4 h-4 shrink-0", aberta && "rotate-180")} aria-hidden />}
      </button>
      {!uma && aberta && <ul className="space-y-2">{children}</ul>}
    </section>
  );
}

/** Uma seção da tela inicial ("Parado", "Depois", "Concluídas"): o título discreto e os cartões */
export function SecaoInicio({ titulo, children, ...dados }: { titulo: string; children: React.ReactNode } & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <section className="space-y-2" {...dados}>
      <h2 className={TITULO_GRUPO}>{titulo}</h2>
      <ul className="space-y-2">{children}</ul>
    </section>
  );
}

/* ───────── carregando ───────── */

/** O carregamento no formato dos cartões (o destaque e dois compactos), sem pulsar com prefers-reduced-motion */
export function EsqueletoInicio() {
  const PULSO = "animate-pulse motion-reduce:animate-none";
  return (
    <div className="space-y-3" data-carregando aria-busy="true" aria-label="Carregando o seu dia">
      <div className={cn("rounded-card bg-primary-100 p-4 space-y-3", PULSO)}>
        <div className="h-5 w-28 rounded-full bg-white/60" />
        <div className="h-7 w-3/4 rounded bg-white/60" />
        <div className="h-4 w-1/2 rounded bg-white/60" />
        <div className="h-1.5 w-full rounded-full bg-white/60" />
        <div className="h-[52px] w-full rounded-card bg-white/60" />
      </div>
      {[0, 1].map((i) => (
        <div key={i} className={cn(CARTAO, "h-[68px] flex items-center gap-3 px-4", PULSO)}>
          <div className="h-5 w-10 rounded bg-surface-linha" />
          <div className="flex-1 space-y-2"><div className="h-4 w-2/3 rounded bg-surface-linha" /><div className="h-3 w-1/2 rounded bg-surface-linha" /></div>
        </div>
      ))}
    </div>
  );
}

/* ───────── o "+" e a gaveta ───────── */

type Atalho = "nova-os" | "qr" | "despesa";

/**
 * O botão "+" na linha do "Hoje" (decisão do Edione, 23/12: flutuando no canto de baixo, cobria botões): abre a gaveta com
 * "Escanear etiqueta" e "Lançar despesa" (e as comissões, na empresa que paga). Cada um some com a opção desligada;
 * sem nenhum, o "+" não aparece.
 */
/**
 * O nome do "+" para o leitor de tela: só o que a gaveta tem (segunda rodada, 22/12: quem só consulta OS ouvia
 * "lançar despesa" e a gaveta não tinha o lançamento).
 */
export function rotuloBotaoMais(o: { novaOs?: boolean; qr: boolean; despesa: boolean; comissoes: boolean }): string {
  const partes = [o.novaOs && "nova OS", o.qr && "escanear etiqueta", o.despesa && "lançar despesa", o.comissoes && "ver comissões"].filter(Boolean) as string[];
  const frase = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} ou ${partes[partes.length - 1]}` : partes[0] ?? "atalhos";
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}

export function BotaoMais({ atividadeIds }: { atividadeIds: string[] }) {
  const { config, usuario } = useTecnico();
  const { pode } = usePermissoes();
  const comissao = useTotaisComissao();
  const [aberta, setAberta] = useState(false);
  const [atalho, setAtalho] = useState<Atalho | null>(null);
  const qr = usuario.qrcodes !== false;
  const despesa = podeLancarDespesa(config, usuario, false);
  // Decisão de 22/12: o técnico cria OS pelo app (Ordens › Criar). A busca é pelo nome do cliente: empresa que não mostra
  // os dados do cliente no app não oferece
  const novaOs = pode("ordens", "criar") && config.exibirDadosCliente;
  const fechar = useCallback(() => setAberta(false), []);
  if (!novaOs && !qr && !despesa && !comissao?.ativo) return null;
  return (
    <>
      <button type="button" onClick={() => { toqueLeve(); setAberta(true); }} aria-label={rotuloBotaoMais({ novaOs, qr, despesa, comissoes: !!comissao?.ativo })} aria-haspopup="dialog" aria-expanded={aberta} data-botao-mais
        className="toque-inicio shrink-0 w-12 h-12 rounded-full bg-primary-800 text-white inline-flex items-center justify-center active:bg-primary-900">
        <Plus className="w-6 h-6" aria-hidden />
      </button>
      {aberta && <GavetaMais novaOs={novaOs} qr={qr} despesa={despesa} onFechar={fechar} onEscolher={(a) => { setAberta(false); setAtalho(a); }} />}
      {atalho === "nova-os" && <NovaOs onFechar={() => setAtalho(null)} />}
      {atalho === "qr" && <LeitorQrDoDia atividadeIds={atividadeIds} onFechar={() => setAtalho(null)} />}
      {atalho === "despesa" && <ModalDespesa onFechar={() => setAtalho(null)} />}
    </>
  );
}

function GavetaMais({ novaOs, qr, despesa, onFechar, onEscolher }: { novaOs: boolean; qr: boolean; despesa: boolean; onFechar: () => void; onEscolher: (a: Atalho) => void }) {
  const painel = useRef<HTMLDivElement>(null);
  // A camada do modal: o voltar do aparelho e o Esc fecham só a gaveta, e o foco fica nela
  useCamadaModal(true, onFechar, painel);
  return (
    <div className={cn("fixed inset-0 flex items-end justify-center", CAMADA.modal)} role="dialog" aria-modal="true" aria-label="Atalhos" data-gaveta-mais>
      <div className="anim-inicio-fundo absolute inset-0 bg-ink/40" onClick={onFechar} />
      <div ref={painel} tabIndex={-1} className="anim-inicio-sobe relative w-full max-w-md rounded-t-2xl bg-white px-3 pt-2 shadow-elevated focus:outline-none"
        style={{ paddingBottom: "calc(var(--area-segura-baixo, 0px) + 1rem)" }}>
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-surface-border" aria-hidden />
        {novaOs && (
          <button type="button" onClick={() => onEscolher("nova-os")} className={ITEM_GAVETA} data-nova-os>
            <span className={ICONE_GAVETA}><ClipboardPlus className="w-5 h-5" aria-hidden /></span>
            <span className="min-w-0 flex-1"><span className={ROTULO_GAVETA}>Nova OS</span><span className={DETALHE_GAVETA}>Abre um atendimento agora</span></span>
          </button>
        )}
        {qr && (
          <button type="button" onClick={() => onEscolher("qr")} className={ITEM_GAVETA} data-ler-qr-dia>
            <span className={ICONE_GAVETA}><QrCode className="w-5 h-5" aria-hidden /></span>
            <span className="min-w-0 flex-1"><span className={ROTULO_GAVETA}>{ROTULO_ESCANEAR}</span><span className={DETALHE_GAVETA}>Abre o equipamento pelo QR</span></span>
          </button>
        )}
        {despesa && (
          <button type="button" onClick={() => onEscolher("despesa")} className={ITEM_GAVETA} data-lancar-despesa={SEM_OS}>
            <span className={ICONE_GAVETA}><Receipt className="w-5 h-5" aria-hidden /></span>
            <span className="min-w-0 flex-1"><span className={ROTULO_GAVETA}>Lançar despesa</span><span className={DETALHE_GAVETA}>Combustível, pedágio, refeição</span></span>
          </button>
        )}
        <ComissoesDoDia aoAbrir={onFechar} />
      </div>
    </div>
  );
}
