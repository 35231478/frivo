"use client";

/**
 * FICHA DA OS — as linhas que estavam soltas embaixo do cabeçalho (a "linha 3" da parte 1): quem responde,
 * o prazo com a situação e os selos dele, e de onde a OS veio. São dados da ficha, não do topo: o topo
 * fica com a frase, a trilha e o botão. Cada linha é um par rótulo/valor, para entrar num <dl> da ficha.
 */
import Link from "next/link";
import { FileBarChart, FileSignature, History, MessageCircle } from "lucide-react";
import { StatusPill, TOM_PRAZO } from "@/components/ui/status-pill";
import { SeloDeAtendimento } from "@/components/os/central/prazo-atendimento";
import { EtiquetaPedido } from "@/components/pedido-cliente/etiqueta-pedido";
import { useModulos } from "@/components/providers/modulos-provider";
import { formatarDiaCivil, textoPrazo } from "@/lib/os/prazos";
import { atrasoJustificado, prazoEfetivo, rotuloMotivoAtraso, rotuloResponsabilidadeAtraso } from "@/lib/os/prazo-execucao";
import { responsavelDoCabecalho } from "@/lib/os/responsavel-cabecalho";
import { rotuloOrigemChamado } from "@/lib/os/quem-abriu";
import type { CentralOs } from "@/lib/os/central";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { Dica } from "@/components/ui/dica";
import { formatarInstante } from "@/lib/utils";

function Linha({ rotulo, children, ...dados }: { rotulo: string; children: React.ReactNode } & Record<`data-${string}`, string | undefined>) {
  return (
    <div className="flex gap-2 items-start" {...dados}>
      <dt className="text-ink-muted w-24 shrink-0">{rotulo}</dt>
      <dd className="text-ink min-w-0 flex-1 break-words">{children}</dd>
    </div>
  );
}

/** Quem responde pela OS: o responsável dela ou, sem ele, o das atividades */
export function LinhaResponsavel({ os }: { os: any }) {
  const resp = responsavelDoCabecalho(os);
  return (
    <Linha rotulo="Responsável" data-responsavel-cabecalho={resp.origem}>
      {resp.origem === "NENHUM" ? <span className="text-ink-muted">Sem responsável</span> : (
        <>
          {resp.nomes.slice(0, 2).join(", ")}{resp.nomes.length > 2 ? ` +${resp.nomes.length - 2}` : ""}
          {resp.origem === "ATIVIDADE" && <span className="text-ink-muted">{resp.nomes.length > 1 ? " (resp. das atividades)" : " (resp. da atividade)"}</span>}
        </>
      )}
    </Linha>
  );
}

/** O prazo da OS com a situação (no prazo, vence hoje, atrasada, encerrada), o atraso justificado e o prazo do contrato */
export function LinhaPrazoDaOs({ os, central }: { os: any; central: Pick<CentralOs, "prazoOs"> }) {
  const dia = prazoEfetivo(os);
  const s = central.prazoOs;
  return (
    <Linha rotulo="Prazo" data-prazo-os={s.situacao}>
      <span className="flex flex-wrap items-center gap-1.5">
        <span data-dia>{formatarDiaCivil(dia)}</span>
        {dia && s.situacao !== "SEM_PRAZO" && <StatusPill tom={TOM_PRAZO[s.situacao] ?? "previsto"} tamanho="sm" data-situacao-prazo={s.situacao}>{textoPrazo(s, true)}</StatusPill>}
        {atrasoJustificado(os) && (
          <StatusPill tom="previsto" tamanho="sm" data-selo-justificado={os.atrasoJustificadoMotivo} data-selo-responsavel={os.atrasoResponsavel || undefined}>
            Atraso justificado{rotuloMotivoAtraso(os.atrasoJustificadoMotivo) ? `: ${rotuloMotivoAtraso(os.atrasoJustificadoMotivo).toLowerCase()}` : ""}
            {rotuloResponsabilidadeAtraso(os.atrasoResponsavel) ? ` · ${rotuloResponsabilidadeAtraso(os.atrasoResponsavel).toLowerCase()}` : ""}
          </StatusPill>
        )}
        <SeloDeAtendimento os={os} />
      </span>
    </Linha>
  );
}

