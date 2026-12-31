import { ignorarAcento } from "@/lib/busca-sem-acento";
import type { Metadata } from "next";
import Link from "next/link";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { pode } from "@/lib/permissoes";
import { cn } from "@/lib/utils";
import { contarCobertos, dataBR, dataISO, hojeISO, lerFiltrosPmoc, wherePmoc, LABELS_STATUS_PMOC } from "@/lib/pmoc";
import { PmocStatusSelo } from "@/components/pmoc/pmoc-status-selo";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { podeVerClientes, podeVerFornecedores } from "@/lib/clientes/perfis";
import { LotePmoc } from "@/components/pmoc/pmoc-lote";
import { CheckboxSelecao, CheckboxSelecaoPaginaComMenu, SelecaoLinhasProvider } from "@/components/listagem/selecao-linhas";
import { planosRenovadosEPublicados, renovacoesDosPlanos } from "@/lib/pmoc-renovacao-server";
import { TopoListaPmoc } from "@/components/pmoc/topo-lista-pmoc";
import { configPmoc, destinosDosPlanos } from "@/lib/pmoc-documento-server";
import { contarOsPmocAtrasadas, numerosDosPlanos } from "@/lib/pmoc-cumprimento-server";
import { textoPercentual } from "@/lib/pmoc-cumprimento";
import { janela, lerOrdem, lerPaginacao, ordemPrisma, paginaValida, TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { ORDEM_PMOC, ORDEM_PADRAO_PMOC } from "@/lib/listas/ordenacao";
import {
  ConteudoUrl, ListaUrl, PaginacaoUrl, TabelaProUrl,
} from "@/components/listagem/lista-url";
import { LugarBarraCartoes } from "@/components/listagem/barra-cartoes";
import { AcoesLinhaPmoc } from "@/components/pmoc/acoes-linha-pmoc";
import { AvatarCliente } from "@/components/ui/avatar-cliente";
import { StatusPill } from "@/components/ui/status-pill";
import { configArt } from "@/lib/arts/art-server";
import { artsSemUso } from "@/lib/arts/sem-uso-server";
import { diasAvisoLaudo, laudosAtuaisDosLocais } from "@/lib/pmoc-laudos-server";
import { artDoPlano, laudoDoPlano, localizacaoDoPlano, situacaoDoMesDoPlano, type TomDaColuna } from "@/lib/pmoc-lista";
import { tituloCompetencia } from "@/lib/pmoc-relatorio-mensal";
import { PLANILHA } from "@/lib/planilha";
import { Dica } from "@/components/ui/dica";
import { temFiltro } from "@/lib/listagem/tem-filtro";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "PMOC" };

/** Princípio 7: a base legal sai do corpo da tela e vira o ⓘ do título. */
const AJUDA = "Plano de Manutenção, Operação e Controle dos sistemas de climatização, exigido pela Lei 13.589/2018. Cada plano reúne o local, os equipamentos cobertos, o cronograma e o responsável técnico, e gera o documento para o cliente.";

/** A cor do texto da ART e do laudo no cartão e na tabela (o número da ART em dia fica neutro) */
const TEXTO_DO_TOM: Record<TomDaColuna, string> = { ok: "", previsto: "", atencao: "text-atencao-texto font-medium", atrasado: "text-atrasado-texto font-medium" };

