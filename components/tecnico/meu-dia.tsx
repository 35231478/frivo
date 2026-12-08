"use client";

import { AvisoOutroAparelho, FaixasSaiuDoDia } from "@/components/tecnico/saiu-do-dia";
import { CABECALHO_ANTES, idsParaConferir, type SaidaDoDia } from "@/lib/tecnico/saiu-do-dia";
import { pausaDoCartao } from "@/lib/pausas/regras";
import { ComissoesDoDia } from "@/components/tecnico/comissoes-do-dia";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ChevronDown, Phone, RefreshCw } from "lucide-react";
import { BarraTipo, LinhasIdentidadeOs } from "@/components/tecnico/identidade-os";
import { linkTelefone } from "@/lib/tecnico/topo-os";
import { pedirMovimento } from "@/lib/tecnico/orientacao-foto";
import { cn } from "@/lib/utils";
import { irPara, useRestaurarRolagem, useTecnico } from "@/components/tecnico/contexto";
import { ACAO_ICONE, BotaoRota, RotaSemEndereco } from "@/components/tecnico/rota";
import { BARRA_ATALHOS } from "@/components/tecnico/atalho-dia";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { contadorDoDia, dataCurtaBR, dataCurtaDaChave, estadoDaLinha, identidadeDaOs, progressoDoDia, semTravessao, textoEquipamentos, textoPrazoApp } from "@/lib/tecnico/linha-os";
import { OQueLevarDoDia } from "@/components/tecnico/o-que-levar";
import { RegistroAviso, useAcoesDeChegada, useAgora, useWhatsappAviso } from "@/components/tecnico/aviso-cliente";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";
import { CATALOGO_RECENTE_MS, RETRATO_RECENTE_MS, type MotorSync } from "@/lib/tecnico/offline/motor";
import { descricaoParaApp } from "@/lib/tecnico/cartao";
import { guardadoDoRetrato, situacaoDoCartao, type Guardado } from "@/lib/tecnico/chegada";
import { BotaoQrEquipamento } from "@/components/tecnico/qr-equipamento";
import { AvisosDoDia, andamentoDoCartao, type DadosAndamento } from "@/components/tecnico/andamento";
import { duracaoTexto } from "@/lib/tecnico/andamento";
import { useComentariosNovos } from "@/components/tecnico/comentarios";
import { BotaoLancarDespesa } from "@/components/tecnico/despesas";
import { BARRA_DIVIDIDA, CARTAO, TITULO_GRUPO } from "@/components/tecnico/grade";
import { chaveDoTrecho, diasAnteriores, diasDaAgenda, juntarDiasAgenda, proximoDesde, urlDoTrecho, type TrechoAgenda } from "@/lib/tecnico/agenda";
import { Dica } from "@/components/ui/dica";
import { chaveDiaBR, diaCivilDeChave, diasAteDiaCivil, horaBR } from "@/lib/fuso";
import { prazoParaOTecnico } from "@/lib/os/prazo-execucao";
import { EVENTO_DIA_GUARDADO } from "@/lib/tecnico/chegada-gps";
import { FotosVeiculoDoDia } from "@/components/tecnico/fotos-veiculo-app";
import type { PedidoFotosApp } from "@/lib/veiculos/pedido-fotos";
/** Prioridades que merecem destaque na linha */
const PRIORIDADE: Record<string, string> = { ALTA: "Prioridade alta", URGENTE: "Urgente", CRITICO: "Crítica" };
/** O espaço dos ícones de ação (44 px cada) à direita do nome e do endereço */
const RECUO_ICONES = ["", "pr-11", "pr-[88px]", "pr-[132px]"] as const;

const horaBaixada = (ms: number | null) => (ms ? horaBR(ms) : null);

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

/**
 * O que o técnico lê antes de sair: o que o cliente pediu ao abrir o chamado (ou a descrição do
 * serviço, na OS aberta pelo escritório) e a orientação do escritório. Com "Exibir dados do cliente"
 * desligado o texto do serviço continua; sai a identidade de quem pediu (lib/tecnico/cartao).
 */
export function DetalhesServico({ c, seVazio }: { c: CartaoTela; /** Texto quando não há nada escrito (sem ele, nada aparece) */ seVazio?: string }) {
  const { config } = useTecnico();
  const descricao = descricaoParaApp(c.descricao, config);
  const orientacao = (c.orientacao ?? "").trim();
  if (!descricao && !orientacao) return seVazio ? <p className="text-sm text-ink-muted" data-sem-detalhes>{seVazio}</p> : null;
  // Rótulo de seção sem maiúsculas gritadas (docs/padrao-visual-app-tecnico.md)
  const titulo = ROTULO_DETALHE;
  return (
    <div className="space-y-3" data-detalhes-servico>
      {descricao && (
        <div>
          {/* Varredura g1-10: os mesmos rótulos da tela da OS (os-moldura): "Problema relatado" / "O que fazer" */}
          <h4 className={titulo}>{c.chamado ? "Problema relatado" : "O que fazer"}</h4>
          <p className="text-sm text-ink whitespace-pre-line break-words" data-descricao>{descricao}</p>
        </div>
      )}
      {orientacao && (
        <div>
          <h4 className={titulo}>Orientação do escritório</h4>
          <p className="text-sm text-ink whitespace-pre-line break-words" data-orientacao>{orientacao}</p>
        </div>
      )}
    </div>
  );
}

