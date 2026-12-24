"use client";

/**
 * FICHA DA OS — as linhas que estavam soltas embaixo do cabeçalho (a "linha 3" da parte 1): quem responde,
 * o prazo com a situação e os selos dele, e de onde a OS veio. São dados da ficha, não do topo: o topo
 * fica com a frase, a trilha e o botão. Cada linha é um par rótulo/valor, para entrar num <dl> da ficha.
 */
import Link from "next/link";
import { FileBarChart, FileSignature, MessageCircle } from "lucide-react";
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
