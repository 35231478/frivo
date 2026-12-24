import { ignorarAcento } from "@/lib/busca-sem-acento";
import type { Metadata } from "next";
import Link from "next/link";
import { Pencil, MapPin } from "lucide-react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { cn } from "@/lib/utils";
import { contarCobertos, dataBR, lerFiltrosPmoc, wherePmoc, LABELS_STATUS_PMOC } from "@/lib/pmoc";
import { PmocStatusSelo } from "@/components/pmoc/pmoc-status-selo";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { LotePmoc } from "@/components/pmoc/pmoc-lote";
import { CheckboxSelecao, CheckboxSelecaoPaginaComMenu, SelecaoLinhasProvider } from "@/components/listagem/selecao-linhas";
import { planosRenovadosEPublicados, renovacoesDosPlanos } from "@/lib/pmoc-renovacao-server";
import { TopoListaPmoc } from "@/components/pmoc/topo-lista-pmoc";
import { configPmoc } from "@/lib/pmoc-documento-server";
import { contarOsPmocAtrasadas, numerosDosPlanos } from "@/lib/pmoc-cumprimento-server";
import { textoPercentual } from "@/lib/pmoc-cumprimento";
import { janela, lerOrdem, lerPaginacao, ordemPrisma, paginaValida, TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { ORDEM_PMOC, ORDEM_PADRAO_PMOC } from "@/lib/listas/ordenacao";
import { ALVO_TOQUE, ENTRE_ALVOS } from "@/lib/listas/alvo-toque";
import {
  ConteudoUrl, ListaUrl, PaginacaoUrl, TabelaProUrl,
} from "@/components/listagem/lista-url";
import { PLANILHA } from "@/lib/planilha";
import { Dica } from "@/components/ui/dica";
import { temFiltro } from "@/lib/listagem/tem-filtro";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "PMOC" };

/** Princípio 7: a base legal sai do corpo da tela e vira o ⓘ do título. */
const AJUDA = "Plano de Manutenção, Operação e Controle dos sistemas de climatização, exigido pela Lei 13.589/2018. Cada plano reúne o local, os equipamentos cobertos, o cronograma e o responsável técnico, e gera o documento para o cliente.";