const diaMes = (dia: string) => dia.split("-").reverse().slice(0, 2).join("/");

/** Rótulo de seção dos detalhes (sem maiúsculas gritadas) */
const ROTULO_DETALHE = "text-xs font-semibold text-ink-muted";

/**
 * T1 (2): a OS aberta na própria linha do Meu dia — o essencial para decidir sem entrar: o que fazer (inteiro), o
 * local (unidade e endereço), o contato (ligar) e os equipamentos (nome, TAG e ambiente; do retrato guardado no
 * aparelho — sem ele, a contagem). Respeita "Exibir dados do cliente" e "Exibir contatos do cliente".
 */
export function DetalhesNaLinha({ c, equipamentos }: { c: CartaoTela; equipamentos?: Guardado["listaEquipamentos"] }) {
  const { config } = useTecnico();
  const verDados = config.exibirDadosCliente;
  const tel = config.exibirContatosCliente ? linkTelefone(c.telefone) : null;
  return (
    <div className="pl-[76px] pr-4 pb-3 space-y-3 text-sm" data-detalhes-linha={c.atividadeId}>
      <DetalhesServico c={c} seVazio="Sem descrição" />
      {verDados && (c.unidade || c.endereco) && (
        <section data-detalhe-local>
          <h4 className={ROTULO_DETALHE}>Local</h4>
          {c.unidade && <p className="font-semibold text-ink break-words">{c.unidade}</p>}
          {c.endereco && <p className="text-ink break-words">{semTravessao(c.endereco)}</p>}
        </section>
      )}
      {tel && (
        <section data-detalhe-contato>
          <h4 className={ROTULO_DETALHE}>Contato</h4>
          <a href={tel} className="inline-flex items-center gap-1.5 font-semibold text-primary-700 touch-target" data-ligar-linha><Phone className="w-4 h-4" aria-hidden /> {c.telefone}</a>
        </section>
      )}
      {c.equipamentos > 0 && (
        <section data-detalhe-equipamentos>
          <h4 className={ROTULO_DETALHE}>Equipamentos</h4>
          {equipamentos?.length
            // Varredura g1-12: a mesma linha da lista da OS (lib/tecnico/equipamento-na-lista): a sala e, embaixo, o tipo, a
            // marca e o QR (sem QR, a TAG), sem repetir a sala
            ? <ul className="space-y-1">{equipamentos.map((e) => (
              <li key={e.id} className="text-ink leading-snug" data-equip-linha-detalhe={e.id}>
                <span className="block font-semibold break-words" data-sala-detalhe>{e.sala}</span>
                {e.curto && <span className="block text-ink-muted break-words" data-ident-detalhe>{e.curto}</span>}
              </li>
            ))}</ul>
            : <p className="text-ink">{textoEquipamentos(c.equipamentos)}</p>}
        </section>
      )}
    </div>
  );
}
/**
 * A LINHA da OS no Meu dia e na Agenda (docs/padrao-visual-app-tecnico.md): horário à esquerda; cliente, endereço e o serviço,
 * uma linha cada; a barra de cor do estado na lateral; as ações de ícone (Como chegar, Câmera) na própria linha, com
 * toque de 44 px. Tocar na linha abre a OS (antes do "Cheguei", só leitura; o rodapé da OS tem "A caminho" e
 * "Cheguei"). A PRÓXIMA OS se destaca pelo peso do texto e traz o "Cheguei" (a ação principal, a única na cor do
 * Frivo) e o "A caminho" ao lado — a mesma ordem do rodapé da OS (C1, auditoria 05/12).
 */
