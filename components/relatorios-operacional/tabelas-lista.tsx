"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { cn, formatarData, formatarMoeda, LABELS_STATUS_ORCAMENTO, LABELS_STATUS_OS } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { StatusPill, TOM_ESTAGIO_OS, type TomStatus } from "@/components/ui/status-pill";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import type { LinhaOrcamentoRelatorio } from "@/lib/relatorios-operacional/orcamentos-server";
import type { LinhaOsRelatorio } from "@/lib/relatorios-operacional/ordens-server";

const TOM_ORCAMENTO: Record<string, TomStatus> = { APROVADO: "ok", CONVERTIDA: "ok-solido", REPROVADO: "atrasado" };

export function Cartao({ href, atributo, id, children }: { href?: string; atributo: string; id: string; children: ReactNode }) {
  const dados = { [atributo]: id };
  return href ? <Link href={href} prefetch={false} className="card block p-3 hover:border-acento" {...dados}>{children}</Link> : <div className="card p-3" {...dados}>{children}</div>;
}

/** As OS que formaram o número: cada linha abre a OS */
export function TabelaOrdens({ linhas, abreOs }: { linhas: LinhaOsRelatorio[]; abreOs: boolean }) {
  const href = (id: string) => (abreOs ? `/ordens/${id}` : undefined);
  const situacao = (s: string) => <StatusPill tom={TOM_ESTAGIO_OS[s] ?? "previsto"} tamanho="sm">{LABELS_STATUS_OS[s] ?? s}</StatusPill>;
  return (
    <TabelaPro
      tela="relatorio-lista-ordens"
      colunas={[
        { id: "os", titulo: "OS", largura: 130, obrigatoria: true },
        { id: "cliente", titulo: "Cliente", obrigatoria: true, classe: "truncate" },
        { id: "local", titulo: "Local", largura: 170, classe: "truncate" },
        { id: "tipo", titulo: "Tipo de OS", largura: 160, classe: "truncate" },
        { id: "colaboradores", titulo: "Colaboradores", largura: 190, classe: "truncate" },
        { id: "situacao", titulo: "Situação", largura: 170 },
        { id: "abertura", titulo: "Abertura", largura: 110 },
        { id: "conclusao", titulo: "Conclusão", largura: 110 },
      ]}
      linhas={linhas.map((l) => ({
        id: l.id, href: href(l.id), atributos: { "data-os": l.id },
        titulos: { cliente: l.cliente, local: l.local ?? undefined, tipo: l.tipo ?? undefined, colaboradores: l.colaboradores.join(", ") || undefined },
        celulas: {
          os: <span className={cn(PLANILHA.codigo, abreOs && "text-acento")}>{l.numero}</span>,
          cliente: <span className={PLANILHA.nome}>{l.cliente}</span>,
          local: <span className={PLANILHA.apagado}>{l.local ?? "—"}</span>,
          tipo: <span className={PLANILHA.apagado}>{l.tipo ?? "—"}</span>,
          colaboradores: <span className={PLANILHA.apagado}>{l.colaboradores.join(", ") || "—"}</span>,
          situacao: situacao(l.status),
          abertura: <span className={PLANILHA.data}>{formatarData(l.abertura)}</span>,
          conclusao: <span className={PLANILHA.data}>{l.conclusao ? formatarData(l.conclusao) : "—"}</span>,
        },
      }))}
      cartoes={
        <div className="p-3 grid grid-cols-1 gap-2">
          {linhas.map((l) => (
            <Cartao key={l.id} href={href(l.id)} atributo="data-cartao-os" id={l.id}>
              <span className="flex items-center justify-between gap-2"><span className={cn("font-display font-semibold tabular-nums", abreOs && "text-acento")}>{l.numero}</span>{situacao(l.status)}</span>
              <span className="block text-sm font-medium text-ink truncate mt-0.5">{l.cliente}</span>
              <span className="block text-xs text-ink-muted truncate">{[l.local, l.tipo].filter(Boolean).join(" · ")}</span>
              <span className="flex justify-between gap-2 text-xs text-ink-muted mt-1.5"><span className="truncate">{l.colaboradores.join(", ") || "Sem colaborador"}</span><span className="tabular-nums whitespace-nowrap">{formatarData(l.abertura)}{l.conclusao && ` a ${formatarData(l.conclusao)}`}</span></span>
            </Cartao>
          ))}
        </div>
      }
    />
  );
}

/** Os orçamentos que formaram o valor. Só chega aqui para quem vê orçamentos: cada linha abre o orçamento */
export function TabelaOrcamentos({ linhas }: { linhas: LinhaOrcamentoRelatorio[] }) {
  const situacao = (s: string) => <StatusPill tom={TOM_ORCAMENTO[s] ?? "previsto"} tamanho="sm">{LABELS_STATUS_ORCAMENTO[s] ?? s}</StatusPill>;
  const valor = (v: number, forte = false) => <span className={cn("tabular-nums whitespace-nowrap", forte ? "font-semibold text-ink" : PLANILHA.apagado)}>{formatarMoeda(v)}</span>;
  return (
    <TabelaPro
      tela="relatorio-lista-orcamentos"
      colunas={[
        { id: "codigo", titulo: "Orçamento", largura: 130, obrigatoria: true },
        { id: "cliente", titulo: "Cliente", obrigatoria: true, classe: "truncate" },
        { id: "nome", titulo: "Título", largura: 220, classe: "truncate" },
        { id: "vendedor", titulo: "Vendedor", largura: 150, classe: "truncate" },
        { id: "situacao", titulo: "Situação", largura: 130 },
        { id: "data", titulo: "Data", largura: 110 },
        { id: "servicos", titulo: "Serviços", largura: 125, alinhar: "direita" },
        { id: "produtos", titulo: "Produtos", largura: 125, alinhar: "direita" },
        { id: "total", titulo: "Total", largura: 125, alinhar: "direita" },
      ]}
      linhas={linhas.map((l) => ({
        id: l.id, href: `/orcamentos/${l.id}`, atributos: { "data-orcamento": l.id }, titulos: { cliente: l.cliente, nome: l.nome, vendedor: l.vendedor ?? undefined },
        celulas: {
          codigo: <span className={cn(PLANILHA.codigo, "text-acento")}>{l.codigo}</span>,
          cliente: <span className={PLANILHA.nome}>{l.cliente}</span>,
          nome: <span className={PLANILHA.apagado}>{l.nome}</span>,
          vendedor: <span className={PLANILHA.apagado}>{l.vendedor ?? "—"}</span>,
          situacao: situacao(l.status),
          data: <span className={PLANILHA.data}>{formatarData(l.em)}</span>,
          servicos: valor(l.servicos), produtos: valor(l.produtos), total: valor(l.total, true),
        },
      }))}
      cartoes={
        <div className="p-3 grid grid-cols-1 gap-2">
          {linhas.map((l) => (
            <Cartao key={l.id} href={`/orcamentos/${l.id}`} atributo="data-cartao-orcamento" id={l.id}>
              <span className="flex items-center justify-between gap-2"><span className="font-display font-semibold tabular-nums text-acento">{l.codigo}</span>{situacao(l.status)}</span>
              <span className="block text-sm font-medium text-ink truncate mt-0.5">{l.cliente}</span>
              <span className="block text-xs text-ink-muted truncate">{l.nome}</span>
              <span className="flex justify-between gap-2 text-xs text-ink-muted mt-1.5"><span className="tabular-nums">{formatarData(l.em)}</span>{valor(l.total, true)}</span>
            </Cartao>
          ))}
        </div>
      }
    />
  );
}