export default async function PmocListaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const f = lerFiltrosPmoc(sp);
  const session = await exigirModuloNaPagina("pmoc"); // Loja de Módulos: desligado, redireciona e explica
  const { empresaId, permissoes, role } = session.user;
  const podeCriar = pode(permissoes, "pmoc", "criar", role);
  const podeEditar = pode(permissoes, "pmoc", "editar", role);
  const comLote = podeCriar || podeEditar; // as caixas só para quem tem o que fazer com elas (Renovar, Publicar)

  const { diasAviso } = await configPmoc(empresaId);
  const where = await ignorarAcento("Pmoc", empresaId, wherePmoc(empresaId, f, diasAviso));
  // B5: "Só com OS atrasadas" (o link da linha do Painel de Pendências) — os planos que a mesma regra aponta
  if (f.atrasadas) where.id = { in: (await contarOsPmocAtrasadas(empresaId)).planos };
  // 2º ano: os que ainda pedem renovação (a próxima vigência não existe ou está em rascunho)
  if (f.semRenovacao) where.id = { ...(where.id as object | undefined), notIn: await planosRenovadosEPublicados(empresaId) };
  const { pagina: paginaPedida, porPagina } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  const orderBy = ordemPrisma(lerOrdem(sp, ORDEM_PMOC), ORDEM_PMOC, ORDEM_PADRAO_PMOC) as never;

  const total = await prisma.pmoc.count({ where });
  const pagina = paginaValida(paginaPedida, porPagina, total);
  const { skip, take } = janela(pagina, porPagina);
  const pmocs = await prisma.pmoc.findMany({
    where,
    select: {
      id: true, nome: true, status: true, dataInicio: true, dataExpiracao: true, ativo: true, clienteId: true,
      contrato: { select: { status: true } }, // D4: pausado ou encerrado pelo contrato
      cliente: { select: { nome: true, nomeFantasia: true } },
      unidade: { select: { nome: true, cidade: true, estado: true } },
      equipamentos: { select: { equipamento: { select: { ativo: true, unidade: { select: { clienteId: true } } } } } },
    },
    orderBy, skip, take,
  });
  // B5: planejado × executado de cada plano da página (a regra do documento: lib/pmoc-cumprimento)
  const numeros = await numerosDosPlanos(pmocs);
  const renovacoes = await renovacoesDosPlanos(empresaId, pmocs.map((p) => p.id));
  const renovacao = (id: string) => { const r = renovacoes.get(id); return r ? <Link prefetch={false} href={`/pmoc/${r.id}`} title={r.nome} className="relative z-[1] underline text-ink-muted hover:text-primary-600" data-renovacao={r.status}>{r.status === "PUBLICADO" ? "Publicada" : "Em rascunho"}</Link> : null; };
  const cumprido = (p: (typeof pmocs)[number]) => textoPercentual(numeros.get(p.id)?.percentual ?? null);
  const atrasadas = (p: (typeof pmocs)[number]) => numeros.get(p.id)?.osAtrasadas ?? 0;
  // A coluna conta só o que o plano cobre: ativo e do mesmo cliente (lib/pmoc › cobertoPeloPlano)
  const cobertos = (p: (typeof pmocs)[number]) => contarCobertos(p.equipamentos.map((v) => v.equipamento), p.clienteId);

  const local = (u: { nome: string; cidade: string | null; estado: string | null }) => [u.nome, [u.cidade, u.estado].filter(Boolean).join("/")].filter(Boolean).join(" — ");
  // Como no Field, só o Editar na linha: Criar cópia e Inativar ficam no "Mais" do PMOC aberto (pmoc-editor)
  const acoes = (p: (typeof pmocs)[number]) => (
    <div className={cn("flex items-center justify-end", ENTRE_ALVOS)}>
      <Link prefetch={false} href={`/pmoc/${p.id}`} title={podeEditar ? "Editar" : "Visualizar"} aria-label={podeEditar ? "Editar" : "Visualizar"}
        className={cn(ALVO_TOQUE, "p-1.5 rounded-md text-ink-muted hover:text-primary-600 hover:bg-surface-alt")}><Pencil className="w-4 h-4" aria-hidden /></Link>
    </div>
  );

  return (
    <ListaUrl chave="pmoc" paramBusca="busca" qAtual={f.busca}>
    <SelecaoLinhasProvider idsPagina={pmocs.map((p) => p.id)}>
    <div className="space-y-3">
      <TopoListaPmoc
        total={total} podeCriar={podeCriar} podeEditar={podeEditar}
        ajuda={<Dica texto={AJUDA} rotulo="PMOC" lado="direita" />}
        status={[
          ...Object.entries(LABELS_STATUS_PMOC).map(([value, label]) => ({ value, label })),
          { value: "VENCENDO", label: `Vencendo em até ${diasAviso} dias` },
        ]}
      />

      <div className="card overflow-hidden">
        <ConteudoUrl>
        {pmocs.length === 0 ? (
          temFiltro(sp)
            ? <SemResultado busca={f.busca} frase={!f.busca && f.atrasadas ? "Nenhum plano com OS atrasada." : undefined} />
            : <PrimeiraVez frase="Nenhum PMOC cadastrado." acao={podeCriar && <AcaoVazio rotulo="Novo PMOC" href="/pmoc/novo" />} />
        ) : (
        <>
        {/* Celular: um cartão por plano */}
        <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
          {pmocs.map((p) => (
            <li key={p.id} data-pmoc-card={p.id} className={cn("p-4 space-y-1.5", !p.ativo && "opacity-60")}>
              <div className="flex items-start justify-between gap-2">
                <span className="flex items-center gap-1.5 min-w-0">
                  {comLote && <CheckboxSelecao id={p.id} rotulo={p.nome} className="shrink-0" />}
                  <Link prefetch={false} href={`/pmoc/${p.id}`} className="min-w-0 font-semibold text-ink">{p.nome}</Link>
                  {!p.ativo && <span data-selo-inativo className="text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full whitespace-nowrap">Inativo</span>}
                </span>
                <PmocStatusSelo pmoc={p} diasAviso={diasAviso} />
              </div>
              <p className="text-sm text-ink-muted">{nomeExibido(p.cliente)}</p>
              <p className="text-xs text-ink-muted flex items-center gap-1"><MapPin className="w-3 h-3 shrink-0" aria-hidden /> <span className="min-w-0">{local(p.unidade)}</span></p>
              <div className="flex items-center justify-between">
                <span className="text-xs text-ink-subtle">
                  Validade {dataBR(p.dataInicio)} – {dataBR(p.dataExpiracao)} · {cobertos(p)} {cobertos(p) === 1 ? "equipamento" : "equipamentos"}
                </span>
                {acoes(p)}
              </div>
              {renovacoes.has(p.id) && <p className="text-xs text-ink-muted">Renovação: {renovacao(p.id)}</p>}
              {numeros.get(p.id)?.devidas ? (
                <p className="text-xs text-ink-muted" data-cumprimento-card>
                  Cumprido {cumprido(p)}
                  {atrasadas(p) > 0 && <span className="text-atrasado-texto font-semibold"> · {atrasadas(p) === 1 ? "1 OS atrasada" : `${atrasadas(p)} OS atrasadas`}</span>}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
        <TabelaProUrl
          tela="pmoc" padrao="validade" atributos={{ "data-tabela-pmoc": true }}
          barra={<span>{total === 1 ? "1 PMOC" : `${total} PMOC`}</span>}
          colunas={[
            ...(comLote ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 56, cabecalho: <CheckboxSelecaoPaginaComMenu />, classe: "pl-3" }] : []),
            { id: "nome", titulo: "Nome", ordenar: "nome", obrigatoria: true, minimo: 220 },
            { id: "cliente", titulo: "Cliente", ordenar: "cliente", minimo: 160, classe: "truncate" },
            { id: "local", titulo: "Local", ordenar: "local", minimo: 180, classe: "truncate", oculta: true }, // B-2: dá lugar ao Cumprido e às OS atrasadas (volta em "Colunas")
            { id: "equipamentos", titulo: "Equip.", largura: 84, alinhar: "centro", ordenar: "equipamentos" }, // B-2: título curto para caberem o Cumprido e as OS atrasadas em 1366 px
            { id: "status", titulo: "Situação", largura: 150 },
            { id: "cumprido", titulo: "Cumprido", largura: 92, alinhar: "centro" },
            { id: "atrasadas", titulo: "OS atrasadas", largura: 108, alinhar: "centro" },
            { id: "validade", titulo: "Validade", largura: 184, ordenar: "validade" },
            { id: "renovacao", titulo: "Renovação", largura: 104, saiSemEspaco: 1 },
            { id: "acoes", titulo: "Editar", fixa: true, semTitulo: true, largura: 52, alinhar: "direita", classe: "py-0.5" },
          ]}
          linhas={pmocs.map((p) => ({
            id: p.id, atributos: { "data-pmoc-id": p.id }, classe: p.ativo ? undefined : "opacity-60", href: `/pmoc/${p.id}`,
            titulos: { cliente: p.cliente.nomeFantasia ? `${p.cliente.nomeFantasia} · ${p.cliente.nome}` : p.cliente.nome, local: local(p.unidade) },
            celulas: {
              ...(comLote ? { sel: <CheckboxSelecao id={p.id} rotulo={p.nome} /> } : {}),
              nome: (
                <span className="flex items-center gap-2 min-w-0">
                  <Link prefetch={false} href={`/pmoc/${p.id}`} className={cn(PLANILHA.nome, "truncate hover:text-primary-600")}>{p.nome}</Link>
                  {!p.ativo && <span className="text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full whitespace-nowrap">Inativo</span>}
                </span>
              ),
              cliente: <span className={PLANILHA.apagado}>{nomeExibido(p.cliente)}</span>,
              local: <span className={PLANILHA.apagado}>{local(p.unidade)}</span>,
              equipamentos: <span className={cn(PLANILHA.apagado, "tabular-nums")}>{cobertos(p)}</span>,
              status: <PmocStatusSelo pmoc={p} diasAviso={diasAviso} />,
              cumprido: <span className={cn(PLANILHA.apagado, "tabular-nums")} data-cumprido>{cumprido(p)}</span>,
              atrasadas: atrasadas(p) > 0
                ? <span className="tabular-nums font-semibold text-atrasado-texto" data-os-atrasadas>{atrasadas(p)}</span>
                : <span className={cn(PLANILHA.apagado, "tabular-nums")} data-os-atrasadas>0</span>,
              validade: <span className={cn(PLANILHA.apagado, PLANILHA.data)}>{dataBR(p.dataInicio)} – {dataBR(p.dataExpiracao)}</span>,
              renovacao: renovacao(p.id) ?? <span className={PLANILHA.apagado}>–</span>,
              acoes: acoes(p),
            },
          }))}
        />
        </>
        )}
        </ConteudoUrl>
        <div className="px-4 py-3 border-t border-surface-border">
          <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="PMOC" estilo="field" padrao={TAMANHO_OPERACIONAL} />
        </div>
      </div>
    </div>
    {comLote && <LotePmoc />}
    </SelecaoLinhasProvider>
    </ListaUrl>
  );
}