export function LinhaOs({ c, fila, mostrarDia, proxima, guardado, listaEm, depoisDeChegar, comentariosNovos = 0, andamento }: {
  c: CartaoTela; fila: OperacaoFila[]; mostrarDia?: boolean;
  /** A primeira OS do dia ainda por concluir; P-17: nenhuma enquanto outra OS está em andamento (resumoDoDia) */ proxima?: boolean;
  depoisDeChegar?: { e?: string | null; inc?: string | null }; comentariosNovos?: number;
  guardado?: Guardado | null; listaEm?: number | null;
  /** Varredura g1-01: o limite da empresa — a OS esquecida em andamento mostra há quanto tempo no estado ("há 5 h") */
  andamento?: DadosAndamento | null;
}) {
  const { config } = useTecnico();
  const agora = useAgora();
  const { status, estado, entra, aCaminho, chegou } = situacaoDoCartao(c, fila, { guardado, listaEm, agora });
  const { chegar, aCaminho: aCaminhoAgora, tocando, futuro } = useAcoesDeChegada(c, depoisDeChegar);
  const pausa = status === "EM_ANDAMENTO" ? pausaDoCartao(c.atividadeId, c.pausa, fila) : null;
  const esquecida = !pausa ? andamentoDoCartao(c, fila, andamento, agora) : null;
  const tempoEsquecida = esquecida?.alerta ? `há ${duracaoTexto(esquecida.minutos)}` : null;
  const est = estadoDaLinha({ estado, status, pausada: !!pausa, prazo: c.prazo, agora });
  const prazo = prazoParaOTecnico({ statusAtividade: status, prazo: c.prazo }, new Date(agora));
  // "Exibir dados do cliente" desligado: sem nome, unidade, endereço nem rota (lib/tecnico/cartao)
  const verDados = config.exibirDadosCliente;
  const rota = verDados ? c.rota : null;
  const semEndereco = verDados && !c.rota && !!c.cliente;
  const encerrada = estado === "concluida" || estado === "cancelada";
  const registro = estado === "chegou" && chegou ? { evento: "CHEGOU" as const, aviso: chegou } : estado === "a-caminho" && aCaminho ? { evento: "A_CAMINHO" as const, aviso: aCaminho } : null;
  const whatsapp = useWhatsappAviso(guardado?.avisoCliente, registro?.evento ?? null);
  // T1 (14): tipo de OS (com a cor do tipo), a localização inteira e, menor, o cliente e os equipamentos
  const id = identidadeDaOs(c, { verDados });
  // T1 (2): o ícone de detalhes abre a OS ali mesmo (o que fazer inteiro, local, contato, equipamentos)
  const [aberta, setAberta] = useState(false);
  const materiais = !encerrada && config.oQueLevar ? c.materiais?.length ?? 0 : 0;
  const apagada = encerrada;
  // Os detalhes que antes eram pílulas: texto simples, separados por espaço (sem "·")
  const extras: { chave: string; texto: string; forte?: boolean; classe?: string; dados: Record<string, string | number> }[] = [];
  // Prazo e urgência vêm logo depois do estado, na mesma linha dele (se faltar espaço, quem desce é o nº da OS)
  // Um formato só para o prazo (textoPrazoApp): "Prazo 07/12", "Vence hoje", "Atrasada 2 dias" — A18: o âmbar é SÓ
  // do prazo (vence hoje) e o vermelho do atrasado, no texto dele (o mesmo tom do SeloPrazo do topo da OS)
  if (prazo) extras.push({ chave: "prazo", texto: textoPrazoApp(prazo), forte: prazo.situacao !== "NO_PRAZO", classe: TEXTO_PRAZO[prazo.situacao], dados: { "data-prazo": prazo.situacao } });
  if (PRIORIDADE[c.prioridade]) extras.push({ chave: "prioridade", texto: PRIORIDADE[c.prioridade], forte: true, dados: { "data-prioridade": c.prioridade } });
  // A18: o motivo da pausa vai junto do "Pausada", em cinza (PontoEstado › detalhe)
  if (c.visita) extras.push({ chave: "visita", texto: `Visita ${c.visita.numero} de ${c.visita.total}`, dados: { "data-visita": c.visita.numero } });
  if (c.obra) extras.push({ chave: "obra", texto: c.obra.etapa ? `${c.obra.numero} ${c.obra.etapa}` : c.obra.numero, dados: { "data-obra-cartao": c.obra.numero } });
  if (materiais) extras.push({ chave: "materiais", texto: materiais === 1 ? "1 material" : `${materiais} materiais`, dados: { "data-materiais-cartao": materiais } });
  // (na próxima OS, o porquê inteiro fica junto do "Cheguei", logo abaixo; no dia futuro não há "Cheguei": fica aqui)
  if (c.aguardandoPedido && !entra && (!proxima || futuro)) extras.push({ chave: "pedido", texto: "Aguardando pedido", forte: true, dados: { "data-linha-aguardando-pedido": 1 } });
  // Varredura g1-19: o "N a enviar" saiu da linha (o indicador do topo já conta o que está no aparelho)
  if (comentariosNovos > 0) extras.push({ chave: "coment", texto: comentariosNovos === 1 ? "1 comentário novo" : `${comentariosNovos} comentários novos`, forte: true, dados: { "data-cartao-comentarios": comentariosNovos } });
  // Os ícones de ação ficam no canto de cima, ao lado do nome e do endereço; as linhas de baixo usam a largura toda
  const icones = 1 + (entra && !encerrada ? 1 : 0) + (rota || (semEndereco && !encerrada) ? 1 : 0);
  const recuoIcones = RECUO_ICONES[icones];

  return (
    <li className="relative" data-cartao={c.atividadeId} data-estado={estado} data-tom={est.tom} data-proxima={proxima || undefined}>
      {/* A18: a barra fina à esquerda é a cor do TIPO de OS (exceção registrada em docs/design-system.md); o estado é o
          ponto com o rótulo, na linha de baixo */}
      <BarraTipo cor={id.cor} />
      <div className="relative">
        <button type="button" data-corpo-cartao onClick={() => irPara({ ver: "os", a: c.atividadeId })}
          className="w-full min-w-0 flex gap-3 pl-4 pr-3 py-2.5 text-left active:bg-surface-alt touch-target">
          <span className="w-12 shrink-0 leading-tight">
            <span className={cn("block tabular-nums", proxima ? "text-base font-bold text-ink" : "text-sm font-semibold", apagada ? "text-ink-muted" : "text-ink")} data-hora>{c.hora ?? "Sem hora"}</span>
            {c.hora && c.duracaoMin ? <span className="block text-xs text-ink-muted tabular-nums">{c.duracaoMin} min</span> : null}
            {mostrarDia && c.dia && <span className="block text-xs text-ink-muted tabular-nums">{diaMes(c.dia)}</span>}
          </span>
          <span className="min-w-0 flex-1 leading-snug">
            {/* T1 (14): 1ª o tipo de OS com a cor dele; 2ª a localização inteira; 3ª, menor, o cliente e os equipamentos.
                O mesmo desenho do topo da OS (components/tecnico/identidade-os) */}
            <LinhasIdentidadeOs id={id} destaque={proxima} apagada={apagada} recuo={recuoIcones} titulo={c.titulo} />
            {semEndereco && <span className="block text-sm text-ink-subtle" data-aviso-sem-endereco>Sem endereço no cadastro</span>}
            {/* O estado com o ponto (A18: verde pulsando só com o cronômetro correndo; pausada em cinza, com o motivo),
                o prazo e a urgência na MESMA linha; o nº da OS à direita, discreto, e é ele que desce quando não cabe */}
            <span className="flex flex-wrap items-baseline gap-x-3 text-xs" data-estado-linha>
              <PontoEstado tom={est.tom} rotulo={est.rotulo} pulsa={est.pulsa} detalhe={pausa?.motivo ?? tempoEsquecida} className="whitespace-nowrap self-center" data-status={status}
                data-pausa-linha={pausa?.motivo} data-tempo-andamento={tempoEsquecida ?? undefined} />
              {extras.map((x) => <span key={x.chave} className={cn("whitespace-nowrap", x.forte ? "font-semibold" : "", x.classe ?? (x.forte ? "text-ink" : "text-ink-muted"))} {...x.dados}>{x.texto}</span>)}
              <span className="ml-auto shrink-0 text-ink-subtle tabular-nums" data-os-linha>{c.osNumero}</span>
            </span>
          </span>
        </button>
        {/* As ações de ícone da linha (44 px): Câmera depois de chegar e Como chegar, no canto de cima */}
        <span className="absolute top-1.5 right-1 flex items-center">
          <span className="flex items-center" data-acoes-cartao>
            {entra && !encerrada && (
              <button type="button" onClick={() => { void pedirMovimento(); irPara({ ver: "os", a: c.atividadeId, cam: true }); }} data-camera-cartao aria-label="Câmera"
                className={cn(ACAO_ICONE, "text-primary-700 active:bg-surface-alt")}>
                <Camera className="w-5 h-5" aria-hidden />
              </button>
            )}
            {rota ? <BotaoRota rota={rota} icone /> : semEndereco && !encerrada && <RotaSemEndereco icone />}
          </span>
          {/* T1 (2): os detalhes abrem na própria linha (o essencial, sem entrar na OS) */}
          <button type="button" onClick={() => setAberta((v) => !v)} aria-expanded={aberta} aria-label={aberta ? "Fechar detalhes" : "Detalhes da OS"} data-detalhes-cartao
            className={cn(ACAO_ICONE, "text-ink-muted active:bg-surface-alt")}>
            <ChevronDown className={cn("w-5 h-5 transition-transform", aberta && "rotate-180")} aria-hidden />
          </button>
        </span>
      </div>
      {aberta && <DetalhesNaLinha c={c} equipamentos={guardado?.listaEquipamentos} />}

      {registro && (
        <div className="flex items-center gap-2 pl-[76px] pr-1 pb-2 -mt-1" data-registro-cartao>
          <RegistroAviso evento={registro.evento} aviso={registro.aviso} agora={agora} linha className="flex-1" />
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" data-aviso-whatsapp={registro.evento} aria-label="Avisar pelo WhatsApp"
              className="shrink-0 px-3 text-sm font-semibold text-primary-700 inline-flex items-center justify-center touch-target">WhatsApp</a>
          )}
        </div>
      )}

      {/* A próxima OS, antes de chegar: o "Cheguei" (principal) e o "A caminho" (opcional, some depois do toque).
          N4 (decisão do Edione): na Agenda, a próxima de um DIA FUTURO fica sem os dois (o dia já está no rótulo do grupo) */}
      {proxima && !entra && !futuro && (
        <div className="pl-[76px] pr-4 pb-3 space-y-1" data-acoes-cartao>
          {c.aguardandoPedido && (
            <p className="text-xs font-semibold text-ink" data-cartao-aguardando-pedido>
              Aguardando pedido do cliente: o escritório precisa informar o pedido antes do início.
            </p>
          )}
          <div className="flex items-center gap-2">
            <button type="button" onClick={chegar} disabled={!!tocando} data-aviso="CHEGOU" data-cheguei
              className="flex-1 min-h-[44px] rounded-card bg-acento text-white text-sm font-bold active:bg-acento-hover disabled:opacity-60 touch-target">
              Cheguei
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
function useGuardados(ids: string[]): Map<string, Guardado> {
  const { motor, estado } = useTecnico();
  const [guardados, setGuardados] = useState<Map<string, Guardado>>(() => new Map());
  const chave = ids.join(",");
  useEffect(() => {
    if (!motor || !chave) return;
    let vivo = true;
    // T1 (4): com a fila de cada OS, o card sabe também quantos equipamentos já estão resolvidos (a barra do dia)
    void Promise.all(chave.split(",").map(async (id) => {
      const [g, fila] = await Promise.all([motor.banco.retrato(id), motor.banco.filaDaAtividade(id)]);
      return g ? [g.atividadeId, guardadoDoRetrato(g.retrato, g.salvoEm, fila)] as const : null;
    })).then((lista) => {
      if (vivo) setGuardados(new Map(lista.filter((x): x is NonNullable<typeof x> => !!x)));
    });
    return () => { vivo = false; };
  }, [motor, chave, estado.versao]);
  return guardados;
}

/** Varredura g1-50: o porquê do "não está ligado a um técnico ativo" (o único aviso das listas), no (i) */
export const PORQUE_SEM_TECNICO = "O app liga o login ao técnico pelo mesmo e-mail no cadastro de Colaboradores. O escritório confere esse cadastro.";
function AvisoDaLista({ aviso, ...dados }: { aviso: string } & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <p className="rounded-card bg-surface-alt border border-surface-border p-4 text-sm text-ink" {...dados}>
      {aviso}{" "}<Dica rotulo="Por quê" lado="esquerda" texto={PORQUE_SEM_TECNICO} />
    </p>
  );
}

interface RespostaMeuDia {
  tecnico: { id: string; nome: string } | null; aviso?: string; dia: string | null; atividades: CartaoTela[]; anteriores: CartaoTela[];
  /** Atividade esquecida em andamento: limite da empresa e jornada (ausente em listas antigas) */
  andamento?: DadosAndamento;
  /** D9 — as OS que o escritório tirou do dia (dos ids que o aparelho tinha); ausente em listas antigas */
  saidas?: SaidaDoDia[];
  /** D11 — o outro aparelho deu notícia de gravação sem enviar */
  outroAparelho?: { pendentes: number; em: string; umAparelho: boolean } | null;
  /** Fotos do veículo pelo app: os pedidos abertos do escritório ("Pedir fotos ao responsável"); ausente em listas antigas */
  pedidosFotos?: PedidoFotosApp[];
}
interface RespostaAgenda {
  tecnico: { id: string; nome: string } | null; aviso?: string; dias: { dia: string; atividades: CartaoTela[] }[];
  /** Varredura g1-13: as em andamento de outro dia, as mesmas "Começadas antes" do Meu dia (ausente em listas antigas) */
  anteriores?: CartaoTela[];
  /** P-13: o período da resposta (o primeiro e o último dia); ausente em listas antigas */
  periodo?: { desde: number; dias: number; de: string; ate: string };
}

function useFila() {
  const { motor, estado } = useTecnico();
  const [fila, setFila] = useState<OperacaoFila[]>([]);
  useEffect(() => { motor?.banco.fila().then(setFila); }, [motor, estado.versao]);
  return fila;
}

function AvisoAparelho({ baixadoEm, doAparelho, onAtualizar, atualizando }: { baixadoEm: number | null; doAparelho?: boolean; onAtualizar: () => void; atualizando: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
      {/* Sem sinal (ou servidor fora): diz que a lista é a que ficou guardada, e de que horas */}
      <span data-origem={doAparelho && baixadoEm ? "aparelho" : undefined}>{baixadoEm ? `${doAparelho ? "Guardado no aparelho, atualizado" : "Atualizado"} às ${horaBaixada(baixadoEm)}` : ""}</span>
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
    <div className={cn(CARTAO, "p-6 text-center space-y-2")} data-sem-dados={t.causa}>
      <p className="font-semibold text-ink">{t.titulo}</p>
      <p className="text-sm text-ink-muted">{t.texto}</p>
      <button type="button" onClick={onTentar} disabled={atualizando} className="text-sm font-semibold text-primary-700 inline-flex items-center justify-center gap-1 px-3 touch-target"><RefreshCw className={cn("w-4 h-4", atualizando && "animate-spin")} /> Tentar de novo</button>
    </div>
  );
}

/** O sinal voltou, ou o técnico voltou para o app (saiu do mapa/telefone): a lista se atualiza sozinha (Meu dia e Agenda) */
function useAtualizarAoVoltar(carregar: () => void | Promise<void>) {
  useEffect(() => {
    const aoVoltar = () => { if (document.visibilityState === "visible") void carregar(); };
    window.addEventListener("online", aoVoltar);
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { window.removeEventListener("online", aoVoltar); document.removeEventListener("visibilitychange", aoVoltar); };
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
export function barraDoDia(atividades: CartaoTela[], fila: OperacaoFila[], guardados: Map<string, Guardado>, listaEm: number | null, agora: number = Date.now()) {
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
 * fila) volta a Agendada: não conta (a mesma regra das OS simultâneas, lib/tecnico/simultaneas-aparelho).
 */
export function emAndamentoAgora(c: CartaoTela, fila: OperacaoFila[], op: LeituraDoAparelho = {}): boolean {
  if (situacaoLocal(c, fila, op).status !== "EM_ANDAMENTO") return false;
  if (fila.some((o) => o.atividadeId === c.atividadeId && o.estado !== "enviada" && o.tipo === "naoConcluida")) return false;
  return !pausaDoCartao(c.atividadeId, c.pausa, fila);
}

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
  const candidata = atividades.find((c) => !["CONCLUIDA", "CANCELADA"].includes(situacaoLocal(c, fila, op).status)) ?? null;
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
  if (erro) return { causa: "erro", titulo: `Não foi possível baixar ${oQue}`, texto: `${erro} Toque em Tentar de novo.` };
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

/** "Meu dia": as OS de hoje atribuídas a mim, em ordem de horário — abre sem sinal (fica no aparelho). */
export function MeuDia() {
  const { motor, usuario, capturarPosicao } = useTecnico();
  const fila = useFila();
  const [r, setR] = useState<{ dados: RespostaMeuDia | null; baixadoEm: number | null; doAparelho: boolean; erro?: string } | null>(null);
  const [atualizando, setAtualizando] = useState(false);

  const carregar = useCallback(async () => {
    if (!motor) return;
    // Abrir o Meu dia é um dos momentos em que o app envia a localização (só com o rastreamento ligado)
    capturarPosicao("ABRIU_APP");
    setAtualizando(true);
    // D9: os ids que o aparelho tinha hoje vão junto (o servidor diz quais saíram do dia e por quê) — calculados da lista
    // que o motor já lê do aparelho, sem esperar outra leitura antes de pedir
    const x = await motor.baixarLista<RespostaMeuDia>("meuDia", "/api/tecnico/meu-dia", (guardada) => {
      const antes = idsParaConferir(guardada, chaveDiaBR(new Date()));
      return antes.length ? { [CABECALHO_ANTES]: antes.join(",") } : undefined;
    });
    setR(x);
    setAtualizando(false);
    // Chegada pelo GPS: a lista nova está guardada no aparelho (a pergunta "Chegou a…?" relê na hora)
    if (!x.doAparelho) window.dispatchEvent(new Event(EVENTO_DIA_GUARDADO));
    // Deixa cada OS do dia pronta para abrir sem sinal
    // (g1-07: a OS guardada há poucos minutos não é rebaixada a cada volta ao app; abrir a OS busca a cópia nova)
    if (!x.doAparelho && x.dados) void motor.prepararSemSinal([...x.dados.atividades, ...x.dados.anteriores].map((c) => c.atividadeId), { recenteMs: RETRATO_RECENTE_MS });
    // A20 (auditoria 05/12): com o dia fresco do servidor, sai do aparelho o que já subiu de OS fora do dia e da Agenda
    if (!x.doAparelho && x.dados) void faxinaDoAparelho(motor, [...x.dados.atividades, ...x.dados.anteriores].map((c) => c.atividadeId));
    // …e o catálogo de materiais, para lançar o material usado sem sinal (só quem grava a execução)
    // (g1-07: uma vez por dia; a tela de materiais busca o atual quando abre)
    if (!x.doAparelho && x.dados?.atividades.length && usuario.podeGravar) void motor.listaRecente("catalogo", "/api/tecnico/catalogo", CATALOGO_RECENTE_MS);
  }, [motor, capturarPosicao, usuario.podeGravar]);
  useEffect(() => { void carregar(); }, [carregar]);
  useAtualizarAoVoltar(carregar);

  const d = r?.dados;
  const guardados = useGuardados([...(d?.anteriores ?? []), ...(d?.atividades ?? [])].map((c) => c.atividadeId));
  const comentarios = useComentariosNovos([...(d?.anteriores ?? []), ...(d?.atividades ?? [])]);
  const resumo = resumoDoDia(d?.atividades ?? [], fila, d?.anteriores ?? [], { guardados, listaEm: r?.baixadoEm });
  const contador = d && d.tecnico ? contadorDoDia(resumo.total, resumo.concluidas) : null;
  const barra = barraDoDia(d?.atividades ?? [], fila, guardados, r?.baixadoEm ?? null);
  const pct = Math.round(barra.fracao * 100);
  // T1 (19): voltar de uma OS reabre a lista onde ela estava
  useRestaurarRolagem(!!r);
  return (
    <div className="space-y-3" data-vista="dia">
      {/* T1 (4): o cabeçalho mais baixo — a data curta e o contador numa linha; a barra (só com algo a contar) e, discreta,
          a hora da lista (sem saudação nem frase) */}
      <header className="space-y-1">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="text-xl font-bold text-ink leading-tight" data-data-dia>{dataCurtaBR()}</h1>
          {contador && <p className="text-sm font-semibold text-ink tabular-nums" data-resumo-dia>{contador}</p>}
        </div>
        {/* Varredura g1-03/g1-18: só a barra (o "%" ao lado media outra coisa que o contador), na cor do Frivo como a do
            primeiro acesso (o verde é de Normal/feito) */}
        {barra.mostrar && (
          <div className="h-1.5 rounded-full bg-surface-linha overflow-hidden" role="progressbar" aria-label="Andamento das OS de hoje" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} data-progresso-dia={pct}>
            <div className="h-full bg-acento rounded-full transition-all" style={{ width: `${pct}%` }} />
          </div>
        )}
        <AvisoAparelho baixadoEm={r?.baixadoEm ?? null} doAparelho={r?.doAparelho} onAtualizar={carregar} atualizando={atualizando} />
      </header>

      {!r && <div className={cn(CARTAO, "h-72 animate-pulse")} data-carregando aria-busy="true" />}
      {r && !d && <SemNadaGuardado oQue="o seu dia" erro={r.erro} semSinal={motor?.atual.situacao === "offline"} onTentar={carregar} atualizando={atualizando} />}
      {d?.aviso && <AvisoDaLista aviso={d.aviso} data-aviso />}

      {/* D11: o outro aparelho ainda tem gravação sem enviar · D9: o que o escritório tirou do dia (até "Entendi") */}
      {d && d.tecnico && <AvisoOutroAparelho outro={r?.doAparelho ? null : d.outroAparelho} />}
      {d && d.tecnico && d.dia && <FaixasSaiuDoDia hoje={d.dia} novas={r?.doAparelho ? undefined : d.saidas} />}

      {/* Atividade esquecida em andamento: uma linha só (com uma OS, o toque abre a OS para concluir) */}
      {d && <AvisosDoDia cartoes={[...d.anteriores, ...d.atividades]} fila={fila} andamento={d.andamento} />}

      {/* Os atalhos do dia, numa linha (cada um some com a opção da empresa desligada):
          QR (abre o equipamento na OS de hoje, ou a ficha) · despesa fora de OS · comissões (a prevista e o que não subiu) */}
      {d && d.tecnico && (
        <div className={BARRA_ATALHOS} data-atalhos-dia>
          <BotaoQrEquipamento atividadeIds={[...d.anteriores, ...d.atividades].map((c) => c.atividadeId)} />
          <BotaoLancarDespesa atalho />
          <ComissoesDoDia />
        </div>
      )}

      {/* Fotos do veículo pelo app: o pedido do escritório ("Fotos do veículo <placa>" e "Fotografar"), sem travar nada */}
      {d && d.tecnico && <FotosVeiculoDoDia pedidos={d.pedidosFotos} />}

      {/* O que carregar no veículo antes de sair: a soma dos materiais previstos das OS ainda por fazer */}
      {d && <OQueLevarDoDia cartoes={[...d.anteriores, ...d.atividades]} fila={fila} dia={d.dia} />}

      {d && d.anteriores.length > 0 && (
        <section className="space-y-1.5">
          <h2 className={TITULO_GRUPO}>Começadas antes</h2>
          <ul className={LISTA_OS}>
            {d.anteriores.map((c) => <LinhaOs key={c.atividadeId} c={c} fila={fila} mostrarDia guardado={guardados.get(c.atividadeId)} listaEm={r?.baixadoEm} comentariosNovos={comentarios.get(c.atividadeId)} andamento={d.andamento} />)}
          </ul>
        </section>
      )}
      {d && d.atividades.length > 0 && (
        <section className="space-y-1.5">
          {d.anteriores.length > 0 && <h2 className={TITULO_GRUPO}>Hoje</h2>}
          <ul className={LISTA_OS}>
            {d.atividades.map((c) => <LinhaOs key={c.atividadeId} c={c} fila={fila} proxima={c.atividadeId === resumo.proxima} guardado={guardados.get(c.atividadeId)} listaEm={r?.baixadoEm} comentariosNovos={comentarios.get(c.atividadeId)} andamento={d.andamento} />)}
          </ul>
        </section>
      )}
      {d && d.tecnico && !d.atividades.length && !d.anteriores.length && (
        <div className={cn(CARTAO, "flex items-center gap-2 pl-4 pr-1 py-1 min-h-[56px]")} data-dia-vazio>
          <p className="min-w-0 flex-1 text-sm font-semibold text-ink">Nenhuma OS hoje</p>
          <button type="button" onClick={() => irPara({ ver: "agenda" })} className="shrink-0 px-3 text-sm font-semibold text-primary-700 touch-target">Agenda</button>
        </div>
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
/** A data curta sem o dia da semana ("22 dez"), para o período */
const dataSemSemana = (dia: string) => dataCurtaDaChave(dia).split(", ")[1] ?? dataCurtaDaChave(dia);

/** Um dia da Agenda: o rótulo ("Hoje Sex, 4 dez" e "3 OS") e as linhas. No dia passado não há "próxima" nem "O que levar". */
function DiaDaAgenda({ g, fila, guardados, listaEm, comentarios, passado, anteriores = [] }: {
  g: GrupoDia; fila: OperacaoFila[]; guardados: Map<string, Guardado>; listaEm: number | null | undefined; comentarios: Map<string, number>; passado?: boolean;
  /** P-17: no dia de hoje, as "Começadas antes" (uma em andamento tira a "próxima", como no Meu dia) */
  anteriores?: CartaoTela[];
}) {
  const n = nomeDia(g.dia);
  const proxima = passado ? null : resumoDoDia(g.atividades, fila, anteriores, { guardados, listaEm }).proxima;
  return (
    <section className="space-y-1.5" data-grupo-dia={g.dia}>
      {/* O dia, separado pelo peso (sem "·"): "Hoje" "Sex, 4 dez" à esquerda e o contador à direita */}
      <h2 className={cn(TITULO_GRUPO, "flex items-baseline gap-2")} data-dia-agenda={g.dia}>
        {n.perto && <span className="text-ink">{n.perto}</span>}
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

/** A hora em que o trecho guardado desceu (o mesmo texto do cabeçalho), quando ele veio do aparelho */
function GuardadoAs({ lista, ...dados }: { lista: { doAparelho: boolean; baixadoEm: number | null } } & Record<`data-${string}`, string | boolean | undefined>) {
  if (!lista.doAparelho || !lista.baixadoEm) return null;
  return <p className="px-1 text-xs text-ink-muted" {...dados}>Guardado no aparelho, atualizado às {horaBaixada(lista.baixadoEm)}</p>;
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
      motor.baixarLista<RespostaAgenda>("agenda", "/api/tecnico/agenda?dias=14"),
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
  const anteriores = d?.anteriores ?? [];
  const dias = juntarDiasAgenda(d?.dias ?? [], frente.map((f) => f.r.dados?.dias ?? []));
  const hoje = chaveDiaBR(new Date());
  const passados = antes ? diasAnteriores(antes.dados?.dias ?? [], hoje) : [];
  const desdeMais = proximoDesde(frente.length);
  const ultimo = frente[frente.length - 1];
  // O último "Ver mais" sem nenhuma OS: diz o período (senão o toque parece não ter feito nada)
  const ultimoVazio = ultimo && !ultimo.r.dados?.dias.length && ultimo.r.dados?.periodo ? ultimo.r.dados.periodo : null;
  const maisDoAparelho = frente.find((f) => f.r.doAparelho && f.r.baixadoEm)?.r;
  const todas = [...anteriores, ...dias.flatMap((g) => g.atividades), ...passados.flatMap((g) => g.atividades)];
  const guardados = useGuardados(todas.map((c) => c.atividadeId));
  const comentarios = useComentariosNovos(todas);
  useRestaurarRolagem(!!r);
  const semSinal = motor?.atual.situacao === "offline";
  return (
    <div className="space-y-3" data-vista="agenda">
      <header className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="text-2xl font-bold text-ink">Agenda</h1>
          <p className="text-sm font-semibold text-ink-muted" data-periodo-agenda>{diasDaAgenda(frente.length)} dias</p>
        </div>
        <AvisoAparelho baixadoEm={r?.baixadoEm ?? null} doAparelho={r?.doAparelho} onAtualizar={carregar} atualizando={atualizando} />
      </header>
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
        <p className={cn(CARTAO, "px-4 py-3 min-h-[56px] flex items-center text-sm font-semibold text-ink")} data-agenda-vazia>Nenhuma OS agendada</p>
      )}
      {/* P-17: no grupo de hoje, a mesma próxima do Meu dia (com outra OS em andamento, também as começadas antes, não há) */}
      {dias.map((g) => <DiaDaAgenda key={g.dia} g={g} fila={fila} guardados={guardados} listaEm={r?.baixadoEm} comentarios={comentarios} anteriores={g.dia === hoje ? anteriores : undefined} />)}
      {ultimoVazio && dias.length > 0 && (
        <p className="px-1 text-sm text-ink-muted" data-mais-vazio>Nenhuma OS de {dataSemSemana(ultimoVazio.de)} a {dataSemSemana(ultimoVazio.ate)}</p>
      )}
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
            : <p className={cn(CARTAO, "px-4 py-3 min-h-[56px] flex items-center text-sm font-semibold text-ink")} data-anteriores-vazio>Nenhuma OS nos 7 dias anteriores</p>}
        </section>
      )}
    </div>
  );
}