/** De onde a OS veio: o chamado do portal, do QR ou do WhatsApp (com a conversa), o orçamento de origem e o pedido do cliente */
export function LinhaOrigem({ os }: { os: any }) {
  const modulos = useModulos();
  const conversas: { id: string; titulo: string }[] = os.conversasWhatsapp ?? [];
  const tem = os.origem === "PORTAL_CLIENTE" || os.origem === "WHATSAPP" || conversas.length > 0 || !!os.orcamentoOrigem || !!os.pedidoClienteSituacao;
  if (!tem) return null;
  return (
    <Linha rotulo="Origem" data-origem-os="">
      <span className="flex flex-col items-start gap-1">
        {/* QA-31: o chamado pelo QR tem etiqueta própria (lib/os/quem-abriu); o do portal continua "Chamado do portal" */}
        {os.origem === "PORTAL_CLIENTE" && <span className="inline-flex items-center gap-1" data-origem-portal data-origem-chamado={os.canalAbertura ?? "PORTAL"}><FileBarChart className="w-3.5 h-3.5 text-ink-subtle" aria-hidden /> {rotuloOrigemChamado(os)}</span>}
        {os.origem === "WHATSAPP" && <span className="inline-flex items-center gap-1" data-origem-whatsapp><MessageCircle className="w-3.5 h-3.5 text-ink-subtle" aria-hidden /> Chamado do WhatsApp</span>}
        {conversas.map((c) => (
          <Link key={c.id} href={`/atendimento?c=${encodeURIComponent(c.id)}`} data-conversa-os={c.id} className="inline-flex items-center gap-1 text-acento hover:underline">
            <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" /> Conversa com {c.titulo}
          </Link>
        ))}
        {os.orcamentoOrigem && (modulos.tem("orcamentos") ? (
          <LinkSePode href={`/orcamentos/${os.orcamentoOrigem.id}`} data-orcamento-origem={os.orcamentoOrigem.id} className="inline-flex items-center gap-1 text-acento hover:underline">
            <FileSignature className="w-3.5 h-3.5" aria-hidden="true" /> Do orçamento {os.orcamentoOrigem.codigo}
          </LinkSePode>
        ) : (
          <span data-orcamento-origem={os.orcamentoOrigem.id} className="inline-flex items-center gap-1">
            <FileSignature className="w-3.5 h-3.5 text-ink-subtle" aria-hidden="true" /> Do orçamento {os.orcamentoOrigem.codigo}
          </span>
        ))}
        {/* Pedido do cliente: "Aguardando pedido" abre a gaveta com 1 clique (lib/pedido-cliente) */}
        <EtiquetaPedido situacao={os.pedidoClienteSituacao} alvo={{ osIds: [os.id] }} />
      </span>
    </Linha>
  );
}

/** OS do que já foi feito: quem registrou depois do serviço, e quando (lib/os/ja-feita/registro). No topo, à vista */
export function MarcaRegistroDepois({ marca }: { marca?: { quem: string | null; em: string | Date } | null }) {
  if (!marca) return null;
  return (
    <p className="mt-2 flex items-start gap-1.5 text-xs text-ink-muted" data-registrada-depois>
      <History className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
      <span><strong className="font-semibold text-ink">Registrada depois do serviço</strong>{marca.quem ? `, por ${marca.quem}` : ""}, em {formatarInstante(marca.em, "dd/MM/yyyy 'às' HH:mm")}</span>
    </p>
  );
}

/**
 * O que o orçamento combinou e a OS não guarda: com quem falar, o prazo escrito e as observações internas. Lidos do
 * orçamento, sem cópia: as observações da OS e da atividade saem no relatório do cliente, e estas não podem sair.
 */
export function LinhasDoOrcamento({ os }: { os: any }) {
  const o = os.orcamentoOrigem;
  if (!o) return null;
  const contato = o.contatoCliente, observacao = o.observacao?.trim(), prazo = o.prazoExecucao?.trim();
  return (
    <>
      {contato && (
        <Linha rotulo="A/C" data-contato-do-orcamento="">
          {contato.nome}{contato.cargo ? ` (${contato.cargo})` : ""}
          {contato.telefone && <> · <a href={`tel:${contato.telefone.replace(/[^\d+]/g, "")}`} className="text-acento hover:underline">{contato.telefone}</a></>}
        </Linha>
      )}
      {prazo && <Linha rotulo="Execução" data-prazo-do-orcamento="">{prazo}</Linha>}
      {observacao && (
        <div className="flex gap-2 items-start" data-observacao-do-orcamento>
          <dt className="text-ink-muted w-24 shrink-0">Observações internas <Dica texto="Escritas no orçamento. Não saem no relatório do cliente." /></dt>
          <dd className="text-ink min-w-0 flex-1 break-words whitespace-pre-wrap">{observacao}</dd>
        </div>
      )}
    </>
  );
}
