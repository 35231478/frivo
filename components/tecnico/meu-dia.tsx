"use client";

import { CartaoPrimeirosDias } from "@/components/tecnico/primeiros-dias";
import { AvisoOutroAparelho, FaixasSaiuDoDia } from "@/components/tecnico/saiu-do-dia";
import { CABECALHO_ANTES, idsParaConferir, type SaidaDoDia } from "@/lib/tecnico/saiu-do-dia";
import { pausaDoCartao } from "@/lib/pausas/regras";
import { ComissoesDoDia } from "@/components/tecnico/comissoes-do-dia";
import { useCallback, useEffect, useState } from "react";
import { Camera, Car, CheckCircle2, ChevronRight, Clock, HardDrive, MapPin, MessageCircle, RefreshCw } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { ACAO_ICONE, BotaoRota, RotaSemEndereco } from "@/components/tecnico/rota";
import { BARRA_ATALHOS } from "@/components/tecnico/atalho-dia";
import { LARGURA_BARRA } from "@/lib/calendario/cores";
import { contadorDoDia, dataCurtaBR, estadoDaLinha, semTravessao, textoEquipamentos, type TomLinha } from "@/lib/tecnico/linha-os";
import { MarcaDeMateriais, OQueLevarDoDia } from "@/components/tecnico/o-que-levar";
import { RegistroAviso, useAcoesDeChegada, useAgora, useWhatsappAviso } from "@/components/tecnico/aviso-cliente";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";
import { descricaoParaApp } from "@/lib/tecnico/cartao";
import { guardadoDoRetrato, situacaoDoCartao, type EstadoCartao, type Guardado } from "@/lib/tecnico/chegada";
import { BotaoQrEquipamento } from "@/components/tecnico/qr-equipamento";
import { AvisosDoDia, type DadosAndamento } from "@/components/tecnico/andamento";
import { useComentariosNovos } from "@/components/tecnico/comentarios";
import { BotaoLancarDespesa } from "@/components/tecnico/despesas";
import { CARTAO, PILHA, TITULO_GRUPO } from "@/components/tecnico/grade";
import { chaveDiaBR, diaCivilDeChave, diasAteDiaCivil, horaBR } from "@/lib/fuso";
import { prazoParaOTecnico } from "@/lib/os/prazo-execucao";

export const ROTULO_STATUS_ATIVIDADE: Record<string, { rotulo: string; classe: string }> = {
  AGENDADA: { rotulo: "Agendada", classe: "bg-acento-claro text-acento-hover" },
  EM_ANDAMENTO: { rotulo: "Em andamento", classe: "bg-atencao-claro text-atencao-texto" },
  CONCLUIDA: { rotulo: "Concluída", classe: "bg-success-100 text-success-700" },
  CANCELADA: { rotulo: "Cancelada", classe: "bg-atrasado-claro text-atrasado-texto" },
};

/** Prioridades que merecem destaque no cartão */
const PRIORIDADE: Record<string, string> = { ALTA: "Prioridade alta", URGENTE: "Urgente", CRITICO: "Crítica" };

const horaBaixada = (ms: number | null) => (ms ? horaBR(ms) : null);

/** O selo de prazo: discreto enquanto há tempo, âmbar no dia e vermelho depois dele */
const CLASSE_PRAZO: Record<string, string> = {
  NO_PRAZO: "bg-surface-linha text-ink", VENCE_HOJE: "bg-atencao-claro text-atencao-texto", ATRASADO: "bg-atrasado-claro text-atrasado-texto",
};

/**
 * Até quando a OS precisa estar pronta — só aparece quando o escritório DEFINIU um prazo (da atividade
 * ou da OS). Calculado na hora (o cartão fica guardado no aparelho): "Prazo 25/11", "Vence hoje",
 * "Atrasada 2 dias". Atividade concluída não mostra.
 */
export function SeloPrazo({ prazo, status, agora }: { prazo?: string | null; status: string; agora: number }) {
  const p = prazoParaOTecnico({ statusAtividade: status, prazo }, new Date(agora));
  if (!p) return null;
  const [, mes, dia] = p.dia.split("-");
  return (
    <span className={cn("text-xs font-semibold rounded-full px-2 py-0.5 inline-flex items-center gap-1", CLASSE_PRAZO[p.situacao])} data-prazo={p.situacao}>
      <Clock className="w-3 h-3" aria-hidden /> {p.situacao === "NO_PRAZO" ? `Prazo ${dia}/${mes}` : `${p.texto} · ${dia}/${mes}`}
    </span>
  );
}

/** Situação que o técnico vê: a do servidor, ou a que ele já gravou no aparelho (iniciar/concluir ainda a enviar). */
export function situacaoLocal(c: CartaoTela, fila: OperacaoFila[]) {
  const { status, aEnviar } = situacaoDoCartao(c, fila);
  return { status, aEnviar };
}

