"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Ban, Building2, CalendarClock, ChevronDown, ChevronLeft, FileBarChart, FileSignature, FileText, Lock, MessageCircle, MoreHorizontal,
  Pencil, Receipt, Send, SlidersHorizontal, User,
} from "lucide-react";
import { cn, LABELS_PRIORIDADE, LABELS_STATUS_OS } from "@/lib/utils";
import { ROTULO_ESTAGIO } from "@/lib/os/status";
import type { CentralOs } from "@/lib/os/central";
import { estadoDoAceite } from "@/lib/os/aceite";
import { formatarDiaCivil, textoPrazo } from "@/lib/os/prazos";
import { atrasoJustificado, prazoEfetivo, rotuloMotivoAtraso, rotuloResponsabilidadeAtraso } from "@/lib/os/prazo-execucao";
import { responsavelDoCabecalho } from "@/lib/os/responsavel-cabecalho";
import { rotuloOrigemChamado } from "@/lib/os/quem-abriu";
import { motivoDaTrava, situacaoDaOs } from "@/lib/edicao-contexto";
import { entradaDaSituacao, fraseDaSituacao, trilhaMinima, type TomSituacao } from "@/lib/os/ficha/situacao";
import { proximaAcao, type DestinoAcao, type ProximaAcao } from "@/lib/os/ficha/proxima-acao";
import { destinoDaPendencia } from "@/lib/os/abas";
import { useAgoraNoNavegador } from "@/lib/ui/use-agora";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { Button } from "@/components/ui/button";
import { StatusPill, TOM_PRAZO, TOM_PRIORIDADE } from "@/components/ui/status-pill";
import { MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { SeloDeAtendimento } from "@/components/os/central/prazo-atendimento";
import { EtiquetaPedido } from "@/components/pedido-cliente/etiqueta-pedido";
import { EditarOs } from "@/components/os/central/editar-os";
import { OsInativarBotao } from "@/components/os/os-inativar";
import { BotaoFaturar } from "@/components/faturamento/botao-faturar";
import { AvisoStatusManual, PainelAjusteStatus } from "@/components/os/ficha/status-manual";

/**
 * O TOPO DA OS na ficha do atendimento (docs/os-redesenho, parte 1): responde em 3 segundos em que pé está a OS
 * (uma frase), e o que fazer agora (um botão, o de quem está olhando). O resto fica no menu "Mais" e em
 * "Também falta". Saíram daqui: os 4 cartões de número, a barra de etapas com texto, a linha "Status automático…
 * ajustar à mão" (foi para o "Mais") e a faixa de cancelada (a frase diz). O inventário de cada botão está em
 * docs/os-redesenho/diagnostico.md.
 */

/** A prioridade só aparece quando informa: Alta, Urgente, Crítico */
const PRIORIDADE_VISIVEL = new Set(["ALTA", "URGENTE", "CRITICO"]);

/** A cor do ponto da frase */
const PONTO: Record<TomSituacao, string> = {
  previsto: "bg-previsto", acento: "bg-acento", vivo: "bg-ok", atencao: "bg-atencao", ok: "bg-ok", atrasado: "bg-atrasado",
};

export function CabecalhoFicha({ os, central, onIr, onConversa, onAtualizado, gerarMedicao, nfse }: {
  os: any;
  central: CentralOs;
  /** Levar ao painel, a uma aba ou a um bloco da tela */
  onIr: (destino: DestinoAcao) => void;
  onConversa: () => void;
  onAtualizado: (os: any) => void;
  /** OS de contrato concluída: gerar a medição (a página faz a chamada) */
  gerarMedicao: { pode: boolean; carregando: boolean; executar: () => void };
  /** Emitir a NFS-e (abre na aba Financeiro) */
  nfse: { pode: boolean; abrir: () => void };
}) {
  const { pode } = usePermissoes();
  const modulos = useModulos();
  const relogio = useAgoraNoNavegador();
  const temFinanceiro = modulos.tem("financeiro");
  const podeEditar = pode("ordens", "editar");
  const [editando, setEditando] = useState(false);
  const [ajustando, setAjustando] = useState(false);
  const [cancelando, setCancelando] = useState(false);

  const { status, prazoOs } = central;
  const cancelada = status.exibido === "CANCELADA";
  const fechada = motivoDaTrava(situacaoDaOs({ aceite: os.aceite, faturada: !!os.fatura, notaEmitida: !!os.notaEmitida }));
  const aceite = estadoDoAceite(os.status, os.aceite);

  // A frase da situação (lib/os/ficha/situacao): o "há quanto tempo" só no navegador
  const situacao = fraseDaSituacao(entradaDaSituacao(os, {
    estagio: status.exibido, manual: status.manual, rotuloManual: LABELS_STATUS_OS[os.status] ?? ROTULO_ESTAGIO[status.exibido],
    prazo: prazoOs, diaPrazo: prazoEfetivo(os) ?? null, aceite, pagamento: central.pagamento,
    verFinanceiro: pode("financeiro", "visualizar"), temFinanceiro, atividades: central.atividades,
  }), relogio === null ? null : new Date(relogio));
  const trilha = trilhaMinima(status.exibido);
  const passoAtual = trilha ? Math.max(0, trilha.findIndex((x) => x.estado === "atual")) : 0;

  // A próxima ação (lib/os/ficha/proxima-acao): o momento E o que quem olha pode fazer
  const { acao, tambem } = proximaAcao({
    estagio: status.exibido, falta: central.falta, contrato: !!os.contrato, nadaACobrar: !!os.nadaACobrar,
    adicionaisAAvaliar: (os.servicosAdicionais ?? []).filter((s: any) => s.statusCobranca === "A_AVALIAR").length,
  }, {
    editar: podeEditar, concluir: pode("ordens", "concluir"),
    faturar: temFinanceiro && pode("financeiro", "medicoes"), cobrar: temFinanceiro && pode("financeiro", "contasReceber"),
  });

  const cliente = os.cliente?.nomeFantasia ?? os.cliente?.nome;
  const local = os.unidade ? [os.unidade.nome, os.unidade.cidade && `${os.unidade.cidade}/${os.unidade.estado}`].filter(Boolean).join(" — ") : null;
  const resp = responsavelDoCabecalho(os);
  const vivo = situacao.tom === "vivo";

  // O "Mais": o que não é a ação do momento, sempre no mesmo lugar
  const podeVerFatura = pode("financeiro", "visualizar") && temFinanceiro;
  const ultimaFatura = os.faturamento?.faturas?.length ? os.faturamento.faturas[os.faturamento.faturas.length - 1] : os.fatura ?? null;
  const saldoAFaturar = !os.contrato && os.faturamento && os.faturamento.saldo > 0 && os.faturamento.faturas.length > 0 && temFinanceiro && pode("financeiro", "medicoes") && os.status === "CONCLUIDA";
  const itensMais = {
    editar: podeEditar && !cancelada,
    ajustar: podeEditar && !cancelada,
    gerarMedicao: gerarMedicao.pode && acao?.tipo !== "gerar-medicao",
    nfse: nfse.pode,
    saldo: !!saldoAFaturar,
    fatura: !!(ultimaFatura && podeVerFatura),
    cancelar: !cancelada && pode("ordens", "excluir"),
  };
  const temMais = Object.values(itensMais).some(Boolean);

  return (
    <>
      <header data-cabecalho-os className="md:sticky md:-top-6 z-20 -mx-4 sm:-mx-6 -mt-4 sm:-mt-6 px-4 sm:px-6 pt-5 pb-4 bg-surface-page border-b border-surface-border">
        {/* Linha 1: número, cliente e local; à direita, conversa e "Mais" */}
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-start gap-2 min-w-0">
            <Link href="/ordens" aria-label="Voltar para a lista de OS" className="mt-0.5 p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-white">
              <ChevronLeft className="w-5 h-5" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-xl sm:text-2xl font-bold text-ink tracking-tight tabular-nums">{os.chamadoNumero ?? os.numero}</h1>
                {PRIORIDADE_VISIVEL.has(os.prioridade) && (
                  <StatusPill tom={TOM_PRIORIDADE[os.prioridade] ?? "atencao"} data-prioridade-os={os.prioridade}>{LABELS_PRIORIDADE[os.prioridade]}</StatusPill>
                )}
              </div>
              <p className="text-sm text-ink mt-1 flex items-center gap-1.5 flex-wrap">
                <Building2 className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden="true" />
                <span className="font-semibold" data-cliente-os>{cliente}</span>
                {local && <span className="text-ink-muted">· {local}</span>}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onConversa} data-abrir-conversa>
              <MessageCircle className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Conversa e histórico</span><span className="sm:hidden">Conversa</span>
            </Button>
            {temMais && (
              <MenuAcoes rotulo="Mais ações" largura="w-64" classeGatilho="btn-secondary inline-flex items-center gap-1.5" dadosGatilho={{ "data-mais-acoes": "" }}
                gatilho={<><MoreHorizontal className="w-4 h-4" aria-hidden /> Mais</>}>
                {(fechar) => (
                  <>
                    {itensMais.editar && (fechada ? (
                      <ItemMenu desabilitado titulo={fechada} dica={fechada} icone={Lock} dados={{ "data-editar-os-travado": "" }}>Editar a OS</ItemMenu>
                    ) : (
                      <ItemMenu icone={Pencil} onClick={() => { fechar(); setEditando(true); }} dados={{ "data-editar-os-abrir": "" }}>Editar a OS</ItemMenu>
                    ))}
                    {itensMais.saldo && <ItemMenu icone={FileText} onClick={() => { fechar(); onIr({ tipo: "aba", aba: "financeiro" }); }} dados={{ "data-mais-faturar-saldo": "" }}>Faturar o saldo</ItemMenu>}
                    {itensMais.gerarMedicao && <ItemMenu icone={FileBarChart} onClick={() => { fechar(); gerarMedicao.executar(); }} dados={{ "data-mais-gerar-medicao": "" }}>Gerar medição</ItemMenu>}
                    {itensMais.nfse && <ItemMenu icone={Send} onClick={() => { fechar(); nfse.abrir(); }} dados={{ "data-acao": "emitir-nfse-os" }}>Emitir NFS-e</ItemMenu>}
                    {itensMais.fatura && (
                      <Link href={`/financeiro/faturas/${ultimaFatura.id}`} role="menuitem" data-abrir-fatura={ultimaFatura.id}
                        className="flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-surface-page">
                        <Receipt className="w-4 h-4 text-ink-muted" aria-hidden /> Ver a fatura
                      </Link>
                    )}
                    {(itensMais.ajustar || itensMais.cancelar) && (itensMais.editar || itensMais.saldo || itensMais.gerarMedicao || itensMais.nfse || itensMais.fatura) && <SeparadorMenu />}
                    {itensMais.ajustar && (
                      <ItemMenu icone={SlidersHorizontal} onClick={() => { fechar(); setAjustando(true); }} dados={{ "data-ajustar-status": "" }}
                        dica={status.manual ? "em ajuste manual" : `automático: ${ROTULO_ESTAGIO[status.automatico]}`}>
                        Ajustar o status à mão
                      </ItemMenu>
                    )}
                    {itensMais.cancelar && <ItemMenu icone={Ban} perigo onClick={() => { fechar(); setCancelando(true); }} dados={{ "data-mais-cancelar": "" }}>Cancelar a OS</ItemMenu>}
                  </>
                )}
              </MenuAcoes>
            )}
          </div>
        </div>

        {/* Linha 2: a situação numa frase e a trilha mínima; à direita, a próxima ação e o "Também falta" */}
        <div className="mt-3 sm:pl-10 flex items-start justify-between gap-x-4 gap-y-3 flex-wrap">
          <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap min-w-0">
            <p className="flex items-center gap-2 flex-wrap text-[15px] text-ink" data-frase-situacao data-status-os={status.exibido} data-tom={situacao.tom}
              {...(vivo ? { "data-andamento-ao-vivo": "" } : {})}>
              <span className={cn("w-2 h-2 shrink-0 rounded-full", PONTO[situacao.tom], vivo && "ponto-pulsando")} aria-hidden data-ponto-estado data-pulsa={vivo || undefined} />
              <strong className="font-semibold" data-frase-principal>{situacao.principal}</strong>
              {situacao.detalhes.map((d, i) => (
                <span key={i} className="text-ink-muted" {...(status.manual && i === situacao.detalhes.length - 1 ? { "data-status-manual": "" } : {})}>{` · ${d}`}</span>
              ))}
              {situacao.atraso && <span className="font-semibold text-atrasado-texto" data-atraso-os>{` · ${situacao.atraso}`}</span>}
            </p>
            {trilha && (
              <span className="inline-flex items-center gap-2" data-trilha-os title="Aberta › Agendada › Em execução › Concluída › Faturada">
                <span className="flex items-center gap-[3px]" aria-hidden>
                  {trilha.map((x) => (
                    <i key={x.etapa} data-etapa={x.etapa} data-estado={x.estado}
                      className={cn("block w-5 h-[5px] rounded-full", x.estado === "futuro" ? "bg-surface-border" : "bg-acento", x.estado === "atual" && "ring-2 ring-acento-claro")} />
                  ))}
                </span>
                <span className="text-xs text-ink-muted hidden sm:inline">{status.exibido === "FATURADA" ? "5 de 5" : `${passoAtual + 1} de 5`} · {ROTULO_ESTAGIO[status.exibido]}</span>
              </span>
            )}
          </div>
          {(acao || tambem.length > 0) && (
            <div className="flex flex-col items-stretch sm:items-end gap-1 w-full sm:w-auto" data-proxima-acao={acao?.tipo ?? ""}>
              {acao && <BotaoDaAcao acao={acao} os={os} onIr={onIr} gerarMedicao={gerarMedicao} />}
              {tambem.length > 0 && <TambemFalta itens={tambem} onIr={(p) => onIr(destinoDoTambemFalta(p))} />}
            </div>
          )}
        </div>

        {/* Linha 3, discreta: quem responde, o prazo e os selos que informam (origem, pedido, atendimento do contrato) */}
        <p className="text-xs text-ink-muted mt-2 sm:pl-10 flex items-center gap-x-3 gap-y-1 flex-wrap">
          <span className="inline-flex items-center gap-1" data-responsavel-cabecalho={resp.origem}>
            <User className="w-3.5 h-3.5 text-ink-subtle" aria-hidden="true" />
            {resp.origem === "NENHUM" ? "Sem responsável" : (
              <>
                <span className="text-ink">{resp.nomes.slice(0, 2).join(", ")}{resp.nomes.length > 2 ? ` +${resp.nomes.length - 2}` : ""}</span>
                {resp.origem === "ATIVIDADE" && <span>{resp.nomes.length > 1 ? "(resp. das atividades)" : "(resp. da atividade)"}</span>}
              </>
            )}
          </span>
          {prazoEfetivo(os) && (
            <span className="inline-flex items-center gap-1" data-prazo-os={prazoOs.situacao}>
              <CalendarClock className="w-3.5 h-3.5 text-ink-subtle" aria-hidden="true" /> Prazo {formatarDiaCivil(prazoEfetivo(os))}
              {/* "vence hoje", "no prazo", "cumprido": só quando a frase ainda não falou do prazo (o atraso ou o "prazo hoje") */}
              {prazoOs.situacao !== "SEM_PRAZO" && prazoOs.situacao !== "ATRASADO" && !situacao.detalhes.some((d) => d.startsWith("prazo ")) && (
                <StatusPill tom={TOM_PRAZO[prazoOs.situacao] ?? "previsto"} tamanho="sm" className="ml-1">{textoPrazo(prazoOs, true)}</StatusPill>
              )}
            </span>
          )}
          <SeloDeAtendimento os={os} />
          {atrasoJustificado(os) && (
            <StatusPill tom="previsto" tamanho="sm" data-selo-justificado={os.atrasoJustificadoMotivo} data-selo-responsavel={os.atrasoResponsavel || undefined}>
              Atraso justificado{rotuloMotivoAtraso(os.atrasoJustificadoMotivo) ? `: ${rotuloMotivoAtraso(os.atrasoJustificadoMotivo).toLowerCase()}` : ""}
              {rotuloResponsabilidadeAtraso(os.atrasoResponsavel) ? ` · ${rotuloResponsabilidadeAtraso(os.atrasoResponsavel).toLowerCase()}` : ""}
            </StatusPill>
          )}
          <EtiquetaPedido situacao={os.pedidoClienteSituacao} alvo={{ osIds: [os.id] }} />
          {/* QA-31: o chamado pelo QR tem etiqueta própria (lib/os/quem-abriu); o do portal continua "Chamado do portal" */}
          {os.origem === "PORTAL_CLIENTE" && <span className="inline-flex items-center gap-1" data-origem-portal data-origem-chamado={os.canalAbertura ?? "PORTAL"}><FileBarChart className="w-3 h-3" aria-hidden /> {rotuloOrigemChamado(os)}</span>}
          {os.origem === "WHATSAPP" && <span className="inline-flex items-center gap-1" data-origem-whatsapp><MessageCircle className="w-3 h-3" aria-hidden /> Chamado do WhatsApp</span>}
          {(os.conversasWhatsapp ?? []).map((c: { id: string; titulo: string }) => (
            <Link key={c.id} href={`/atendimento?c=${encodeURIComponent(c.id)}`} data-conversa-os={c.id} className="inline-flex items-center gap-1 text-acento hover:underline">
              <MessageCircle className="w-3 h-3" aria-hidden="true" /> Conversa com {c.titulo}
            </Link>
          ))}
          {os.orcamentoOrigem && (modulos.tem("orcamentos") ? (
            <Link href={`/orcamentos/${os.orcamentoOrigem.id}`} data-orcamento-origem={os.orcamentoOrigem.id} className="inline-flex items-center gap-1 text-acento hover:underline">
              <FileSignature className="w-3 h-3" aria-hidden="true" /> Do orçamento {os.orcamentoOrigem.codigo}
            </Link>
          ) : (
            <span data-orcamento-origem={os.orcamentoOrigem.id} className="inline-flex items-center gap-1">
              <FileSignature className="w-3 h-3" aria-hidden="true" /> Do orçamento {os.orcamentoOrigem.codigo}
            </span>
          ))}
        </p>
      </header>

      <div data-cabecalho-os-andamento className="space-y-3 empty:hidden">
        {status.divergente && <AvisoStatusManual os={os} automatico={status.automatico} onAtualizado={onAtualizado} podeEditar={podeEditar} />}
        {ajustando && <PainelAjusteStatus os={os} manual={status.manual} onAtualizado={onAtualizado} onFechar={() => setAjustando(false)} />}
      </div>
      <EditarOs os={os} aberto={editando} onFechar={() => setEditando(false)} onAtualizado={onAtualizado} />
      {cancelando && (
        <OsInativarBotao osId={os.id} numero={os.chamadoNumero ?? os.numero} status={os.status} variante="oculto" abrirAoMontar
          onFechar={() => setCancelando(false)}
          onAlterado={(novo) => { setCancelando(false); onAtualizado({ status: novo, statusManual: false }); }} />
      )}
    </>
  );
}

