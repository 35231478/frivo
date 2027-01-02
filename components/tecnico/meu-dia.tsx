"use client";

import { ROTULO_NO_APP } from "@/lib/visitas/confirmacao";
import { agoraMs, horaCertaDe } from "@/lib/tecnico/relogio";
import { JaFeitosPorConferir } from "@/components/os/ja-feita/por-conferir";
import { MSG_ASSINATURA_NO_CAMPO, osJaComecou } from "@/lib/tecnico/assinatura-pendente";
import { AvisoGravacoesDeOutros, AvisoOutroAparelho, FaixasSaiuDoDia } from "@/components/tecnico/saiu-do-dia";
import { URL_AGENDA, prepararProximosDias } from "@/lib/tecnico/dia-sem-sinal";
import { baixarMeuDia, type SaidaDoDia } from "@/lib/tecnico/saiu-do-dia";
import { ESPERA_DA_PRIMEIRA_MS, anotarDiaGuardado, primeiraListaDoDia } from "@/lib/tecnico/dia-adiantado";
import { pausaDoCartao } from "@/lib/pausas/regras";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { ouvirPushNaAba } from "@/lib/chat/novidades-cliente";
import { cn } from "@/lib/utils";
import { HREF_EU_ATENDO } from "@/lib/implantacao/primeiros-passos";
import { irPara, useRestaurarRolagem, useTecnico } from "@/components/tecnico/contexto";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { ROTULO_FALTA_COMPLETAR, dataCurtaDaChave, estadoDaLinha, identidadeDaOs, progressoDoDia, textoPrazoApp } from "@/lib/tecnico/linha-os";
import { VisitasDaEquipe } from "@/components/tecnico/visitas-da-equipe";
import { devolvidaAqui, pedidoDaVisita, type VisitaDaEquipe } from "@/lib/tecnico/assumir-visita";
import { OQueLevarDoDia } from "@/components/tecnico/o-que-levar";
import { PerguntarDoDia } from "@/components/tecnico/perguntar";
import { RotuloCheguei, useAcoesDeChegada, useAgora } from "@/components/tecnico/aviso-cliente";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";
import { CATALOGO_RECENTE_MS, RETRATO_RECENTE_MS, type MotorSync } from "@/lib/tecnico/offline/motor";
import { guardadoDoRetrato, listaAindaNaoSabe, situacaoDoCartao, visitaEncerradaAqui, type Guardado } from "@/lib/tecnico/chegada";
import { AvisosDoDia, type DadosAndamento } from "@/components/tecnico/andamento";
import { useComentariosNovos } from "@/components/tecnico/comentarios";
import { BARRA_DIVIDIDA, CARTAO, TITULO_GRUPO } from "@/components/tecnico/grade";
import {
  blocosDaAgenda, chaveDoTrecho, diasAnteriores, diasDaAgenda, faixaDaSemana, inicioDaSemana, juntarDiasAgenda, proximoDesde, rotuloDaSemana, rotuloDoPeriodo,
  somarDias, urlDoTrecho, type TrechoAgenda,
} from "@/lib/tecnico/agenda";
import { Dica } from "@/components/ui/dica";
import { chaveDiaBR, diaCivilDeChave, diasAteDiaCivil, horaBR } from "@/lib/fuso";
import { prazoParaOTecnico } from "@/lib/os/prazo-execucao";
import { EVENTO_DIA_GUARDADO } from "@/lib/tecnico/chegada-gps";
import { FotosVeiculoDoDia } from "@/components/tecnico/fotos-veiculo-app";
import type { PedidoFotosApp } from "@/lib/veiculos/pedido-fotos";
import { atravessouMeiaNoite, contadorServicos, gruposDoInicio, localDoInicio } from "@/lib/tecnico/inicio-dia";
import { LocalDoCartao } from "@/components/tecnico/local-cartao";
import {
  AvisoConexaoInicio, BotaoMais, CabecalhoInicio, useDepoisDoTituloInicio, CartaoCompacto, CartaoDestaque, CartaoParado, EsqueletoInicio, IndicadorPuxar, NadaMaisHoje, NaoIniciadas, SecaoInicio,
  situacaoNoInicio, usePuxarParaAtualizar,
} from "@/components/tecnico/inicio-dia";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";
/** Prioridades que merecem destaque na linha */
const PRIORIDADE: Record<string, string> = { ALTA: "Prioridade alta", URGENTE: "Urgente", CRITICO: "Crítica" };

const horaBaixada = (ms: number | null) => (ms ? horaBR(horaCertaDe(ms)) : null);

/** O tom do texto do prazo: discreto enquanto há tempo, âmbar no dia e vermelho depois dele (texto, sem pílula) */
const TEXTO_PRAZO: Record<string, string> = { NO_PRAZO: "text-ink-muted", VENCE_HOJE: "text-atencao-texto", ATRASADO: "text-atrasado-texto" };

/**
 * Até quando a OS precisa estar pronta — só aparece quando o escritório DEFINIU um prazo (da atividade
 * ou da OS). Calculado na hora (o retrato fica guardado no aparelho): "Prazo 25/11", "Vence hoje",
 * "Atrasada 2 dias". Atividade concluída não mostra. Texto simples (docs/padrao-visual-app-tecnico.md).
 */
export function SeloPrazo({ prazo, status, agora }: { prazo?: string | null; status: string; agora: number }) {
  const p = prazoParaOTecnico({ statusAtividade: status, prazo }, new Date(agora));
  if (!p) return null;
  // Um formato só (lib/tecnico/linha-os › textoPrazoApp): o mesmo texto da linha do Meu dia
  return <span className={cn("font-semibold", TEXTO_PRAZO[p.situacao])} data-prazo={p.situacao}>{textoPrazoApp(p)}</span>;
}

/** Situação que o técnico vê: a do servidor, ou a que ele já gravou no aparelho (iniciar/concluir ainda a enviar). */
/** A cópia da OS guardada no aparelho e quando a lista foi baixada: a mesma leitura da linha (LinhaOs) */
export interface LeituraDoAparelho { guardados?: Map<string, Guardado>; listaEm?: number | null }

export function situacaoLocal(c: CartaoTela, fila: OperacaoFila[], op: LeituraDoAparelho = {}) {
  const { status, aEnviar } = situacaoDoCartao(c, fila, { guardado: op.guardados?.get(c.atividadeId), listaEm: op.listaEm });
  return { status, aEnviar };
}

const diaMes = (dia: string) => dia.split("-").reverse().slice(0, 2).join("/");

/**
 * A LINHA da OS na Agenda, na direção A do Meu dia (CartaoCompacto): a hora em letra forte e o nº da OS embaixo; o tipo
 * de OS, o cliente pela regra do #1156 (a cidade menor ao lado) e o estado com o ponto. Tocar na linha abre a OS (antes
 * do "Cheguei", só leitura; o rodapé da OS tem "A caminho" e "Cheguei"). A PRÓXIMA OS de hoje traz o "Cheguei" (a ação
 * principal, a única na cor do Frivo) e o "A caminho" ao lado, a mesma ordem do rodapé da OS (C1, auditoria 05/12).
 */