/** O que o card mostra no lugar de "Agendada" depois de um toque de hoje */
const ROTULO_ESTADO: Partial<Record<EstadoCartao, { rotulo: string; classe: string }>> = {
  // O mesmo vocabulário e o mesmo tom do painel do gestor (lib/os/estado-atividade); o BOTÃO continua "A caminho"
  "a-caminho": { rotulo: "Em deslocamento", classe: "bg-deslocamento-claro text-deslocamento-texto" },
  chegou: { rotulo: "No local", classe: "bg-success-100 text-success-700" },
};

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
  const titulo = "text-[11px] font-bold uppercase tracking-wide text-ink-muted";
  return (
    <div className="space-y-3" data-detalhes-servico>
      {descricao && (
        <div>
          <h4 className={titulo}>{c.chamado ? "O que o cliente pediu" : "Descrição do serviço"}</h4>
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

/**
 * O card da OS. Antes de chegar ele só se LÊ: tocar no corpo expande (descrição e orientação), e a OS
 * só abre pelo "Cheguei" — que registra a chegada, avisa o cliente e entra na OS, com ou sem sinal.
 * "A caminho" é opcional e discreto: dá para tocar "Cheguei" direto. Depois de chegar (ou com a OS já
 * em andamento), o card abre a OS e ganha o atalho da Câmera — a foto é sempre no local.
 */
export function CartaoAtividade({ c, fila, mostrarDia, proxima, guardado, listaEm, depoisDeChegar, comentariosNovos = 0 }: {
  c: CartaoTela; fila: OperacaoFila[]; mostrarDia?: boolean; /** A primeira OS do dia ainda por concluir */ proxima?: boolean;
  /** Veio do QR lido no Meu dia: depois do "Cheguei", abre direto no equipamento (ou pergunta se inclui) */
  depoisDeChegar?: { e?: string | null; inc?: string | null };
  /** Comentários do escritório ainda não vistos neste aparelho */
  comentariosNovos?: number;
  /** O retrato desta OS guardado no aparelho (o mesmo que a tela da OS usa) */ guardado?: Guardado | null;
  /** Quando a lista foi baixada */ listaEm?: number | null;
}) {
  const { config } = useTecnico();
  const agora = useAgora();
  const { status, aEnviar, estado, entra, aCaminho, chegou } = situacaoDoCartao(c, fila, { guardado, listaEm, agora });
  const { chegar, aCaminho: aCaminhoAgora, tocando } = useAcoesDeChegada(c, depoisDeChegar);
  // D1: pausada (do servidor ou tocada sem sinal neste aparelho) — o chip diz o motivo
  const pausa = status === "EM_ANDAMENTO" ? pausaDoCartao(c.atividadeId, c.pausa, fila) : null;
  const st = pausa ? { rotulo: `Pausada — ${pausa.motivo}`, classe: "bg-atencao-claro text-atencao-texto" }
    : ROTULO_ESTADO[estado] ?? ROTULO_STATUS_ATIVIDADE[status] ?? { rotulo: status, classe: "bg-surface-linha text-ink" };
  // Permissões do app (Equipes › App do colaborador): com "Exibir dados do cliente" desligado o cartão
  // não mostra nome, unidade, endereço nem rota.
  const verDados = config.exibirDadosCliente;
  const cliente = verDados ? c.cliente : "";
  const rota = verDados ? c.rota : null;
  // "Sem endereço no cadastro" só vale quando o cartão TEM os dados do cliente e, mesmo assim, não há para onde ir
  // (cartão que o servidor já mandou sem os dados — a chave foi desligada depois — não é falta de endereço)
  const semEndereco = verDados && !c.rota && !!c.cliente;
  const encerrada = estado === "concluida" || estado === "cancelada";
  const concluida = status === "CONCLUIDA";
  // Depois do toque: o registro de hoje (um só — o mais recente) e o WhatsApp com a mensagem pronta
  const registro = estado === "chegou" && chegou ? { evento: "CHEGOU" as const, aviso: chegou } : estado === "a-caminho" && aCaminho ? { evento: "A_CAMINHO" as const, aviso: aCaminho } : null;
  const whatsapp = useWhatsappAviso(guardado?.avisoCliente, registro?.evento ?? null);

  return (
    <article className={cn("bg-white rounded-card shadow-card overflow-hidden", proxima ? "border-2 border-primary-600 ring-4 ring-primary-100" : "border border-surface-border")}
      data-cartao={c.atividadeId} data-estado={estado} data-proxima={proxima || undefined}>
      {/* A próxima parada do dia, em destaque */}
      {proxima && status === "AGENDADA" && <p className="bg-primary-600 text-white text-xs font-bold uppercase tracking-wide px-4 py-1.5" data-selo-proxima>Próxima parada</p>}
      {/* O corpo abre a OS: antes do "Cheguei", a prévia (ler tudo, detalhes e o que levar); depois, a execução */}
      <button type="button" data-corpo-cartao onClick={() => irPara({ ver: "os", a: c.atividadeId })}
        className="w-full text-left p-4 flex gap-3 active:bg-surface-alt touch-target">
        <div className="w-16 shrink-0 text-center">
          <div className={cn("text-xl font-bold leading-tight", concluida ? "text-ink-muted" : "text-ink")} data-hora>{c.hora ?? "—"}</div>
          <div className="text-[11px] text-ink-muted">{c.hora ? (c.duracaoMin ? `${c.duracaoMin} min` : "") : "sem horário"}</div>
          {mostrarDia && c.dia && <div className="text-[11px] text-ink-muted mt-0.5">{diaMes(c.dia)}</div>}
          {concluida && <CheckCircle2 className="w-5 h-5 text-success-600 mx-auto mt-1" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className={cn("font-bold text-base leading-snug line-clamp-2 break-words min-w-0", concluida ? "text-ink-muted" : "text-ink")} data-cliente-cartao>{cliente || c.titulo}</h3>
            <ChevronRight className="w-5 h-5 text-ink-subtle shrink-0" data-abre-os aria-hidden />
          </div>
          <p className="text-sm text-ink-muted line-clamp-2 break-words" data-linha-os>
            {[c.osNumero, cliente ? c.titulo : null, verDados ? c.unidade : null].filter(Boolean).join(" · ")}
          </p>
          {verDados && c.endereco && <p className="text-sm text-ink mt-1 flex gap-1" data-endereco><MapPin className="w-4 h-4 text-ink-subtle shrink-0 mt-0.5" /><span className="line-clamp-2">{c.endereco}</span></p>}
          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            <span className={cn("text-xs font-semibold rounded-full px-2 py-0.5", st.classe)} data-status={status}>{st.rotulo}</span>
            {/* Visita/instalação sem equipamento: "0 equipamentos" só confundia — o chip some */}
            {c.equipamentos > 0 && (
              <span className="text-xs font-medium rounded-full px-2 py-0.5 bg-surface-linha text-ink inline-flex items-center gap-1" data-equipamentos={c.equipamentos}>
                <HardDrive className="w-3 h-3" /> {c.equipamentos === 1 ? "1 equipamento" : `${c.equipamentos} equipamentos`}
              </span>
            )}
            {c.visita && <span className="text-xs font-medium rounded-full px-2 py-0.5 bg-acento-claro text-acento" data-visita={c.visita.numero}>Visita {c.visita.numero} de {c.visita.total}</span>}
            {/* Projetos (O-1, PR B): a OS de obra mostra a obra e a etapa */}
            {c.obra && <span className="text-xs font-medium rounded-full px-2 py-0.5 bg-surface-linha text-ink max-w-full truncate" title={`${c.obra.numero} ${c.obra.titulo}`} data-obra-cartao={c.obra.numero}>{c.obra.numero}{c.obra.etapa ? ` · ${c.obra.etapa}` : ""}</span>}
            <SeloPrazo prazo={c.prazo} status={status} agora={agora} />
            {!encerrada && <MarcaDeMateriais c={c} />}
            {PRIORIDADE[c.prioridade] && <span className="text-xs font-semibold rounded-full px-2 py-0.5 bg-atrasado-claro text-atrasado-texto" data-prioridade={c.prioridade}>{PRIORIDADE[c.prioridade]}</span>}
            {aEnviar > 0 && <span className="text-xs font-semibold rounded-full px-2 py-0.5 bg-atencao-claro text-atencao-texto">{aEnviar} a enviar</span>}
            {comentariosNovos > 0 && <span className="text-xs font-semibold rounded-full px-2 py-0.5 bg-acento text-white inline-flex items-center gap-1" data-cartao-comentarios={comentariosNovos}><MessageCircle className="w-3 h-3" aria-hidden /> {comentariosNovos === 1 ? "1 comentário novo" : `${comentariosNovos} comentários novos`}</span>}
          </div>
        </div>
      </button>

      {registro && (
        <div className="border-t border-surface-border px-4 py-2 flex items-center gap-2" data-registro-cartao>
          <RegistroAviso evento={registro.evento} aviso={registro.aviso} agora={agora} className="flex-1" />
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" data-aviso-whatsapp={registro.evento} aria-label="Avisar pelo WhatsApp"
              className="shrink-0 rounded-card border border-surface-border bg-white text-ink px-3 text-sm font-semibold inline-flex items-center justify-center gap-1.5 touch-target">
              <MessageCircle className="w-4 h-4" /> WhatsApp
            </a>
          )}
        </div>
      )}

      {!entra ? (
        // Antes de chegar: Rota e "Cheguei" (principal). "A caminho" é opcional e some depois do toque.
        <div className="border-t border-surface-border px-4 py-3 space-y-1" data-acoes-cartao>
          {/* O cliente exige o pedido dele antes da execução (lib/pedido-cliente): o "Cheguei" é recusado até o escritório informar */}
          {c.aguardandoPedido && (
            <p className="text-xs font-semibold text-atencao-texto bg-atencao-claro rounded-card px-3 py-2" data-cartao-aguardando-pedido>
              Aguardando pedido do cliente: o escritório precisa informar o pedido antes do início.
            </p>
          )}
          <div className="flex gap-2">
            {/* Sem endereço no cadastro: o botão fica no lugar, apagado, com o porquê (com os dados do cliente ocultos, nem aparece) */}
            {rota ? <BotaoRota rota={rota} className="rounded-card border border-surface-border bg-white" />
              : semEndereco && <RotaSemEndereco className="rounded-card border border-surface-border bg-white" />}
            <button type="button" onClick={chegar} disabled={!!tocando} data-aviso="CHEGOU" data-cheguei
              className="flex-1 rounded-card bg-acento text-white py-3 text-sm font-bold inline-flex items-center justify-center gap-2 active:bg-acento-hover disabled:opacity-60 touch-target">
              <MapPin className="w-5 h-5" /> Cheguei
            </button>
          </div>
          {estado === "antes" && config.avisarCliente && (
            <button type="button" onClick={aCaminhoAgora} disabled={!!tocando} data-aviso="A_CAMINHO"
              className="w-full inline-flex items-center justify-center gap-1.5 text-sm font-medium text-ink-muted active:text-ink disabled:opacity-60 touch-target">
              <Car className="w-4 h-4" /> Avisar que estou a caminho
            </button>
          )}
        </div>
      ) : (rota || !encerrada) && (
        <div className="flex border-t border-surface-border divide-x divide-surface-border" data-acoes-cartao>
          {/* Já no local: abre a OS direto na câmera rápida (fotos em rajada, organizadas pelo QR da etiqueta) */}
          {!encerrada && (
            <button type="button" onClick={() => irPara({ ver: "os", a: c.atividadeId, cam: true })} data-camera-cartao
              className="flex-1 inline-flex items-center justify-center gap-2 py-3 text-sm font-semibold text-primary-700 active:bg-surface-alt touch-target">
              <Camera className="w-4 h-4" /> Câmera
            </button>
          )}
          {rota ? <BotaoRota rota={rota} /> : semEndereco && !encerrada && <RotaSemEndereco />}
        </div>
      )}
    </article>
  );
}

/** A barra de estado da linha (a cor diz o estado; o rótulo vem junto, em texto) */
const BARRA_TOM: Record<TomLinha, string> = {
  "a-fazer": "bg-surface-border", deslocamento: "bg-deslocamento", andamento: "bg-atencao", concluida: "bg-success-600", atrasada: "bg-atrasado", cancelada: "bg-surface-linha",
};
const TEXTO_TOM: Record<TomLinha, string> = {
  "a-fazer": "text-ink-muted", deslocamento: "text-deslocamento-texto", andamento: "text-atencao-texto", concluida: "text-success-700", atrasada: "text-atrasado-texto", cancelada: "text-ink-muted",
};

/**
 * A LINHA da OS no Meu dia (docs/padrao-visual-app-tecnico.md): horário à esquerda; cliente, endereço e o serviço,
 * uma linha cada; a barra de cor do estado na lateral; as ações de ícone (Como chegar, Câmera) na própria linha, com
 * toque de 44 px. Tocar na linha abre a OS (antes do "Cheguei", só leitura; o rodapé da OS tem "A caminho" e
 * "Cheguei"). A PRÓXIMA OS se destaca pelo peso do texto e traz o "Cheguei" (a ação principal, a única na cor do
 * Frivo) e o "A caminho" logo abaixo — o mesmo toque que o card tinha.
 */
export function LinhaOs({ c, fila, mostrarDia, proxima, guardado, listaEm, depoisDeChegar, comentariosNovos = 0 }: {
  c: CartaoTela; fila: OperacaoFila[]; mostrarDia?: boolean; /** A primeira OS do dia ainda por concluir */ proxima?: boolean;
  depoisDeChegar?: { e?: string | null; inc?: string | null }; comentariosNovos?: number;
  guardado?: Guardado | null; listaEm?: number | null;
}) {
  const { config } = useTecnico();
  const agora = useAgora();
  const { status, aEnviar, estado, entra, aCaminho, chegou } = situacaoDoCartao(c, fila, { guardado, listaEm, agora });
  const { chegar, aCaminho: aCaminhoAgora, tocando } = useAcoesDeChegada(c, depoisDeChegar);
  const pausa = status === "EM_ANDAMENTO" ? pausaDoCartao(c.atividadeId, c.pausa, fila) : null;
  const est = estadoDaLinha({ estado, status, pausada: !!pausa, prazo: c.prazo, agora });
  const prazo = prazoParaOTecnico({ statusAtividade: status, prazo: c.prazo }, new Date(agora));
  // "Exibir dados do cliente" desligado: sem nome, unidade, endereço nem rota (lib/tecnico/cartao)
  const verDados = config.exibirDadosCliente;
  const cliente = verDados ? c.cliente : "";
  const rota = verDados ? c.rota : null;
  const semEndereco = verDados && !c.rota && !!c.cliente;
  const encerrada = estado === "concluida" || estado === "cancelada";
  const registro = estado === "chegou" && chegou ? { evento: "CHEGOU" as const, aviso: chegou } : estado === "a-caminho" && aCaminho ? { evento: "A_CAMINHO" as const, aviso: aCaminho } : null;
  const whatsapp = useWhatsappAviso(guardado?.avisoCliente, registro?.evento ?? null);
  // O serviço no vocabulário do ofício: o tipo de OS cadastrado; sem ele, o título da OS (quando o nome do cliente ocupa a 1ª linha)
  // (sem repetir o que já está na 1ª linha: sem os dados do cliente, ela é o título da OS)
  const servicoBruto = c.tipoOs?.nome || (cliente ? c.titulo : null);
  const servico = servicoBruto && servicoBruto !== (cliente || c.titulo) ? servicoBruto : null;
  const equip = textoEquipamentos(c.equipamentos);
  const materiais = !encerrada && config.oQueLevar ? c.materiais?.length ?? 0 : 0;
  const apagada = encerrada;
  // Os detalhes que antes eram pílulas: texto simples, separados por espaço (sem "·")
  const extras: { chave: string; texto: string; forte?: boolean; dados: Record<string, string | number> }[] = [];
  if (pausa) extras.push({ chave: "pausa", texto: pausa.motivo, dados: { "data-pausa-linha": pausa.motivo } });
  // No prazo: a data; vence hoje ou atrasada: só o rótulo ("Atrasada 2 dias"), a data fica na OS
  if (prazo) extras.push({ chave: "prazo", texto: prazo.situacao === "NO_PRAZO" ? `Prazo ${diaMes(prazo.dia)}` : prazo.texto, forte: prazo.situacao !== "NO_PRAZO", dados: { "data-prazo": prazo.situacao } });
  if (PRIORIDADE[c.prioridade]) extras.push({ chave: "prioridade", texto: PRIORIDADE[c.prioridade], forte: true, dados: { "data-prioridade": c.prioridade } });
  if (c.visita) extras.push({ chave: "visita", texto: `Visita ${c.visita.numero} de ${c.visita.total}`, dados: { "data-visita": c.visita.numero } });
  if (c.obra) extras.push({ chave: "obra", texto: c.obra.etapa ? `${c.obra.numero} ${c.obra.etapa}` : c.obra.numero, dados: { "data-obra-cartao": c.obra.numero } });
  if (materiais) extras.push({ chave: "materiais", texto: materiais === 1 ? "1 material" : `${materiais} materiais`, dados: { "data-materiais-cartao": materiais } });
  // (na próxima OS, o porquê inteiro fica junto do "Cheguei", logo abaixo)
  if (c.aguardandoPedido && !entra && !proxima) extras.push({ chave: "pedido", texto: "Aguardando pedido", forte: true, dados: { "data-linha-aguardando-pedido": 1 } });
  if (aEnviar > 0) extras.push({ chave: "enviar", texto: `${aEnviar} a enviar`, dados: { "data-a-enviar": aEnviar } });
  if (comentariosNovos > 0) extras.push({ chave: "coment", texto: comentariosNovos === 1 ? "1 comentário novo" : `${comentariosNovos} comentários novos`, forte: true, dados: { "data-cartao-comentarios": comentariosNovos } });

  return (
    <li className="relative" data-cartao={c.atividadeId} data-estado={estado} data-tom={est.tom} data-proxima={proxima || undefined}>
      {/* A barra de estado: exceção registrada em docs/design-system.md (a mesma largura da do calendário) */}
      <span className={cn("absolute inset-y-0 left-0", LARGURA_BARRA, BARRA_TOM[est.tom])} aria-hidden="true" data-barra-status />
      <div className="flex items-stretch">
        <button type="button" data-corpo-cartao onClick={() => irPara({ ver: "os", a: c.atividadeId })}
          className="min-w-0 flex-1 flex gap-3 pl-4 pr-1 py-2.5 text-left active:bg-surface-alt touch-target">
          <span className="w-12 shrink-0 leading-tight">
            <span className={cn("block tabular-nums", proxima ? "text-base font-bold text-ink" : "text-sm font-semibold", apagada ? "text-ink-muted" : "text-ink")} data-hora>{c.hora ?? "Sem hora"}</span>
            {c.hora && c.duracaoMin ? <span className="block text-xs text-ink-muted tabular-nums">{c.duracaoMin} min</span> : null}
            {mostrarDia && c.dia && <span className="block text-xs text-ink-muted tabular-nums">{diaMes(c.dia)}</span>}
          </span>
          <span className="min-w-0 flex-1 leading-snug">
            <span className={cn("block truncate", proxima ? "text-base font-bold" : "text-[15px] font-semibold", apagada ? "text-ink-muted" : "text-ink")} data-cliente-cartao title={cliente || c.titulo}>
              {cliente || c.titulo}
            </span>
            {/* A unidade abre a linha do endereço, separada pelo peso: o nome do cliente fica inteiro na 1ª linha */}
            {verDados && (c.unidade || c.endereco || semEndereco) && (
              <span className="flex gap-1.5 min-w-0 text-sm text-ink-muted">
                {c.unidade && <span className="shrink-0 max-w-[50%] truncate font-semibold text-ink" data-unidade-linha>{c.unidade}</span>}
                {c.endereco && <span className="min-w-0 truncate" data-endereco title={c.endereco}>{semTravessao(c.endereco)}</span>}
                {semEndereco && <span className="min-w-0 truncate text-ink-subtle" data-aviso-sem-endereco>Sem endereço no cadastro</span>}
              </span>
            )}
            {(servico || equip) && (
              <span className="flex items-baseline gap-x-3 min-w-0 text-sm" data-linha-os>
                {servico && <span className="min-w-0 truncate text-ink" data-servico-linha>{servico}</span>}
                {equip && <span className="shrink-0 text-ink-muted tabular-nums" data-equipamentos={c.equipamentos}>{equip}</span>}
              </span>
            )}
            {/* O estado em texto (a cor é a da barra) e o nº da OS à direita, discreto */}
            <span className="flex items-baseline gap-x-3 text-xs" data-estado-linha>
              <span className="min-w-0 flex flex-wrap items-baseline gap-x-3">
                <span className={cn("font-semibold", TEXTO_TOM[est.tom])} data-status={status}>{est.rotulo}</span>
                {extras.map((x) => <span key={x.chave} className={x.forte ? "font-semibold text-ink" : "text-ink-muted"} {...x.dados}>{x.texto}</span>)}
              </span>
              <span className="ml-auto shrink-0 text-ink-subtle tabular-nums" data-os-linha>{c.osNumero}</span>
            </span>
          </span>
        </button>
        {/* As ações de ícone da linha (44 px): Câmera depois de chegar e Como chegar */}
        <span className="shrink-0 flex items-center pr-1" data-acoes-cartao>
          {entra && !encerrada && (
            <button type="button" onClick={() => irPara({ ver: "os", a: c.atividadeId, cam: true })} data-camera-cartao aria-label="Câmera"
              className={cn(ACAO_ICONE, "text-primary-700 active:bg-surface-alt")}>
              <Camera className="w-5 h-5" aria-hidden />
            </button>
          )}
          {rota ? <BotaoRota rota={rota} icone /> : semEndereco && !encerrada && <RotaSemEndereco icone />}
        </span>
      </div>

      {registro && (
        <div className="flex items-center gap-2 pl-[76px] pr-1 pb-2 -mt-1" data-registro-cartao>
          <RegistroAviso evento={registro.evento} aviso={registro.aviso} agora={agora} linha className="flex-1" />
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" data-aviso-whatsapp={registro.evento} aria-label="Avisar pelo WhatsApp"
              className="shrink-0 px-3 text-sm font-semibold text-primary-700 inline-flex items-center justify-center touch-target">WhatsApp</a>
          )}
        </div>
      )}

      {/* A próxima OS, antes de chegar: o "Cheguei" (principal) e o "A caminho" (opcional, some depois do toque) */}
      {proxima && !entra && (
        <div className="pl-[76px] pr-4 pb-3 space-y-1" data-acoes-cartao>
          {c.aguardandoPedido && (
            <p className="text-xs font-semibold text-atencao-texto" data-cartao-aguardando-pedido>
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
    void Promise.all(chave.split(",").map((id) => motor.banco.retrato(id))).then((lista) => {
      if (vivo) setGuardados(new Map(lista.flatMap((g) => (g ? [[g.atividadeId, guardadoDoRetrato(g.retrato, g.salvoEm)] as const] : []))));
    });
    return () => { vivo = false; };
  }, [motor, chave, estado.versao]);
  return guardados;
}

interface RespostaMeuDia {
  tecnico: { id: string; nome: string } | null; aviso?: string; dia: string | null; atividades: CartaoTela[]; anteriores: CartaoTela[];
  /** Atividade esquecida em andamento: limite da empresa e jornada (ausente em listas antigas) */
  andamento?: DadosAndamento;
  /** D9 — as OS que o escritório tirou do dia (dos ids que o aparelho tinha); ausente em listas antigas */
  saidas?: SaidaDoDia[];
  /** D11 — o outro aparelho deu notícia de gravação sem enviar */
  outroAparelho?: { pendentes: number; em: string; umAparelho: boolean } | null;
}
interface RespostaAgenda { tecnico: { id: string; nome: string } | null; aviso?: string; dias: { dia: string; atividades: CartaoTela[] }[] }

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

/** Resumo do dia para o cabeçalho: quantas OS e quantas já concluídas (contando o que ele gravou no aparelho). */
export function resumoDoDia(atividades: CartaoTela[], fila: OperacaoFila[]) {
  const total = atividades.length;
  const concluidas = atividades.filter((c) => situacaoLocal(c, fila).status === "CONCLUIDA").length;
  const proxima = atividades.find((c) => situacaoLocal(c, fila).status !== "CONCLUIDA")?.atividadeId ?? null;
  return { total, concluidas, proxima };
}

/** "Meu dia": as OS de hoje atribuídas a mim, em ordem de horário — abre sem sinal (fica no aparelho). */
export function MeuDia() {
  const { motor, usuario, capturarPosicao } = useTecnico();
  const fila = useFila();
  const [r, setR] = useState<{ dados: RespostaMeuDia | null; baixadoEm: number | null; doAparelho: boolean } | null>(null);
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
    // Deixa cada OS do dia pronta para abrir sem sinal
    if (!x.doAparelho && x.dados) void motor.prepararSemSinal([...x.dados.atividades, ...x.dados.anteriores].map((c) => c.atividadeId));
    // …e o catálogo de materiais, para lançar o material usado sem sinal (só quem grava a execução)
    if (!x.doAparelho && x.dados?.atividades.length && usuario.podeGravar) void motor.baixarLista("catalogo", "/api/tecnico/catalogo");
  }, [motor, capturarPosicao, usuario.podeGravar]);
  useEffect(() => { void carregar(); }, [carregar]);
  // O sinal voltou, ou o técnico voltou para o app (saiu do mapa/telefone): a lista se atualiza sozinha
  useEffect(() => {
    const aoVoltar = () => { if (document.visibilityState === "visible") void carregar(); };
    window.addEventListener("online", aoVoltar);
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { window.removeEventListener("online", aoVoltar); document.removeEventListener("visibilitychange", aoVoltar); };
  }, [carregar]);

  const d = r?.dados;
  const guardados = useGuardados([...(d?.anteriores ?? []), ...(d?.atividades ?? [])].map((c) => c.atividadeId));
  const comentarios = useComentariosNovos([...(d?.anteriores ?? []), ...(d?.atividades ?? [])]);
  const resumo = resumoDoDia(d?.atividades ?? [], fila);
  const contador = d && d.tecnico ? contadorDoDia(resumo.total, resumo.concluidas) : null;
  return (
    <div className="space-y-3" data-vista="dia">
      {/* O cabeçalho: a data curta e o contador, a barra de progresso e, discreta, a hora da lista (sem saudação nem frase) */}
      <header className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="text-2xl font-bold text-ink" data-data-dia>{dataCurtaBR()}</h1>
          {contador && <p className="text-sm font-semibold text-ink tabular-nums" data-resumo-dia>{contador}</p>}
        </div>
        {resumo.total > 0 && (
          <div className="h-1.5 rounded-full bg-surface-linha overflow-hidden" role="progressbar" aria-label="OS concluídas hoje" aria-valuemin={0} aria-valuemax={resumo.total} aria-valuenow={resumo.concluidas} data-progresso-dia={`${resumo.concluidas}/${resumo.total}`}>
            <div className="h-full bg-success-600 rounded-full transition-all" style={{ width: `${(resumo.concluidas / resumo.total) * 100}%` }} />
          </div>
        )}
        <AvisoAparelho baixadoEm={r?.baixadoEm ?? null} doAparelho={r?.doAparelho} onAtualizar={carregar} atualizando={atualizando} />
      </header>

      {!r && <div className={cn(CARTAO, "h-72 animate-pulse")} data-carregando aria-busy="true" />}
      {r && !d && (
        <div className={cn(CARTAO, "p-6 text-center space-y-2")} data-sem-dados>
          <p className="font-semibold text-ink">Sem sinal e nada guardado ainda</p>
          <p className="text-sm text-ink-muted">Abra o app com internet uma vez para baixar o seu dia.</p>
          <button type="button" onClick={carregar} disabled={atualizando} className="text-sm font-semibold text-primary-700 inline-flex items-center justify-center gap-1 px-3 touch-target"><RefreshCw className={cn("w-4 h-4", atualizando && "animate-spin")} /> Tentar de novo</button>
        </div>
      )}
      {d?.aviso && <p className="rounded-card bg-atencao-claro border border-atencao/20 p-4 text-sm text-atencao-texto" data-aviso>{d.aviso}</p>}

      {/* D11: o outro aparelho ainda tem gravação sem enviar · D9: o que o escritório tirou do dia (até "Entendi") */}
      {d && d.tecnico && <AvisoOutroAparelho outro={r?.doAparelho ? null : d.outroAparelho} />}
      {d && d.tecnico && d.dia && <FaixasSaiuDoDia hoje={d.dia} novas={r?.doAparelho ? undefined : d.saidas} />}

      {/* D8: nos primeiros dias neste aparelho, o cartão único "Instale o app e ative as notificações" */}
      {d && d.tecnico && <CartaoPrimeirosDias />}

      {/* Atividade esquecida em andamento: um toque abre a OS para concluir */}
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

      {/* O que carregar no veículo antes de sair: a soma dos materiais previstos das OS ainda por fazer */}
      {d && <OQueLevarDoDia cartoes={[...d.anteriores, ...d.atividades]} fila={fila} dia={d.dia} />}

      {d && d.anteriores.length > 0 && (
        <section className="space-y-1.5">
          <h2 className={TITULO_GRUPO}>Começadas antes</h2>
          <ul className={LISTA_OS}>
            {d.anteriores.map((c) => <LinhaOs key={c.atividadeId} c={c} fila={fila} mostrarDia guardado={guardados.get(c.atividadeId)} listaEm={r?.baixadoEm} comentariosNovos={comentarios.get(c.atividadeId)} />)}
          </ul>
        </section>
      )}
      {d && d.atividades.length > 0 && (
        <section className="space-y-1.5">
          {d.anteriores.length > 0 && <h2 className={TITULO_GRUPO}>Hoje</h2>}
          <ul className={LISTA_OS}>
            {d.atividades.map((c) => <LinhaOs key={c.atividadeId} c={c} fila={fila} proxima={c.atividadeId === resumo.proxima} guardado={guardados.get(c.atividadeId)} listaEm={r?.baixadoEm} comentariosNovos={comentarios.get(c.atividadeId)} />)}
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

const nomeDia = (dia: string) => {
  // `dia` é a chave "AAAA-MM-DD" do dia em Brasília; "hoje" também é o de Brasília
  const dif = diasAteDiaCivil(diaCivilDeChave(dia)) ?? 0;
  const base = formatarData(diaCivilDeChave(dia), "EEEE, d 'de' MMM");
  return dif === 0 ? `Hoje · ${base}` : dif === 1 ? `Amanhã · ${base}` : base;
};

/** Agenda: hoje e os próximos 14 dias. */
export function Agenda() {
  const { motor } = useTecnico();
  const fila = useFila();
  const [r, setR] = useState<{ dados: RespostaAgenda | null; baixadoEm: number | null; doAparelho: boolean } | null>(null);
  const [atualizando, setAtualizando] = useState(false);
  const carregar = useCallback(async () => {
    if (!motor) return;
    setAtualizando(true);
    setR(await motor.baixarLista<RespostaAgenda>("agenda", "/api/tecnico/agenda?dias=14"));
    setAtualizando(false);
  }, [motor]);
  useEffect(() => { void carregar(); }, [carregar]);
  const d = r?.dados;
  const guardados = useGuardados((d?.dias ?? []).flatMap((g) => g.atividades.map((c) => c.atividadeId)));
  return (
    <div className="space-y-4" data-vista="agenda">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-ink">Agenda</h1>
        <p className="text-sm text-ink-muted">Hoje e os próximos 14 dias.</p>
        <AvisoAparelho baixadoEm={r?.baixadoEm ?? null} doAparelho={r?.doAparelho} onAtualizar={carregar} atualizando={atualizando} />
      </header>
      {!r && <div className="h-32 rounded-card bg-white border border-surface-border animate-pulse" />}
      {d?.aviso && <p className="rounded-card bg-atencao-claro border border-atencao/20 p-4 text-sm text-atencao-texto">{d.aviso}</p>}
      {d && d.tecnico && !d.dias.length && <p className="rounded-card bg-white border border-surface-border p-4 text-sm text-ink-muted">Nada agendado nos próximos dias.</p>}
      {d?.dias.map((g) => (
        <section key={g.dia} className={PILHA}>
          {/* Título de grupo, como o "Hoje" do Meu dia (antes: "Sexta-Feira, 4 De Dez", com toda palavra em maiúscula) */}
          <h2 className={TITULO_GRUPO} data-dia-agenda={g.dia}>{nomeDia(g.dia)} · {g.atividades.length}</h2>
          <OQueLevarDoDia cartoes={g.atividades} fila={fila} dia={g.dia} daAgenda titulo="O que levar neste dia" />
          {g.atividades.map((c) => <CartaoAtividade key={c.atividadeId} c={c} fila={fila} guardado={guardados.get(c.atividadeId)} listaEm={r?.baixadoEm} />)}
        </section>
      ))}
    </div>
  );
}