function ItemMenu({ children, icone: Icone, onClick, desabilitado, titulo, perigo, dica, dados }: {
  children: React.ReactNode; icone: typeof Pencil; onClick?: () => void; desabilitado?: boolean; titulo?: string; perigo?: boolean; dica?: string;
  dados?: Record<`data-${string}`, string>;
}) {
  return (
    <button type="button" role="menuitem" onClick={onClick} disabled={desabilitado} title={titulo} {...dados}
      className={cn("w-full flex items-start gap-2 px-3 py-2 text-sm text-left hover:bg-surface-page disabled:opacity-60 disabled:cursor-not-allowed", perigo ? "text-atrasado-texto" : "text-ink")}>
      <Icone className={cn("w-4 h-4 mt-0.5 shrink-0", perigo ? "text-atrasado-texto" : "text-ink-muted")} aria-hidden />
      <span className="min-w-0">{children}{dica && <span className="block text-xs text-ink-muted">{dica}</span>}</span>
    </button>
  );
}

/** O botão da próxima ação: faturar e reabrir usam os botões de sempre (com a confirmação deles); o resto leva ao lugar */
function BotaoDaAcao({ acao, os, onIr, gerarMedicao }: {
  acao: ProximaAcao; os: any; onIr: (d: DestinoAcao) => void; gerarMedicao: { carregando: boolean; executar: () => void };
}) {
  const { pode } = usePermissoes();
  if (acao.tipo === "faturar") {
    return (
      <div data-acao-principal="faturar">
        <BotaoFaturar url={`/api/ordens/${os.id}/faturar`} origem="OS" fatura={os.fatura ?? null} faturamento={os.faturamento ?? null} compacto
          podeFaturar={os.status === "CONCLUIDA" && pode("financeiro", "medicoes")} podeVer={pode("financeiro", "visualizar")} />
      </div>
    );
  }
  if (acao.tipo === "reabrir") {
    return <div data-acao-principal="reabrir"><OsInativarBotao osId={os.id} numero={os.chamadoNumero ?? os.numero} status={os.status} /></div>;
  }
  if (acao.tipo === "gerar-medicao") {
    return (
      <Button type="button" onClick={gerarMedicao.executar} loading={gerarMedicao.carregando} data-acao-principal="gerar-medicao">
        <FileBarChart className="w-4 h-4" aria-hidden /> Gerar medição
      </Button>
    );
  }
  return (
    <Button type="button" onClick={() => onIr(acao.destino)} data-acao-principal={acao.tipo}>{acao.rotulo}</Button>
  );
}