export function LinhaOs({ c, fila, mostrarDia, proxima, guardado, listaEm, depoisDeChegar, comentariosNovos = 0 }: {
  c: CartaoTela; fila: OperacaoFila[]; mostrarDia?: boolean;
  /** A primeira OS do dia ainda por concluir; P-17: nenhuma enquanto outra OS está em andamento (resumoDoDia) */ proxima?: boolean;
  depoisDeChegar?: { e?: string | null; inc?: string | null }; comentariosNovos?: number;
  guardado?: Guardado | null; listaEm?: number | null;
}) {
  const { config } = useTecnico();
  const agora = useAgora();
  const { status, avisos, estado, entra } = situacaoDoCartao(c, fila, { guardado, listaEm, agora });
  const { chegar, aCaminho: aCaminhoAgora, tocando, futuro, podeRegistrar } = useAcoesDeChegada(c, depoisDeChegar, osJaComecou(status, avisos));
  const pausa = status === "EM_ANDAMENTO" ? pausaDoCartao(c.atividadeId, c.pausa, fila) : null;
  const est = estadoDaLinha({ estado, status, pausada: !!pausa, prazo: c.prazo, agora, faltaCompletar: c.faltaCompletar });
  const prazo = prazoParaOTecnico({ statusAtividade: status, prazo: c.prazo }, new Date(agora));
  // "Exibir dados do cliente" desligado: sem nome, unidade nem cidade (lib/tecnico/cartao)
  const verDados = config.exibirDadosCliente;
  const encerrada = estado === "concluida" || estado === "cancelada";
  // Direção A (a mesma linha do Meu dia): o tipo de OS e, embaixo, o cliente pela regra do #1156 (a unidade só quando
  // ajuda, a cidade menor ao lado)
  const id = identidadeDaOs(c, { verDados });
  const onde = localDoInicio(c, verDados);
  const materiais = !encerrada && config.oQueLevar ? c.materiais?.length ?? 0 : 0;
  // O que vai junto do estado, em texto simples: o prazo só quando aperta (Vence hoje, Atrasada), a urgência, a visita,
  // a obra, os materiais, o pedido e os comentários novos
  const extras: { chave: string; texto: string; forte?: boolean; classe?: string; dados: Record<string, string | number> }[] = [];
  if (prazo && prazo.situacao !== "NO_PRAZO") extras.push({ chave: "prazo", texto: textoPrazoApp(prazo), forte: true, classe: TEXTO_PRAZO[prazo.situacao], dados: { "data-prazo": prazo.situacao } });
  if (PRIORIDADE[c.prioridade]) extras.push({ chave: "prioridade", texto: PRIORIDADE[c.prioridade], forte: true, dados: { "data-prioridade": c.prioridade } });
  if (c.visita) extras.push({ chave: "visita", texto: `Visita ${c.visita.numero} de ${c.visita.total}`, dados: { "data-visita": c.visita.numero } });
  if (c.confirmacao && !entra && !encerrada) extras.push({ chave: "confirmacao", texto: ROTULO_NO_APP[c.confirmacao], forte: true, classe: c.confirmacao === "CONFIRMADA" ? "text-ok-texto" : "text-atencao-texto", dados: { "data-confirmacao-cartao": c.confirmacao } });
  if (c.obra) extras.push({ chave: "obra", texto: c.obra.etapa ? `${c.obra.numero} ${c.obra.etapa}` : c.obra.numero, dados: { "data-obra-cartao": c.obra.numero } });
  if (materiais) extras.push({ chave: "materiais", texto: materiais === 1 ? "1 material" : `${materiais} materiais`, dados: { "data-materiais-cartao": materiais } });
  // (na próxima OS, o porquê inteiro fica junto do "Cheguei", logo abaixo; no dia futuro não há "Cheguei": fica aqui)
  if (c.aguardandoPedido && !entra && (!proxima || futuro)) extras.push({ chave: "pedido", texto: "Aguardando pedido", forte: true, dados: { "data-linha-aguardando-pedido": 1 } });
  if (comentariosNovos > 0) extras.push({ chave: "coment", texto: comentariosNovos === 1 ? "1 comentário novo" : `${comentariosNovos} comentários novos`, forte: true, dados: { "data-cartao-comentarios": comentariosNovos } });

  return (
    <li className="relative" data-cartao={c.atividadeId} data-estado={estado} data-tom={est.tom} data-proxima={proxima || undefined}>
      {/* Tocar abre a OS. A hora em letra forte e o nº da OS embaixo, como no Meu dia; à direita, o tipo, o cliente e o
          estado com o ponto (A18: verde pulsando só com o cronômetro correndo; pausada em cinza, com o motivo) */}
      <button type="button" data-corpo-cartao onClick={() => irPara({ ver: "os", a: c.atividadeId })}
        className="w-full min-w-0 min-h-[64px] flex items-center gap-3 pl-4 pr-2 py-3 text-left active:bg-surface-alt touch-target">
        <span className={cn("w-[4.5rem] shrink-0 tabular-nums leading-tight", encerrada ? "text-ink-muted" : "text-ink")}>
          <span className={cn("block font-bold", c.hora ? "text-base" : "text-xs")} data-hora>{c.hora ?? "Sem hora"}</span>
          {mostrarDia && c.dia && <span className="block text-xs text-ink-muted" data-dia-linha>{diaMes(c.dia)}</span>}
          <span className="block text-xs text-ink-subtle whitespace-nowrap" data-os-linha>{c.osNumero}</span>
        </span>
        <span className="min-w-0 flex-1 leading-snug space-y-0.5">
          <span className={cn("block font-semibold break-words", encerrada ? "text-ink-muted" : "text-ink")} title={c.titulo || undefined} data-tipo-os-texto>{id.tipo}</span>
          <LocalDoCartao onde={onde} />
          <span className="flex flex-wrap items-baseline gap-x-3 text-sm" data-estado-linha>
            <PontoEstado tom={est.tom} rotulo={est.rotulo} pulsa={est.pulsa} detalhe={pausa?.motivo} className="whitespace-nowrap self-center" data-status={status}
              data-pausa-linha={pausa?.motivo} />
            {extras.map((x) => <span key={x.chave} className={cn("whitespace-nowrap", x.forte ? "font-semibold" : "", x.classe ?? (x.forte ? "text-ink" : "text-ink-muted"))} {...x.dados}>{x.texto}</span>)}
          </span>
        </span>
        <ChevronRight className="w-5 h-5 shrink-0 text-ink-subtle" aria-hidden />
      </button>

      {/* A próxima OS de hoje, antes de chegar: o "Cheguei" (principal) e o "A caminho" (opcional, some depois do toque).
          N4 (decisão do Edione): na Agenda, a próxima de um DIA FUTURO fica sem os dois (o dia já está no rótulo do grupo) */}
      {proxima && !entra && !futuro && podeRegistrar && (
        <div className="pl-[6.25rem] pr-4 pb-3 -mt-1 space-y-1" data-acoes-cartao>
          {c.aguardandoPedido && (
            <p className="text-xs font-semibold text-ink" data-cartao-aguardando-pedido>
              Aguardando pedido do cliente: o escritório precisa informar o pedido antes do início.
            </p>
          )}
          <div className="flex items-center gap-2">
            <button type="button" onClick={chegar} disabled={!!tocando} data-aviso="CHEGOU" data-cheguei
              className="flex-1 min-h-[44px] rounded-card bg-acento text-white text-sm font-bold active:bg-acento-hover disabled:opacity-60 touch-target">
              <RotuloCheguei registrando={tocando === "CHEGOU"} />
            </button>
            {estado === "antes" && config.avisarCliente && (
              <button type="button" onClick={aCaminhoAgora} disabled={!!tocando} data-aviso="A_CAMINHO"
                className="shrink-0 min-h-[44px] px-3 text-sm font-semibold text-ink-muted active:text-ink disabled:opacity-60 touch-target">
                A caminho
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/** O que o aparelho guarda de cada OS da lista (retrato): diz ao card se o técnico já chegou, mesmo sem sinal. */
function useGuardados(ids: string[]): Map<string, Guardado> { return useGuardadosLidos(ids).guardados; }
/** `lidos`: a leitura destas OS no aparelho já terminou (a lista não aparece com a situação que vai mudar em seguida) */
function useGuardadosLidos(ids: string[]): { guardados: Map<string, Guardado>; lidos: boolean } {
  const { motor, estado } = useTecnico();
  const [guardados, setGuardados] = useState<Map<string, Guardado>>(() => new Map());
  const [lida, setLida] = useState("");
  const chave = ids.join(",");
  useEffect(() => {
    if (!motor || !chave) return;
    let vivo = true;
    // T1 (4): com a fila de cada OS, o card sabe também quantos equipamentos já estão resolvidos (a barra do dia)
    void Promise.all(chave.split(",").map(async (id) => {
      const [g, fila] = await Promise.all([motor.banco.retrato(id), motor.banco.filaDaAtividade(id)]);
      return g ? [g.atividadeId, guardadoDoRetrato(g.retrato, g.salvoEm, fila)] as const : null;
    })).then((lista) => {
      if (vivo) { setGuardados(new Map(lista.filter((x): x is NonNullable<typeof x> => !!x))); setLida(chave); }
    }).catch(() => { if (vivo) setLida(chave); /* banco fechado (saindo): vale a lista */ });
    return () => { vivo = false; };
  }, [motor, chave, estado.versao]);
  return { guardados, lidos: !chave || lida === chave };
}

/** Varredura g1-50: o porquê do "não está ligado a um técnico ativo" (o único aviso das listas), no (i) */
export const PORQUE_SEM_TECNICO = "O app liga o login ao colaborador pelo mesmo e-mail do cadastro de Colaboradores. O escritório confere esse cadastro.";
function AvisoDaLista({ aviso, euAtendo, ...dados }: { aviso: string; euAtendo?: boolean } & Record<`data-${string}`, string | boolean | undefined>) {
  // Quem administra e também atende (a empresa de uma pessoa só) não tem escritório com quem falar: faz a própria ficha
  if (euAtendo) {
    return (
      <div className="rounded-card bg-surface-alt border border-surface-border p-4 space-y-3 text-sm text-ink" {...dados}>
        <p>Este login ainda não é de um colaborador.{" "}<Dica rotulo="Por quê" lado="esquerda" texto={PORQUE_SEM_TECNICO} /></p>
        <Link href={HREF_EU_ATENDO} className="inline-flex items-center min-h-11 px-4 rounded-lg bg-primary-600 text-white font-semibold" data-eu-atendo>
          Cadastrar como colaborador
        </Link>
      </div>
    );
  }
  return (
    <p className="rounded-card bg-surface-alt border border-surface-border p-4 text-sm text-ink" {...dados}>
      {aviso}{" "}<Dica rotulo="Por quê" lado="esquerda" texto={PORQUE_SEM_TECNICO} />
    </p>
  );
}

interface RespostaMeuDia {
  /** De quem é a lista (o login); ausente em listas antigas */
  usuarioId?: string;
  tecnico: { id: string; nome: string } | null; aviso?: string; dia: string | null; atividades: CartaoTela[]; anteriores: CartaoTela[];
  /** As agendadas para ontem (ou o último dia de semana) que ninguém iniciou; ausente em listas antigas */
  naoIniciadas?: CartaoTela[];
  /** Empresa nova: quem administra pode fazer a própria ficha de colaborador (só sem técnico) */
  euAtendo?: boolean;
  /** Atividade esquecida em andamento: limite da empresa e jornada (ausente em listas antigas) */
  andamento?: DadosAndamento;
  /** D9 — as OS que o escritório tirou do dia (dos ids que o aparelho tinha); ausente em listas antigas */
  saidas?: SaidaDoDia[];
  /** D11 — o outro aparelho deu notícia de gravação sem enviar */
  outroAparelho?: { pendentes: number; em: string; umAparelho: boolean } | null;
  /** Fotos do veículo pelo app: os pedidos abertos do escritório ("Pedir fotos ao responsável"); ausente em listas antigas */
  pedidosFotos?: PedidoFotosApp[];
  /** Assumir visita: as visitas de hoje da equipe; ausente = a empresa não ligou */
  daEquipe?: VisitaDaEquipe[];
}
interface RespostaAgenda {
  tecnico: { id: string; nome: string } | null; aviso?: string; dias: { dia: string; atividades: CartaoTela[] }[];
  /** Varredura g1-13: as em andamento de outro dia, as mesmas "Começadas antes" do Meu dia (ausente em listas antigas) */
  anteriores?: CartaoTela[];
  /** P-13: o período da resposta (o primeiro e o último dia); ausente em listas antigas */
  periodo?: { desde: number; dias: number; de: string; ate: string };
}

function useFila() { return useFilaLida() ?? SEM_FILA; }
const SEM_FILA: OperacaoFila[] = [];
/** null = ainda lendo a fila do aparelho */
function useFilaLida() {
  const { motor, estado } = useTecnico();
  const [fila, setFila] = useState<OperacaoFila[] | null>(null);
  useEffect(() => { motor?.banco.fila().then(setFila).catch(() => setFila((f) => f ?? SEM_FILA)); }, [motor, estado.versao]);
  return fila;
}

function AvisoAparelho({ baixadoEm, doAparelho, onAtualizar, atualizando }: { baixadoEm: number | null; doAparelho?: boolean; onAtualizar: () => void; atualizando: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
      {/* Sem sinal (ou servidor fora): diz que a lista é a que ficou guardada, e de que horas */}
      <span data-origem={doAparelho && baixadoEm ? "aparelho" : undefined}>{baixadoEm ? `${doAparelho ? "Guardado no celular, atualizado" : "Atualizado"} às ${horaBaixada(baixadoEm)}` : ""}</span>
      <button type="button" onClick={onAtualizar} disabled={atualizando} className="inline-flex items-center gap-1 font-semibold text-primary-700 px-2 py-1 touch-target">
        <RefreshCw className={cn("w-3.5 h-3.5", atualizando && "animate-spin")} aria-hidden /> Atualizar
      </button>
    </div>
  );
}

/**
 * Sem sinal (ou erro do servidor) e nada guardado no aparelho: diz o que fazer, com "Tentar de novo" (Meu dia e Agenda).
 * C2 (auditoria 05/12): o texto segue a causa (textoSemDadosDoDia) — com sinal, nunca "Sem sinal".
 */
function SemNadaGuardado({ oQue, erro, semSinal, onTentar, atualizando }: { oQue: string; erro?: string; semSinal: boolean; onTentar: () => void; atualizando: boolean }) {
  const t = textoSemDadosDoDia(erro, semSinal, oQue);
  return (
    <div className={CARTAO}>
      <ErroAoCarregar onde="app" mensagem={`${t.titulo}.`} texto={t.texto.replace(/\s*Toque em Tentar de novo\.$/, "") || undefined} onTentar={onTentar} ocupado={atualizando} data-sem-dados={t.causa} />
    </div>
  );
}

/**
 * O sinal voltou, o técnico voltou para o app (saiu do mapa/telefone) ou chegou um aviso com o app aberto (visita nova,
 * reagendada ou cancelada pelo escritório): a lista se atualiza sozinha (Meu dia e Agenda)
 */
export function useAtualizarAoVoltar(carregar: () => void | Promise<void>) {
  useEffect(() => {
    const aoVoltar = () => { if (document.visibilityState === "visible") void carregar(); };
    window.addEventListener("online", aoVoltar);
    document.addEventListener("visibilitychange", aoVoltar);
    const pararDeOuvir = ouvirPushNaAba(aoVoltar);
    return () => { window.removeEventListener("online", aoVoltar); document.removeEventListener("visibilitychange", aoVoltar); pararDeOuvir(); };
  }, [carregar]);
}

/**
 * T1 (4): a barra do dia conta de verdade — a concluída inteira e a em andamento pelo progresso dos equipamentos
 * (lib/tecnico/linha-os › progressoDaOs). O estado de cada OS é o mesmo da linha (lista + retrato + fila do aparelho).
 *
 * Os equipamentos resolvidos vêm SÓ do retrato guardado (com a fila do aparelho): o "atendidos" da lista conta outra
 * coisa (atendido, completo ou não) e, logo depois do login, antes de os retratos descerem, a barra dava um número e
 * depois outro com os mesmos dados (13% e 20% nos prints de 05/12). Enquanto falta o retrato de uma OS cuja conta
 * depende dos equipamentos (chegou ou em andamento), a barra espera em vez de mostrar um número que vai mudar.
 */
export function barraDoDia(atividades: CartaoTela[], fila: OperacaoFila[], guardados: Map<string, Guardado>, listaEm: number | null, agora: number = agoraMs()) {
  let completa = true;
  const dia = progressoDoDia(atividades.map((c) => {
    const g = guardados.get(c.atividadeId);
    const { estado } = situacaoDoCartao(c, fila, { guardado: g, listaEm, agora });
    if (!g?.equipamentos && (estado === "chegou" || estado === "em-andamento")) completa = false;
    const eq = g?.equipamentos ?? { total: 0, resolvidos: 0 };
    return { estado, equipamentos: eq.total, resolvidos: eq.resolvidos };
  }));
  return completa ? dia : { ...dia, mostrar: false };
}

/**
 * P-17 (varredura g1-04): a OS está em andamento AGORA? Em andamento e sem pausa, na mesma leitura da linha (a lista, a
 * cópia guardada e a fila do aparelho; a pausa como o "Pausada" da linha). Encerrada como "não concluída" (ainda na
 * fila) volta a Agendada: não conta, nem a registrada depois de feita, que só espera os dados (a mesma regra das OS simultâneas, lib/tecnico/simultaneas-aparelho).
 */
export function emAndamentoAgora(c: CartaoTela, fila: OperacaoFila[], op: LeituraDoAparelho = {}): boolean {
  if (c.faltaCompletar) return false;
  if (situacaoLocal(c, fila, op).status !== "EM_ANDAMENTO") return false;
  if (fila.some((o) => o.atividadeId === c.atividadeId && listaAindaNaoSabe(o, op.listaEm) && o.tipo === "naoConcluida")) return false;
  return !pausaDoCartao(c.atividadeId, c.pausa, fila);
}

/** As OS em andamento da lista do servidor (de hoje e as começadas antes): as que um colega pode estar avançando */
export const emAndamentoDoDia = (d: { atividades: CartaoTela[]; anteriores: CartaoTela[] }) =>
  [...d.atividades, ...d.anteriores].filter((c) => c.status === "EM_ANDAMENTO").map((c) => c.atividadeId);

/**
 * Resumo do dia para o cabeçalho: quantas OS e quantas já concluídas (contando o que ele gravou no aparelho).
 * Varredura g1-03: `anteriores` (as "Começadas antes", em andamento de outro dia) entram no contador — a lista mostra
 * as duas, e o "3 OS" contava só as de hoje. A "próxima" continua sendo só das de hoje.
 */
export function resumoDoDia(atividades: CartaoTela[], fila: OperacaoFila[], anteriores: CartaoTela[] = [], op: LeituraDoAparelho = {}) {
  const todas = [...anteriores, ...atividades];
  const total = todas.length;
  // QA-41: a mesma leitura da linha (a fila e a cópia da OS guardada depois da lista). Antes, a conclusão que já tinha
  // subido (fora da fila a enviar) só contava aqui depois de "Atualizar", e a próxima continuava na OS concluída
  const concluidas = todas.filter((c) => situacaoLocal(c, fila, op).status === "CONCLUIDA").length;
  // C4 (auditoria 05/12): a cancelada (a cópia do aparelho já diz CANCELADA) também não é a "próxima" — como na
  // "Próxima parada" (lib/tecnico/conclusao-os)
  // A registrada depois de feita só espera os dados: a próxima é a seguinte
  const candidata = atividades.find((c) => !c.faltaCompletar && !["CONCLUIDA", "CANCELADA"].includes(situacaoLocal(c, fila, op).status)) ?? null;
  // P-17 (varredura g1-04): com outra OS em andamento (de hoje ou começada antes), a seguinte não é a "próxima": sem o
  // destaque e sem o "Cheguei" na linha enquanto a outra está em andamento (o "Cheguei" continua no rodapé da OS).
  // Pausou ou concluiu a outra, tudo volta. A própria OS em andamento, quando é a primeira por concluir, segue a próxima
  const ocupadas = todas.filter((c) => emAndamentoAgora(c, fila, op)).map((c) => c.atividadeId);
  const proxima = candidata && (!ocupadas.length || ocupadas.includes(candidata.atividadeId)) ? candidata.atividadeId : null;
  return { total, concluidas, proxima };
}

/**
 * C2 (auditoria 05/12): o Meu dia (e a Agenda) sem nada para mostrar diz a CAUSA — sem sinal (abra com internet uma
 * vez) ou o servidor respondeu com erro (o motivo dele) — e não "Sem sinal" quando há sinal.
 */
export function textoSemDadosDoDia(erro: string | undefined, semSinal: boolean, oQue = "o seu dia"): { causa: "sem-sinal" | "erro"; titulo: string; texto: string } {
  if (erro) return { causa: "erro", titulo: `Não foi possível baixar ${oQue}`, texto: `${erro.replace(/ Tente de novo\.$/, "")} Toque em Tentar de novo.` };
  if (semSinal) return { causa: "sem-sinal", titulo: "Sem sinal e nada guardado ainda", texto: `Abra o app com internet uma vez para baixar ${oQue}.` };
  return { causa: "erro", titulo: `Não foi possível baixar ${oQue}`, texto: "Toque em Tentar de novo." };
}

/**
 * A20 (auditoria 05/12): a faxina do aparelho com o dia fresco — o que fica são as OS do dia e as da Agenda guardada
 * (sem a Agenda guardada, só o dia: a faxina só tira o que já subiu e tem mais de alguns dias). Nunca atrapalha a tela.
 */
export async function faxinaDoAparelho(motor: MotorSync, doDia: string[]) {
  try {
    const agenda = await motor.banco.ler<{ dados: RespostaAgenda | null }>("agenda").catch(() => null);
    const daAgenda = (agenda?.dados?.dias ?? []).flatMap((g) => g.atividades.map((c) => c.atividadeId));
    await motor.faxina([...doDia, ...daAgenda]);
  } catch { /* banco fechado (saindo): fica para a próxima */ }
}

/**
 * "Meu dia": as OS de hoje atribuídas a mim — abre sem sinal (fica no aparelho). Nova tela inicial (direção A, 20/12):
 * a OS de agora em destaque, "Parado", "Depois" e o "+" (components/tecnico/inicio-dia).
 */
export function MeuDia() {
  const { motor, usuario, capturarPosicao } = useTecnico();
  const filaLida = useFilaLida();
  const fila = filaLida ?? SEM_FILA;
  const depoisDoTitulo = useDepoisDoTituloInicio();
  const [lista, setR] = useState<{ dados: RespostaMeuDia | null; baixadoEm: number | null; doAparelho: boolean; erro?: string; conferindo?: boolean } | null>(null);
  const abriu = useRef(false);
  const [atualizando, setAtualizando] = useState(false);

  const carregar = useCallback(async () => {
    if (!motor) return;
    // Abrir o Meu dia é um dos momentos em que o app envia a localização (só com o rastreamento ligado)
    capturarPosicao("ABRIU_APP");
    setAtualizando(true);
    const hoje = () => chaveDiaBR(agoraMs());
    // Virada do dia com o app aberto: com internet, a lista de ontem sai da tela enquanto a de hoje não chega
    if (typeof navigator === "undefined" || navigator.onLine !== false) setR((a) => (a?.dados?.dia && a.dados.dia !== hoje() ? null : a));
    // Velocidade: a lista de hoje guardada no aparelho (ou a que a página já pediu) aparece na hora, e a de agora toma o
    // lugar dela quando chega, sem voltar ao esqueleto (lib/tecnico/dia-adiantado)
    if (!abriu.current) {
      abriu.current = true;
      const primeira = primeiraListaDoDia<RespostaMeuDia>(motor, usuario.id, hoje())
        .then((ja) => { if (ja) setR((a) => (a?.dados ? a : { ...ja, conferindo: !a })); }).catch(() => { /* vale o pedido de sempre */ });
      // Resposta adiantada que não chega (sinal ruim) não segura o pedido de sempre
      await Promise.race([primeira, new Promise((ok) => setTimeout(ok, ESPERA_DA_PRIMEIRA_MS))]);
    }
    // D9: os ids que o aparelho tinha hoje vão junto (o servidor diz quais saíram do dia e por quê) — calculados da lista
    // que o motor já lê do aparelho, sem esperar outra leitura antes de pedir
    // (todo pedido da lista do dia leva o cabeçalho: o Meu dia pode pegar carona no do porteiro — lib/tecnico/saiu-do-dia)
    const x = await baixarMeuDia<RespostaMeuDia>(motor, hoje);
    setR(x);
    if (!x.doAparelho) anotarDiaGuardado(usuario.id, x.dados?.dia);
    setAtualizando(false);
    // Chegada pelo GPS: a lista nova está guardada no aparelho (a pergunta "Chegou a…?" relê na hora)
    if (!x.doAparelho) window.dispatchEvent(new Event(EVENTO_DIA_GUARDADO));
    // Deixa cada OS do dia pronta para abrir sem sinal
    // (g1-07: a OS guardada há poucos minutos não é rebaixada a cada volta ao app; abrir a OS busca a cópia nova)
    // 24/12: depois delas, a Agenda e as OS dos próximos dias (abrir de manhã sem sinal mostra o dia de hoje)
    if (!x.doAparelho && x.dados) {
      const podeGravar = usuario.podeGravar, { dia } = x.dados;
      void motor.prepararSemSinal([...x.dados.atividades, ...x.dados.anteriores, ...(x.dados.naoIniciadas ?? [])].map((c) => c.atividadeId), { recenteMs: RETRATO_RECENTE_MS })
        .then(() => (x.dados?.tecnico && dia ? prepararProximosDias(motor, dia) : 0))
        .then((n) => { if (n && podeGravar) return motor.listaRecente("catalogo", "/api/tecnico/catalogo", CATALOGO_RECENTE_MS); })
        .catch(() => { /* sem sinal no meio: a próxima abertura completa */ });
    }
    // A20 (auditoria 05/12): com o dia fresco do servidor, sai do aparelho o que já subiu de OS fora do dia e da Agenda
    if (!x.doAparelho && x.dados) void faxinaDoAparelho(motor, [...x.dados.atividades, ...x.dados.anteriores].map((c) => c.atividadeId));
    // 24/12, dupla: a OS em andamento guardada há pouco não era rebaixada, e o "N de M" parava no que o colega tinha feito
    // antes. Confere só a marca dela (poucos bytes); a OS inteira só desce quando mudou
    if (!x.doAparelho && x.dados) for (const id of emAndamentoDoDia(x.dados)) void motor.conferirRetrato(id);
    // …e o catálogo de materiais, para lançar o material usado sem sinal (só quem grava a execução)
    // (g1-07: uma vez por dia; a tela de materiais busca o atual quando abre)
    if (!x.doAparelho && x.dados?.atividades.length && usuario.podeGravar) void motor.listaRecente("catalogo", "/api/tecnico/catalogo", CATALOGO_RECENTE_MS);
  }, [motor, capturarPosicao, usuario.id, usuario.podeGravar]);
  useEffect(() => { void carregar(); }, [carregar]);
  useAtualizarAoVoltar(carregar);
  // Assumir visita: um pedido da lista já em curso saiu antes de o servidor gravar e traz a visita com o colega. O segundo
  // só parte depois dele, com a resposta certa
  const carregarDepoisDeAssumir = useCallback(async () => { await carregar(); await carregar(); }, [carregar]);
  // Meia-noite com o app na frente: pede o dia novo sem o técnico precisar sair e voltar
  const diaDeAgora = chaveDiaBR(new Date(useAgora()));
  const diaDaTela = useRef(diaDeAgora);
  useEffect(() => { if (diaDaTela.current === diaDeAgora) return; diaDaTela.current = diaDeAgora; void carregar(); }, [diaDeAgora, carregar]);

  const { guardados, lidos } = useGuardadosLidos([...(lista?.dados?.anteriores ?? []), ...(lista?.dados?.atividades ?? []), ...(lista?.dados?.naoIniciadas ?? [])].map((c) => c.atividadeId));
  // A lista só aparece com a fila e as OS do aparelho já lidas: senão a OS concluída sem sinal apareceria "a fazer" e
  // pularia de lugar em seguida. Depois que apareceu, não volta ao esqueleto por causa disso
  const apareceu = useRef(false);
  if (!lista) apareceu.current = false;
  else if (filaLida && lidos) apareceu.current = true;
  const r = apareceu.current ? lista : null;
  // 23/12: a visita encerrada sem concluir sai do dia na hora, sem sinal também (o escritório dá a nova data)
  const doDia = (l: CartaoTela[]) => l.filter((c) => !visitaEncerradaAqui(c.atividadeId, fila, r?.baixadoEm) && !devolvidaAqui(fila, c.atividadeId, r?.baixadoEm));
  // 24/12: a que ninguém iniciou ontem fica na linha discreta; com o "Cheguei" ou o início (neste aparelho), entra no dia
  const deOntem = doDia(r?.dados?.naoIniciadas ?? []).map((c) => ({ c, s: situacaoDoCartao(c, fila, { guardado: guardados.get(c.atividadeId), listaEm: r?.baixadoEm }) }));
  const naoIniciadas = deOntem.filter(({ s }) => s.status === "AGENDADA" && s.estado !== "chegou").map(({ c }) => c);
  const comecou = deOntem.filter(({ s }) => s.status === "EM_ANDAMENTO" || s.status === "CONCLUIDA" || s.estado === "chegou").map(({ c }) => c);
  const d = r?.dados && { ...r.dados, atividades: doDia(r.dados.atividades), anteriores: [...doDia(r.dados.anteriores), ...comecou] };
  // Assumir visita: a assumida tem uma linha só, a do dia, com o "Desfazer"
  const noDia = new Set((d?.atividades ?? []).map((c) => c.atividadeId));
  const assumidaDe = (c: CartaoTela) => d?.daEquipe?.find((v) => v.assumida && v.atividadeId === c.atividadeId);
  // Assumida sem sinal: ainda fora do dia, mas é de hoje ("Nada mais agendado hoje" não vale)
  const assumidaAEspera = !!d?.daEquipe?.some((v) => { const p = pedidoDaVisita(fila, v.atividadeId, r?.baixadoEm); return p?.tipo === "assumirVisita" && p.estado !== "erro"; });
  const comentarios = useComentariosNovos([...(d?.anteriores ?? []), ...(d?.atividades ?? [])]);
  const op = { guardados, listaEm: r?.baixadoEm };
  const resumo = resumoDoDia(d?.atividades ?? [], fila, d?.anteriores ?? [], op);
  // O contador do topo conta só os serviços de HOJE: a OS parada de outro dia aparece na seção dela (Parado)
  const resumoHoje = resumoDoDia(d?.atividades ?? [], fila, [], op);
  // 24/12: a lista é de outro dia e a de hoje não desceu (sem sinal, sem a Agenda guardada): não há o que afirmar de hoje
  const hojeNaoDesceu = !!r?.doAparelho && !!r.baixadoEm && chaveDiaBR(horaCertaDe(r.baixadoEm)) < diaDeAgora && !!d?.dia && d.dia < diaDeAgora;
  const contador = d && d.tecnico && !hojeNaoDesceu ? contadorServicos(resumoHoje.total, resumoHoje.concluidas) : null;
  // Nova tela inicial (direção A): a OS de agora em destaque, depois as paradas, as que vêm depois e as encerradas
  const leitura = (c: CartaoTela) => ({ guardado: guardados.get(c.atividadeId), listaEm: r?.baixadoEm });
  const g = gruposDoInicio(d?.atividades ?? [], d?.anteriores ?? [], (c) => situacaoNoInicio(c, fila, leitura(c)), (c) => {
    // Chegou às 23:58 e já são 00:02: segue a OS de agora (a que só está parada de outro dia fica em Parado)
    const s = situacaoDoCartao(c, fila, leitura(c));
    return (s.status === "EM_ANDAMENTO" || s.estado === "chegou") && atravessouMeiaNoite(c.iniciadaEm ?? s.chegou?.em);
  });
  // P-17: com outra OS em andamento (uma de outro dia), a próxima de hoje fica sem o "Cheguei"
  const outraEmAndamento = !g.destaqueEmAndamento && (d?.anteriores ?? []).some((c) => emAndamentoAgora(c, fila, op));
  // A lista atualiza ao puxar a tela para baixo (o lugar do antigo "Atualizado às / Atualizar")
  const puxar = usePuxarParaAtualizar(carregar);
  // T1 (19): voltar de uma OS reabre a lista onde ela estava
  useRestaurarRolagem(!!r);
  const cartao = (c: CartaoTela) => ({ c, fila, guardado: guardados.get(c.atividadeId), listaEm: r?.baixadoEm, comentariosNovos: comentarios.get(c.atividadeId) });
  return (
    <div className="space-y-4 pb-4" data-vista="dia">
      <IndicadorPuxar puxado={puxar.puxado} atualizando={puxar.atualizando} />
      {/* O "+" na linha do "Hoje": Nova OS, Escanear etiqueta e Lançar despesa. Nada flutua sobre os botões da lista */}
      <CabecalhoInicio contador={contador} acao={d && d.tecnico && <BotaoMais atividadeIds={[...d.anteriores, ...d.atividades].map((c) => c.atividadeId)} />} />
      {depoisDoTitulo && <div className="empty:hidden [&>[data-atalho-checklist]]:mb-0">{depoisDoTitulo}</div>}
      {/* Só sem internet, com a lista velha ou com gravação que não subiu */}
      <AvisoConexaoInicio lista={r} onTentar={carregar} atualizando={atualizando} />
      {usuario.assinaturaPendente && (
        <p role="status" className="rounded-card border border-surface-border bg-surface-alt px-3 py-2.5 text-sm leading-snug text-ink" data-assinatura-pendente>{MSG_ASSINATURA_NO_CAMPO}</p>
      )}

      {!r && <EsqueletoInicio />}
      {r && !d && <SemNadaGuardado oQue="o seu dia" erro={r.erro} semSinal={motor?.atual.situacao === "offline"} onTentar={carregar} atualizando={atualizando} />}
      {d?.aviso && <AvisoDaLista aviso={d.aviso} euAtendo={d.euAtendo} data-aviso />}

      {/* D11: o outro aparelho ainda tem gravação sem enviar · D9: o que o escritório tirou do dia (até "Entendi") */}
      {d && d.tecnico && <AvisoOutroAparelho outro={r?.doAparelho ? null : d.outroAparelho} />}
      {/* Troca de técnico no mesmo celular: gravações de outra pessoa que ainda não subiram (só sobem com a sessão dela) */}
      <AvisoGravacoesDeOutros />
      {d && d.tecnico && d.dia && <FaixasSaiuDoDia hoje={d.dia} novas={r?.doAparelho ? undefined : d.saidas} />}

      {/* Atividade de hoje esquecida em andamento (limite da empresa, fim do expediente). As de outro dia já estão em
          "Parado": o aviso "1 OS em andamento de outro dia" saiu (repetia a seção) */}
      {d && <AvisosDoDia cartoes={d.atividades} fila={fila} andamento={d.andamento} />}

      {/* Fotos do veículo pelo app: o pedido do escritório ("Fotos do veículo <placa>" e "Fotografar"), sem travar nada */}
      {d && d.tecnico && <FotosVeiculoDoDia pedidos={d.pedidosFotos} />}

      {/* A OS de hoje vem sempre antes das paradas */}
      {d && g.destaque && (
        <CartaoDestaque {...cartao(g.destaque)} emAndamento={g.destaqueEmAndamento} outraEmAndamento={outraEmAndamento} andamento={d.andamento}
          deOutroDia={d.anteriores.includes(g.destaque)} assumida={assumidaDe(g.destaque)} />
      )}
      {d && g.parados.length > 0 && (
        <SecaoInicio titulo="Parado" data-secao-parado>
          {g.parados.map((c) => <CartaoParado key={c.atividadeId} {...cartao(c)} />)}
        </SecaoInicio>
      )}
      {/* O que já foi feito e registrado depois: não segura a próxima OS e fica aqui até ser concluído */}
      {d && g.completar.length > 0 && (
        <SecaoInicio titulo={ROTULO_FALTA_COMPLETAR} data-secao-completar>
          {g.completar.map((c) => <CartaoCompacto key={c.atividadeId} {...cartao(c)} />)}
        </SecaoInicio>
      )}

      {usuario.perguntar && <JaFeitosPorConferir usuarioId={usuario.id} />}

      {/* Frivo IA: a pergunta por voz (o que está no celular responde sem sinal) */}
      {d && d.tecnico && <PerguntarDoDia />}

      {/* O que carregar no veículo antes de sair: a soma dos materiais previstos das OS ainda por fazer */}
      {d && <OQueLevarDoDia cartoes={[...d.anteriores, ...d.atividades]} fila={fila} dia={d.dia} />}

      {d && g.depois.length > 0 && (
        <SecaoInicio titulo="Depois" data-secao-depois>
          {g.depois.map((c) => <CartaoCompacto key={c.atividadeId} {...cartao(c)} assumida={assumidaDe(c)} />)}
        </SecaoInicio>
      )}
      {d && d.tecnico && !g.depois.length && !assumidaAEspera && <NadaMaisHoje naoDesceu={hojeNaoDesceu} vazio={!d.atividades.length && !d.anteriores.length} />}
      {d?.dia && naoIniciadas.length > 0 && (
        <NaoIniciadas lista={naoIniciadas} hoje={d.dia}>
          {naoIniciadas.map((c) => <CartaoCompacto key={c.atividadeId} {...cartao(c)} />)}
        </NaoIniciadas>
      )}
      {d && d.tecnico && !hojeNaoDesceu && <VisitasDaEquipe visitas={d.daEquipe} noDia={noDia} fila={fila} listaEm={r?.baixadoEm} onMudou={carregarDepoisDeAssumir} />}
      {d && g.encerradas.length > 0 && (
        <SecaoInicio titulo="Concluídas" data-secao-encerradas>
          {g.encerradas.map((c) => <CartaoCompacto key={c.atividadeId} {...cartao(c)} />)}
        </SecaoInicio>
      )}
    </div>
  );
}

/** A lista de OS: um card só, uma linha por OS, separadas por um fio */
const LISTA_OS = cn(CARTAO, "overflow-hidden divide-y divide-surface-border");

/** O dia da Agenda: "Hoje"/"Amanhã"/"Ontem" (quando é) e a data curta. `dia` é a chave "AAAA-MM-DD" do dia em Brasília. */
const nomeDia = (dia: string) => {
  const dif = diasAteDiaCivil(diaCivilDeChave(dia)) ?? 0;
  return { perto: dif === 0 ? "Hoje" : dif === 1 ? "Amanhã" : dif === -1 ? "Ontem" : null, data: dataCurtaDaChave(dia) };
};

type ListaAgenda = { dados: RespostaAgenda | null; baixadoEm: number | null; doAparelho: boolean; erro?: string };
type GrupoDia = { dia: string; atividades: CartaoTela[] };
/** O botão de cada pedido na caixa do fim da Agenda (texto, sem ícone; o giro só enquanto busca) */
const ACAO_AGENDA = "flex-1 min-w-0 min-h-[48px] px-2 text-sm font-semibold text-primary-700 inline-flex items-center justify-center gap-1.5 active:bg-surface-alt disabled:opacity-60 touch-target";

/** Um dia da Agenda: o rótulo ("Hoje Sex, 4 dez" e "3 OS") e as linhas. No dia passado não há "próxima" nem "O que levar". */
function DiaDaAgenda({ g, fila, guardados, listaEm, comentarios, passado, anteriores = [] }: {
  g: GrupoDia; fila: OperacaoFila[]; guardados: Map<string, Guardado>; listaEm: number | null | undefined; comentarios: Map<string, number>; passado?: boolean;
  /** P-17: no dia de hoje, as "Começadas antes" (uma em andamento tira a "próxima", como no Meu dia) */
  anteriores?: CartaoTela[];
}) {
  const n = nomeDia(g.dia);
  const proxima = passado ? null : resumoDoDia(g.atividades, fila, anteriores, { guardados, listaEm }).proxima;
  return (
    <section className="space-y-1.5 scroll-mt-4" data-grupo-dia={g.dia}>
      {/* O dia, separado pelo peso (sem "·"): "Hoje" (na pílula escura, a mesma da faixa da semana) "Sex, 4 dez" à esquerda e
          o contador à direita */}
      <h2 className={cn(TITULO_GRUPO, "flex items-center gap-2")} data-dia-agenda={g.dia}>
        {n.perto === "Hoje" ? <span className={PILULA_HOJE} data-hoje-agenda>Hoje</span> : n.perto && <span className="text-ink">{n.perto}</span>}
        <span>{n.data}</span>
        <span className="ml-auto tabular-nums" data-contador-dia>{g.atividades.length} OS</span>
      </h2>
      {!passado && <OQueLevarDoDia cartoes={g.atividades} fila={fila} dia={g.dia} daAgenda titulo="O que levar neste dia" />}
      <ul className={LISTA_OS}>
        {g.atividades.map((c) => <LinhaOs key={c.atividadeId} c={c} fila={fila} proxima={c.atividadeId === proxima} guardado={guardados.get(c.atividadeId)} listaEm={listaEm} comentariosNovos={comentarios.get(c.atividadeId)} />)}
      </ul>
    </section>
  );
}

/** "Hoje" na lista da Agenda: a mesma pílula escura do dia de hoje na faixa da semana */
const PILULA_HOJE = "rounded-full bg-primary-800 text-white px-2 py-0.5 text-xs font-semibold";

/** Leva a lista até o dia (o grupo com OS ou a linha "Sem OS" que o contém) */
function irAoDia(dia: string) {
  const alvo = document.querySelector(`[data-grupo-dia="${dia}"], [data-dias-vazios~="${dia}"]`);
  alvo?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/**
 * A semana no topo da Agenda (segunda a domingo): hoje na pílula escura, o dia com serviço com a contagem de OS e o
 * dia sem serviço discreto. Tocar num dia leva a lista até ele; as setas andam de semana dentro do que já foi
 * carregado (mais dias: "Ver mais 14 dias", no fim da lista).
 */
function FaixaSemana({ hoje, contagem, de, ate }: { hoje: string; contagem: ReadonlyMap<string, number>; de: string; ate: string }) {
  const [inicio, setInicio] = useState(() => inicioDaSemana(hoje));
  const dias = faixaDaSemana(inicio, contagem, hoje, { de, ate });
  const temAntes = somarDias(inicio, -1) >= de;
  const temDepois = somarDias(inicio, 7) <= ate;
  const seta = "w-11 h-11 inline-flex items-center justify-center rounded-full text-ink-muted active:bg-surface-alt disabled:opacity-30 touch-target";
  return (
    <section className={cn(CARTAO, "px-1.5 pt-1 pb-2")} data-faixa-semana={inicio}>
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => setInicio(somarDias(inicio, -7))} disabled={!temAntes} aria-label="Semana anterior" data-semana-anterior className={seta}>
          <ChevronLeft className="w-5 h-5" aria-hidden />
        </button>
        <p className="text-sm font-semibold text-ink tabular-nums" data-rotulo-semana>{rotuloDaSemana(inicio)}</p>
        <button type="button" onClick={() => setInicio(somarDias(inicio, 7))} disabled={!temDepois} aria-label="Semana seguinte" data-semana-seguinte className={seta}>
          <ChevronRight className="w-5 h-5" aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {dias.map((x) => {
          // O dia passado sem OS não aparece na lista (os dias anteriores só trazem os que tiveram serviço)
          const vai = x.carregado && (x.os > 0 || x.dia >= hoje);
          return (
            <button key={x.dia} type="button" onClick={() => irAoDia(x.dia)} disabled={!vai} data-dia-faixa={x.dia} data-os-faixa={x.os}
              data-hoje-faixa={x.hoje || undefined} aria-label={`${dataCurtaDaChave(x.dia)}, ${x.os ? `${x.os} OS` : "sem OS"}`}
              className={cn("min-h-[68px] py-2 rounded-card flex flex-col items-center justify-center gap-1 tabular-nums leading-none touch-target",
                x.hoje ? "bg-primary-800 text-white" : x.os ? "text-ink active:bg-surface-alt" : "text-ink-subtle")}>
              <span className={cn("text-xs", x.hoje ? "text-white/80" : x.os ? "text-ink-muted" : "")}>{x.sigla}</span>
              <span className={cn("text-base", x.os || x.hoje ? "font-bold" : "font-medium")}>{x.numero}</span>
              <span className={cn("text-xs font-semibold", x.hoje ? "text-white/80" : "text-ink-muted")}>{x.os ? `${x.os} OS` : " "}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Os dias seguidos sem OS: uma linha discreta ("Ter, 22 dez" ou "24 a 27 dez", e "Sem OS"). Hoje sem OS fica em destaque. */
function DiasSemOs({ de, ate, dias, hoje }: { de: string; ate: string; dias: string[]; hoje: string }) {
  const n = nomeDia(de);
  const eHoje = de === hoje;
  return (
    <p className="scroll-mt-4 px-1 py-1 flex items-baseline gap-2 text-sm text-ink-subtle" data-dia-vazio={de} data-dias-vazios={dias.join(" ")}>
      {eHoje && <span className={PILULA_HOJE} data-hoje-agenda>Hoje</span>}
      {de === ate
        ? <span className={eHoje ? "font-semibold text-ink-muted" : ""}>{!eHoje && n.perto ? `${n.perto}, ` : ""}{n.data}</span>
        : <span>{rotuloDoPeriodo(de, ate)}</span>}
      <span className="ml-auto">Sem OS</span>
    </p>
  );
}

/** A hora em que o trecho guardado desceu (o mesmo texto do cabeçalho), quando ele veio do aparelho */
function GuardadoAs({ lista, ...dados }: { lista: { doAparelho: boolean; baixadoEm: number | null } } & Record<`data-${string}`, string | boolean | undefined>) {
  if (!lista.doAparelho || !lista.baixadoEm) return null;
  return <p className="px-1 text-xs text-ink-muted" {...dados}>Guardado no celular, atualizado às {horaBaixada(lista.baixadoEm)}</p>;
}

/**
 * Agenda: hoje e os próximos 14 dias, na mesma lista do Meu dia (docs/padrao-visual-app-tecnico.md). Cada dia é um
 * grupo ("Hoje Sex, 4 dez" e "3 OS"); a primeira OS por concluir de cada dia é a próxima dele (peso e "Cheguei").
 * P-13 (varredura g1-15): no fim, "Ver mais 14 dias" (até 12 semanas) e "Dias anteriores" (os 7 dias de antes, do
 * mais recente para trás). Cada trecho fica guardado no aparelho (lib/tecnico/agenda): o que já desceu abre sem sinal;
 * sem sinal e nada guardado, o aviso de sempre ("Sem sinal e nada guardado ainda") no lugar do botão.
 */
export function Agenda() {
  const { motor } = useTecnico();
  const fila = useFila();
  const [r, setR] = useState<ListaAgenda | null>(null);
  const [atualizando, setAtualizando] = useState(false);
  // P-13: os trechos que o técnico pediu nesta tela (somem ao sair dela: a Agenda abre sempre nos 14 dias)
  const [frente, setFrente] = useState<{ desde: number; r: ListaAgenda }[]>([]);
  const [antes, setAntes] = useState<ListaAgenda | null>(null);
  const [falta, setFalta] = useState<{ trecho: TrechoAgenda; r: ListaAgenda } | null>(null);
  const [buscando, setBuscando] = useState<TrechoAgenda["tipo"] | null>(null);
  const pedidos = useRef<{ frente: number[]; antes: boolean }>({ frente: [], antes: false });
  const baixarTrecho = useCallback((t: TrechoAgenda) => motor!.baixarLista<RespostaAgenda>(chaveDoTrecho(t), urlDoTrecho(t)), [motor]);
  const carregar = useCallback(async () => {
    if (!motor) return;
    setAtualizando(true);
    // "Atualizar" (e a volta do sinal) atualiza também os trechos já abertos; o que não veio fica como estava
    const { frente: desdes, antes: comAntes } = pedidos.current;
    const [base, mais, anteriores] = await Promise.all([
      motor.baixarLista<RespostaAgenda>("agenda", URL_AGENDA),
      Promise.all(desdes.map((desde) => baixarTrecho({ tipo: "frente", desde }))),
      comAntes ? baixarTrecho({ tipo: "antes" }) : null,
    ]);
    setR(base);
    if (desdes.length) setFrente((velhos) => velhos.map((v, i) => (mais[i]?.dados ? { desde: v.desde, r: mais[i] } : v)));
    if (anteriores?.dados) setAntes(anteriores);
    setAtualizando(false);
  }, [motor, baixarTrecho]);
  useEffect(() => { void carregar(); }, [carregar]);
  // A9 (auditoria 05/12): os mesmos gatilhos do Meu dia — a Agenda não ficava com a lista velha quando o sinal voltava
  useAtualizarAoVoltar(carregar);

  async function pedirTrecho(t: TrechoAgenda) {
    if (!motor || buscando) return;
    setBuscando(t.tipo);
    const x = await baixarTrecho(t);
    setBuscando(null);
    // Sem sinal e nada guardado (ou erro do servidor): o aviso fica no lugar do botão, com "Tentar de novo"
    if (!x.dados) { setFalta({ trecho: t, r: x }); return; }
    setFalta(null);
    if (t.tipo === "antes") { pedidos.current.antes = true; setAntes(x); }
    else { pedidos.current.frente = [...pedidos.current.frente, t.desde]; setFrente((f) => [...f, { desde: t.desde, r: x }]); }
  }

  const d = r?.dados;
  // A visita encerrada sem concluir também sai da Agenda na hora (a regra do Meu dia)
  const daAgenda = (l: CartaoTela[]) => l.filter((c) => !visitaEncerradaAqui(c.atividadeId, fila, r?.baixadoEm) && !devolvidaAqui(fila, c.atividadeId, r?.baixadoEm));
  const anteriores = daAgenda(d?.anteriores ?? []);
  const dias = juntarDiasAgenda(d?.dias ?? [], frente.map((f) => f.r.dados?.dias ?? []))
    .map((g) => ({ ...g, atividades: daAgenda(g.atividades) })).filter((g) => g.atividades.length || g.dia === chaveDiaBR(agoraMs()));
  const hoje = chaveDiaBR(agoraMs());
  const passados = antes ? diasAnteriores(antes.dados?.dias ?? [], hoje) : [];
  const desdeMais = proximoDesde(frente.length);
  const maisDoAparelho = frente.find((f) => f.r.doAparelho && f.r.baixadoEm)?.r;
  const todas = [...anteriores, ...dias.flatMap((g) => g.atividades), ...passados.flatMap((g) => g.atividades)];
  const guardados = useGuardados(todas.map((c) => c.atividadeId));
  const comentarios = useComentariosNovos(todas);
  useRestaurarRolagem(!!r);
  const semSinal = motor?.atual.situacao === "offline";
  // A faixa da semana e os dias sem OS cobrem o que já foi carregado: de hoje (ou 7 dias antes, com "Dias anteriores")
  // até o último dia dos trechos pedidos
  const ate = somarDias(hoje, diasDaAgenda(frente.length) - 1);
  const de = antes ? somarDias(hoje, -7) : hoje;
  const contagem = new Map([...dias, ...passados].map((g) => [g.dia, g.atividades.length]));
  const blocos = blocosDaAgenda(dias, hoje, ate, hoje);
  return (
    <div className="space-y-3" data-vista="agenda">
      <header className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="text-2xl font-bold text-ink">Agenda</h1>
          <p className="text-sm font-semibold text-ink-muted" data-periodo-agenda>{diasDaAgenda(frente.length)} dias</p>
        </div>
        <AvisoAparelho baixadoEm={r?.baixadoEm ?? null} doAparelho={r?.doAparelho} onAtualizar={carregar} atualizando={atualizando} />
      </header>
      {d && d.tecnico && <FaixaSemana hoje={hoje} contagem={contagem} de={de} ate={ate} />}
      {!r && <div className={cn(CARTAO, "h-72 animate-pulse")} data-carregando aria-busy="true" />}
      {/* A9: sem sinal (ou erro do servidor) e nada guardado — antes, a tela ficava em branco */}
      {r && !d && <SemNadaGuardado oQue="a sua agenda" erro={r.erro} semSinal={motor?.atual.situacao === "offline"} onTentar={carregar} atualizando={atualizando} />}
      {d?.aviso && <AvisoDaLista aviso={d.aviso} data-aviso-agenda />}
      {/* Varredura g1-13: as em andamento de outro dia, no topo — o mesmo grupo do Meu dia (antes sumiam da Agenda) */}
      {anteriores.length > 0 && (
        <section className="space-y-1.5" data-agenda-anteriores>
          <h2 className={cn(TITULO_GRUPO, "flex items-baseline gap-2")}>
            <span>Começadas antes</span>
            <span className="ml-auto tabular-nums" data-contador-dia>{anteriores.length} OS</span>
          </h2>
          <ul className={LISTA_OS}>
            {anteriores.map((c) => <LinhaOs key={c.atividadeId} c={c} fila={fila} mostrarDia guardado={guardados.get(c.atividadeId)} listaEm={r?.baixadoEm} comentariosNovos={comentarios.get(c.atividadeId)} />)}
          </ul>
        </section>
      )}
      {/* Varredura g1-14: o cabeçalho já diz "Agenda" e "14 dias" */}
      {d && d.tecnico && !dias.length && !anteriores.length && (
        <div className={CARTAO}><PrimeiraVez compacto frase="Nenhuma OS agendada." data-agenda-vazia /></div>
      )}
      {/* P-17: no grupo de hoje, a mesma próxima do Meu dia (com outra OS em andamento, também as começadas antes, não há) */}
      {/* Direção A: os dias sem OS entram na lista como uma linha discreta (os seguidos, juntos); sem nenhuma OS no período,
          fica o "Nenhuma OS agendada" acima */}
      {dias.length > 0 && blocos.map((b) => b.tipo === "dia"
        ? <DiaDaAgenda key={b.g.dia} g={b.g} fila={fila} guardados={guardados} listaEm={r?.baixadoEm} comentarios={comentarios} anteriores={b.g.dia === hoje ? anteriores : undefined} />
        : <DiasSemOs key={b.de} de={b.de} ate={b.ate} dias={b.dias} hoje={hoje} />)}
      {maisDoAparelho && <GuardadoAs lista={maisDoAparelho} data-origem-mais="aparelho" />}

      {/* P-13: no fim da lista, os dois pedidos numa caixa só; cada um some quando não há mais o que pedir */}
      {d && d.tecnico && (desdeMais !== null || !antes) && (
        <div className={BARRA_DIVIDIDA} data-agenda-mais>
          {desdeMais !== null && (
            <button type="button" onClick={() => void pedirTrecho({ tipo: "frente", desde: desdeMais })} disabled={!!buscando} data-ver-mais-dias={desdeMais} className={ACAO_AGENDA}>
              {buscando === "frente" && <RefreshCw className="w-4 h-4 animate-spin" aria-hidden />} Ver mais 14 dias
            </button>
          )}
          {!antes && (
            <button type="button" onClick={() => void pedirTrecho({ tipo: "antes" })} disabled={!!buscando} data-ver-dias-anteriores className={ACAO_AGENDA}>
              {buscando === "antes" && <RefreshCw className="w-4 h-4 animate-spin" aria-hidden />} Dias anteriores
            </button>
          )}
        </div>
      )}
      {falta && (
        <SemNadaGuardado oQue={falta.trecho.tipo === "antes" ? "os dias anteriores" : "mais 14 dias"} erro={falta.r.erro} semSinal={semSinal}
          onTentar={() => void pedirTrecho(falta.trecho)} atualizando={!!buscando} />
      )}

      {/* P-13: os 7 dias de antes, do mais recente (ontem) para trás, no mesmo desenho dos dias da Agenda */}
      {antes && (
        <section className="space-y-3 pt-2" data-agenda-dias-anteriores>
          <div className="space-y-0.5">
            <h2 className="px-1 text-base font-bold text-ink">Dias anteriores</h2>
            <GuardadoAs lista={antes} data-origem-anteriores="aparelho" />
          </div>
          {passados.length
            ? passados.map((g) => <DiaDaAgenda key={g.dia} g={g} fila={fila} guardados={guardados} listaEm={antes.baixadoEm} comentarios={comentarios} passado />)
            : <div className={CARTAO}><PrimeiraVez compacto frase="Nenhuma OS nos 7 dias anteriores." data-anteriores-vazio /></div>}
        </section>
      )}
    </div>
  );
}