export default async function PmocListaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const f = lerFiltrosPmoc(sp);
  const session = await exigirModuloNaPagina("pmoc"); // Loja de Módulos: desligado, redireciona e explica
  const { empresaId, permissoes, role } = session.user;
  const podeCriar = pode(permissoes, "pmoc", "criar", role);
  const podeEditar = pode(permissoes, "pmoc", "editar", role);
  const comLote = podeCriar || podeEditar; // as caixas só para quem tem o que fazer com elas (Renovar, Publicar)
  // Quem não abre a logo do cliente (a regra da rota dela) vê as iniciais
  const p = (m: Parameters<typeof pode>[1], a: Parameters<typeof pode>[2]) => pode(permissoes, m, a, role);
  const veLogo = podeVerClientes(p) || podeVerFornecedores(p);

  const { diasAviso } = await configPmoc(empresaId);
  const where = await ignorarAcento("Pmoc", empresaId, wherePmoc(empresaId, f, diasAviso));
  // B5: "Só com OS atrasadas" (o link da linha do Painel de Pendências) — os planos que a mesma regra aponta
  if (f.atrasadas) where.id = { in: (await contarOsPmocAtrasadas(empresaId)).planos };
  // 2º ano: os que ainda pedem renovação (a próxima vigência não existe ou está em rascunho)
  if (f.semRenovacao) where.id = { ...(where.id as object | undefined), notIn: await planosRenovadosEPublicados(empresaId) };
  const { pagina: paginaPedida, porPagina } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  const orderBy = ordemPrisma(lerOrdem(sp, ORDEM_PMOC), ORDEM_PMOC, ORDEM_PADRAO_PMOC) as never;

  // A página pedida sai junto com o total; só o endereço com página além da última lê de novo
  const lerPagina = (n: number) => lerPorPartes({
    where,
    select: {
      id: true, nome: true, status: true, dataInicio: true, dataExpiracao: true, ativo: true, clienteId: true, unidadeId: true,
      rtNome: true, rtCrea: true, artId: true, artNumero: true, contratoId: true,
      art: { select: { tipo: true, clienteId: true, termino: true, encerradaEm: true, itens: { select: { id: true, clienteId: true, unidadeId: true, contratoId: true, termino: true, encerradoEm: true } } } },
      contrato: { select: { status: true } }, // D4: pausado ou encerrado pelo contrato
      cliente: { select: { nome: true, nomeFantasia: true, atualizadoEm: true } }, // sem a logo: é a imagem inteira
      unidade: { select: { nome: true, logradouro: true, numero: true, bairro: true, cidade: true, estado: true } },
      equipamentos: { select: { equipamento: { select: { ativo: true, unidadeId: true, unidade: { select: { clienteId: true } } } } } },
    },
    orderBy, ...janela(n, porPagina),
  } satisfies Prisma.PmocFindManyArgs, (a) => prisma.pmoc.findMany(a), 3);
  const [total, pedida] = await Promise.all([prisma.pmoc.count({ where }), lerPagina(paginaPedida)]);
  const pagina = paginaValida(paginaPedida, porPagina, total);
  const pmocs = pagina === paginaPedida ? pedida : await lerPagina(pagina);
  const agora = new Date();
  // B5: planejado × executado de cada plano da página (a regra do documento: lib/pmoc-cumprimento)
  const [numeros, renovacoes, laudos, destinos, cfgArt, avisoLaudo, comLogo, parados] = await Promise.all([
    numerosDosPlanos(pmocs), renovacoesDosPlanos(empresaId, pmocs.map((p) => p.id)), laudosAtuaisDosLocais(empresaId, pmocs.map((p) => p.unidadeId)),
    podeEditar ? destinosDosPlanos(pmocs, empresaId) : null, configArt(empresaId), diasAvisoLaudo(empresaId),
    // Como na lista de clientes: aqui só quem tem logo; a imagem vem por /api/clientes/[id]/logo
    veLogo ? prisma.cliente.findMany({ where: { empresaId, id: { in: [...new Set(pmocs.map((p) => p.clienteId))] }, logo: { startsWith: "data:image/" }, NOT: { logo: { startsWith: "data:image/heic" } } }, select: { id: true } }) : [],
    artsSemUso(empresaId, agora),
  ]);
  const temLogo = new Set(comLogo.map((c) => c.id));
  const mes = hojeISO(agora).slice(0, 7);
  const linhas = pmocs.map((p) => {
    const n = numeros.get(p.id), r = renovacoes.get(p.id);
    return {
      p, cumprido: textoPercentual(n?.percentual ?? null), devidas: n?.devidas ?? 0, atrasadas: n?.osAtrasadas ?? 0,
      // Só o que o plano cobre: ativo e do mesmo cliente (lib/pmoc › cobertoPeloPlano)
      cobertos: contarCobertos(p.equipamentos.map((v) => v.equipamento), p.clienteId),
      local: localizacaoDoPlano(p.unidade), doMes: situacaoDoMesDoPlano(mes, n?.mes), rt: p.rtNome?.trim() || null,
      art: artDoPlano(p, cfgArt.avisoDias, agora, parados), laudo: laudoDoPlano(laudos.get(p.unidadeId), avisoLaudo, agora),
      logo: temLogo.has(p.clienteId) ? `/api/clientes/${p.clienteId}/logo?v=${p.cliente.atualizadoEm.getTime()}` : null,
      renovacao: r ? <Link prefetch={false} href={`/pmoc/${r.id}`} title={r.nome} className="relative z-[1] underline text-ink-muted hover:text-primary-600" data-renovacao={r.status}>{r.status === "PUBLICADO" ? "Publicada" : "Em rascunho"}</Link> : null,
      acoes: (
        <AcoesLinhaPmoc destino={destinos?.get(p.id) ?? null}
          plano={{ id: p.id, nome: p.nome, status: p.status, ativo: p.ativo, dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)! }} />
      ),
    };
  });
  const nomeInteiro = (c: { nome: string; nomeFantasia: string | null }) => (c.nomeFantasia && c.nomeFantasia !== c.nome ? `${c.nomeFantasia} · ${c.nome}` : c.nome);
  const vazio = <span className={PLANILHA.apagado}>—</span>;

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
        {/* Celular: um cartão por plano (docs/padrao-celular.md); o toque em qualquer ponto dele abre o plano */}
        <LugarBarraCartoes tela="pmoc" className="md:hidden" />
        <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
          {linhas.map(({ p, ...l }) => (
            <li key={p.id} data-pmoc-card={p.id} className={cn("relative flex items-start gap-2 pl-4 pr-2 py-3", !p.ativo && "opacity-60")}>
              {comLote && <CheckboxSelecao id={p.id} rotulo={p.nome} className="relative z-[1] shrink-0" />}
              <div className="min-w-0 flex-1 space-y-1">
                <Link prefetch={false} href={`/pmoc/${p.id}`} className="block font-semibold text-ink break-words after:absolute after:inset-0">{p.nome}</Link>
                <p className="text-sm text-ink-muted break-words">{nomeExibido(p.cliente)}</p>
                <p className="text-xs text-ink-muted break-words">{l.local}</p>
                <p className="text-xs text-ink-muted tabular-nums">
                  {dataBR(p.dataInicio)} a {dataBR(p.dataExpiracao)} · {l.cobertos} {l.cobertos === 1 ? "equipamento" : "equipamentos"}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <PmocStatusSelo pmoc={p} diasAviso={diasAviso} />
                  {!p.ativo && <span data-selo-inativo className="text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full whitespace-nowrap">Inativo</span>}
                  {l.doMes && <StatusPill tom={l.doMes.tom} tamanho="sm" data-mes-card={l.doMes.situacao}>{tituloCompetencia(mes).split(" ")[0]}: {l.doMes.texto.toLowerCase()}</StatusPill>}
                </div>
                {l.devidas > 0 && (
                  <p className="text-xs text-ink-muted" data-cumprimento-card>
                    Cumprido {l.cumprido}
                    {l.atrasadas > 0 && <span className="text-atrasado-texto font-semibold"> · {l.atrasadas === 1 ? "1 OS atrasada" : `${l.atrasadas} OS atrasadas`}</span>}
                  </p>
                )}
                {l.renovacao && <p className="text-xs text-ink-muted">Renovação: {l.renovacao}</p>}
                <p className="flex flex-wrap gap-x-3 text-xs text-ink-muted" data-documentos-card>
                  <span>{l.rt ? `RT ${l.rt}` : "Sem RT"}</span>
                  <span className={l.art ? TEXTO_DO_TOM[l.art.tom] : undefined}>{l.art ? `ART ${[l.art.texto, l.art.aviso].filter(Boolean).join(" ")}` : "Sem ART"}</span>
                  <span className={l.laudo ? TEXTO_DO_TOM[l.laudo.tom] : undefined}>{l.laudo ? `Laudo ${l.laudo.texto.toLowerCase()}` : "Sem laudo"}</span>
                </p>
              </div>
              <div className="relative z-[1]">{l.acoes}</div>
            </li>
          ))}
        </ul>
        <TabelaProUrl
          tela="pmoc" padrao="validade" larguraReal atributos={{ "data-tabela-pmoc": true }}
          barra={<span>{total === 1 ? "1 PMOC" : `${total} PMOC`}</span>}
          colunas={[
            ...(comLote ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 56, cabecalho: <CheckboxSelecaoPaginaComMenu />, classe: "pl-3" }] : []),
            // As do Field, na ordem dele; depois as nossas. O que não cabe rola para o lado, com o nome e as ações presos
            { id: "nome", titulo: "Nome", ordenar: "nome", obrigatoria: true, largura: 260, cresce: true },
            { id: "cliente", titulo: "Cliente", ordenar: "cliente", largura: 190 },
            { id: "local", titulo: "Localização", ordenar: "local", largura: 210, classe: "truncate" },
            { id: "status", titulo: "Situação", largura: 108 },
            { id: "inicio", titulo: "Data de início", largura: 112, ordenar: "inicio" },
            { id: "validade", titulo: "Data de término", largura: 116, ordenar: "validade" },
            { id: "renovacao", titulo: "Renovação", largura: 104 },
            { id: "mes", titulo: "Mês atual", dica: "As manutenções previstas para este mês", largura: 124 },
            { id: "atrasadas", titulo: "OS atrasadas", largura: 92, alinhar: "centro" },
            { id: "cumprido", titulo: "Cumprido", largura: 92, alinhar: "centro" },
            { id: "equipamentos", titulo: "Equip.", dica: "Equipamentos cobertos", largura: 84, alinhar: "centro", ordenar: "equipamentos" },
            { id: "rt", titulo: "RT", dica: "Responsável técnico", largura: 160, classe: "truncate" },
            { id: "art", titulo: "ART", largura: 210, classe: "truncate" },
            { id: "laudo", titulo: "Laudo", dica: "Laudo da qualidade do ar do local", largura: 124 },
            { id: "acoes", titulo: "Ações", fixa: true, grudada: true, largura: 64, alinhar: "direita", classe: "py-0.5" },
          ]}
          linhas={linhas.map(({ p, ...l }) => ({
            id: p.id, atributos: { "data-pmoc-id": p.id }, classe: p.ativo ? undefined : "opacity-60", href: `/pmoc/${p.id}`,
            titulos: {
              nome: p.nome, cliente: nomeInteiro(p.cliente), local: l.local, mes: l.doMes?.titulo,
              rt: [l.rt, p.rtCrea?.trim()].filter(Boolean).join(" · ") || undefined, art: l.art?.titulo, laudo: l.laudo?.titulo,
            },
            celulas: {
              ...(comLote ? { sel: <CheckboxSelecao id={p.id} rotulo={p.nome} /> } : {}),
              nome: (
                <span className="flex items-center gap-2 min-w-0">
                  <Link prefetch={false} href={`/pmoc/${p.id}`} className={cn(PLANILHA.nome, "truncate hover:text-primary-600")}>{p.nome}</Link>
                  {!p.ativo && <span data-selo-inativo className="text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full whitespace-nowrap">Inativo</span>}
                </span>
              ),
              cliente: (
                <span className="flex items-center gap-2 min-w-0">
                  <AvatarCliente nome={nomeExibido(p.cliente)} logoUrl={l.logo} size={22} title={nomeInteiro(p.cliente)} />
                  <span className={cn(PLANILHA.apagado, "truncate")}>{nomeExibido(p.cliente)}</span>
                </span>
              ),
              local: <span className={PLANILHA.apagado}>{l.local}</span>,
              status: <PmocStatusSelo pmoc={p} diasAviso={diasAviso} />,
              inicio: <span className={cn(PLANILHA.apagado, PLANILHA.data)}>{dataBR(p.dataInicio)}</span>,
              validade: <span className={cn(PLANILHA.apagado, PLANILHA.data)}>{dataBR(p.dataExpiracao)}</span>,
              renovacao: l.renovacao ?? vazio,
              mes: l.doMes ? <StatusPill tom={l.doMes.tom} tamanho="sm" data-mes-do-plano={l.doMes.situacao}>{l.doMes.texto}</StatusPill> : vazio,
              atrasadas: l.atrasadas > 0
                ? <span className="tabular-nums font-semibold text-atrasado-texto" data-os-atrasadas>{l.atrasadas}</span>
                : <span className={cn(PLANILHA.apagado, "tabular-nums")} data-os-atrasadas>0</span>,
              cumprido: <span className={cn(PLANILHA.apagado, "tabular-nums")} data-cumprido>{l.cumprido}</span>,
              equipamentos: <span className={cn(PLANILHA.apagado, "tabular-nums")}>{l.cobertos}</span>,
              rt: l.rt ? <span className={PLANILHA.apagado}>{l.rt}</span> : vazio,
              art: l.art ? <span className={cn(PLANILHA.apagado, "tabular-nums", TEXTO_DO_TOM[l.art.tom])} data-art-do-plano={l.art.tom}>{[l.art.texto, l.art.aviso].filter(Boolean).join(" · ")}</span> : vazio,
              laudo: l.laudo ? <StatusPill tom={l.laudo.tom} tamanho="sm" data-laudo-do-plano={l.laudo.texto}>{l.laudo.texto}</StatusPill> : vazio,
              acoes: l.acoes,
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