/** "Também falta (n)": as outras pendências, um clique de distância */
/** Cada pendência leva ao seu lugar na ficha (lib/os/abas): o atendimento, uma seção ou um bloco */
function destinoDoTambemFalta(p: { chave: string; aba: string }): DestinoAcao {
  const d = destinoDaPendencia(p);
  if (d.tipo === "painel" || d.tipo === "bloco") return d;
  return { tipo: "aba", aba: d.tipo === "secao" ? d.secao : "resumo" };
}

function TambemFalta({ itens, onIr }: { itens: { chave: string; texto: string; aba: string; nivel: string }[]; onIr: (p: { chave: string; aba: string }) => void }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="relative text-right" data-tambem-falta={itens.length}>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} data-abrir-tambem-falta
        className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink">
        Também falta ({itens.length}) <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", aberto && "rotate-180")} aria-hidden />
      </button>
      {aberto && (
        <ul className="absolute right-0 top-full mt-1 z-30 w-72 bg-white border border-surface-border rounded-lg shadow-card-hover py-1 text-left">
          {itens.map((p) => (
            <li key={p.chave}>
              <button type="button" onClick={() => { setAberto(false); onIr(p); }} data-tambem-falta-item={p.chave}
                className={cn("w-full px-3 py-2 text-sm text-left hover:bg-surface-page", p.nivel === "alerta" ? "text-atrasado-texto" : "text-ink")}>
                {p.texto}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
