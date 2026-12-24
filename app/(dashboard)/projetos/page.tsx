import { ignorarAcento } from "@/lib/busca-sem-acento";
import type { Metadata } from "next";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { cn } from "@/lib/utils";
import { janela, lerOrdem, lerPaginacao, ordemPrisma, paginaValida, TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { ORDEM_PADRAO_PROJETOS, ORDEM_PROJETOS } from "@/lib/listas/ordenacao";
import { dataBR, dataISO, filtrouProjetos, hojeISO, LABEL_SITUACAO, lerFiltrosProjetos, prazoDaObra, ROTULO_EM_ANDAMENTO, SITUACOES, textoPrazo, TOM_PRAZO, TOM_SITUACAO, whereProjetos, type Situacao } from "@/lib/projetos/regras";
import { avancoDosProjetos } from "@/lib/projetos/servidor";
import { financeiroDasObras } from "@/lib/projetos/medicao-financeiro-server";
import { pendenciasDasMedicoes } from "@/lib/projetos/medicao-pendencias-server";
import { reais } from "@/lib/projetos/planilha";
import { StatusPill } from "@/components/ui/status-pill";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { NovoProjetoBotao } from "@/components/projetos/projeto-gaveta";
import { BarraAvanco } from "@/components/projetos/barra-avanco";
import { ConteudoUrl, ListaUrl, PaginacaoUrl, TabelaProUrl } from "@/components/listagem/lista-url";
import { ContadoresObras, TopoListaObras } from "@/components/projetos/projetos-barra";
import { BarraDaLista } from "@/components/listagem/filtros-lista";
import { PLANILHA } from "@/lib/planilha";
import { alertasDasObras } from "@/lib/projetos/alertas-server";
import { hrefAlerta, LABEL_ALERTA, TOM_ALERTA, type Alerta } from "@/lib/projetos/alertas";
import { podeVerCustoDaObra } from "@/lib/projetos/custo-server";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { ativoOuEscolhido } from "@/lib/listagem/ativo-ou-escolhido";

export const metadata: Metadata = { title: "Obras" };

export default async function ProjetosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const f = lerFiltrosProjetos(sp);
  const session = await exigirModuloNaPagina("projetos");
  const { empresaId, permissoes, role } = session.user!;
  const podeCriar = pode(permissoes, "projetos", "criar", role);
  const hoje = hojeISO();

  // O-4 (PR C): o filtro das Pendências — medição a emitir / aguardando aprovação
  const filtroMedicao = sp.medicao === "emitir" || sp.medicao === "aguardando" ? sp.medicao : null;
  const soComAlerta = sp.alerta === "1";
  const outrosFiltros = !!filtroMedicao || soComAlerta;
  // PRJ-01: as pendências de medição lidas uma vez (o filtro e os alertas usam a mesma leitura)
  const medicoes = filtroMedicao ? pendenciasDasMedicoes(empresaId) : undefined;
  // O-6 (PR C): os alertas de todas as obras num lugar só (o custo acima do orçado só para quem vê custo); "Com alerta" filtra
  const lerAlertas = () => alertasDasObras(empresaId, { verCusto: podeVerCustoDaObra(session.user), medicoes });
  const [usuarios, idsMedicao, alertasDoFiltro] = await Promise.all([
    prisma.usuario.findMany({ where: { empresaId, ...ativoOuEscolhido(sp.responsavel) }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
    medicoes ? medicoes.then((pm) => (filtroMedicao === "emitir" ? pm.aEmitir : [...new Set(pm.aguardando.map((a) => a.projetoId))])) : null,
    soComAlerta ? lerAlertas() : null,
  ]);
  const base = await ignorarAcento("Projeto", empresaId, whereProjetos(empresaId, f, hoje));
  const ids = [idsMedicao, alertasDoFiltro ? [...alertasDoFiltro.keys()] : null].filter((x): x is string[] => !!x);
  const where = ids.length ? { AND: [base, ...ids.map((l) => ({ id: { in: l } }))] } : base;
  const { pagina: paginaPedida, porPagina } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  const orderBy = ordemPrisma(lerOrdem(sp, ORDEM_PROJETOS), ORDEM_PROJETOS, ORDEM_PADRAO_PROJETOS) as never;
  const lerPagina = (p: number) => prisma.projeto.findMany({
    where: where as never, orderBy, ...janela(p, porPagina),
    select: {
      id: true, numero: true, titulo: true, situacao: true, dataInicio: true, dataFim: true, dataEntrega: true, ativo: true, avancoManual: true, planoRecebimento: true,
      cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } }, responsavel: { select: { nome: true } },
    },
  });
  // A contagem, a página pedida e os alertas juntos; a página só é lida de novo quando a pedida passou do fim
  const [total, lidos, alertas] = await Promise.all([
    prisma.projeto.count({ where: where as never }),
    lerPagina(paginaPedida),
    alertasDoFiltro ?? lerAlertas(),
  ]);
  const pagina = paginaValida(paginaPedida, porPagina, total);
  const projetos = pagina === paginaPedida ? lidos : await lerPagina(pagina);
  // Os números da faixa: as obras com alerta que a pesquisa e os filtros trazem, sem os próprios Atrasadas e Com alerta
  const naFaixa = async () => {
    const ids = [...alertas.keys()].filter((id) => !idsMedicao || idsMedicao.includes(id));
    if (!ids.length) return [];
    const escopo = await ignorarAcento("Projeto", empresaId, whereProjetos(empresaId, { ...f, atrasadas: false }, hoje));
    return prisma.projeto.findMany({ where: { AND: [escopo, { id: { in: ids } }] } as never, select: { id: true } });
  };
  const [comAlerta, avancos, financeiro] = await Promise.all([
    naFaixa(),
    avancoDosProjetos(projetos),
    // O-4 (PR C): medido, a medir, faturado, recebido e retido — só das obras que medem
    financeiroDasObras(empresaId, projetos.filter((p) => p.planoRecebimento === "MEDICAO" || p.planoRecebimento === "MISTO").map((p) => p.id)),
  ]);
  const valor = (id: string, k: "medido" | "aMedir" | "faturado" | "recebido" | "retido") => {
    const v = financeiro.get(id);
    return <span className={cn(v ? "tabular-nums whitespace-nowrap" : PLANILHA.apagado)} data-financeiro={k}>{v ? reais(v[k]) : "—"}</span>;
  };
  const prazo = (p: (typeof projetos)[number]) => prazoDaObra({ situacao: p.situacao, dataInicio: dataISO(p.dataInicio), dataFim: dataISO(p.dataFim), dataEntrega: dataISO(p.dataEntrega) }, hoje);
  const cliente = (p: (typeof projetos)[number]) => p.cliente.nomeFantasia || p.cliente.nome;
  const selo = (p: (typeof projetos)[number]) => <StatusPill tom={TOM_SITUACAO[p.situacao as Situacao] ?? "previsto"} data-situacao={p.situacao}>{LABEL_SITUACAO[p.situacao as Situacao] ?? p.situacao}</StatusPill>;
  const celulaPrazo = (p: (typeof projetos)[number]) => {
    const pz = prazo(p);
    const tom = TOM_PRAZO[pz.estado];
    return <span className={cn("text-sm whitespace-nowrap", tom === "atrasado" ? "text-atrasado-texto font-semibold" : tom === "atencao" ? "text-atencao-texto" : PLANILHA.apagado)} data-prazo={pz.estado}>{textoPrazo(pz, dataISO(p.dataFim))}</span>;
  };
  /** Os alertas da obra: cada um leva à aba que resolve */
  const chips = (p: (typeof projetos)[number]) => {
    const l = alertas.get(p.id);
    if (!l?.length) return null;
    return (
      <span className="flex flex-wrap gap-1 min-w-0 max-w-full" data-alertas-obra={p.id}>
        {l.map((a: Alerta) => (
          <Link prefetch={false} key={a.tipo} href={hrefAlerta(p.id, a)} data-alerta={a.tipo}
            title={`${LABEL_ALERTA[a.tipo]}${a.detalhe ? ` · ${a.detalhe}` : ""}`}
            className={cn("text-[11px] leading-4 font-medium px-1.5 py-0.5 rounded max-w-full truncate hover:underline", TOM_ALERTA[a.tipo] === "atrasado" ? "bg-atrasado-claro text-atrasado-texto" : "bg-atencao-claro text-atencao-texto")}>
            {LABEL_ALERTA[a.tipo]}{a.detalhe ? ` · ${a.detalhe}` : ""}
          </Link>
        ))}
      </span>
    );
  };
  const acoes = (p: (typeof projetos)[number]) => (
    <div className="flex items-center justify-end gap-0.5">
      <InativarRegistro url={`/api/projetos/${p.id}`} modulo="projetos" acaoReativar="editar" ativo={p.ativo} nome={`${p.numero} — ${p.titulo}`} entidade="obra" feminino />
    </div>
  );

  // Atrasadas e Com alerta: os contadores da faixa de cima da lista (só com contagem)
  const atrasadas = comAlerta.filter((o) => alertas.get(o.id)!.some((a) => a.tipo === "ATRASADA")).length;
  const contadores = <ContadoresObras atrasadas={atrasadas} comAlerta={comAlerta.length} />;
  // A faixa fora da tabela (celular, lista vazia) só existe com algum contador à vista
  const temContador = atrasadas > 0 || comAlerta.length > 0 || sp.atrasadas === "1" || soComAlerta;

  return (
    <ListaUrl chave="projetos" paramBusca="busca" qAtual={f.busca}>
    <div className="space-y-3">
      <TopoListaObras
        total={total} podeCriar={podeCriar} usuarios={usuarios}
        situacoes={[{ value: "ANDAMENTO", label: ROTULO_EM_ANDAMENTO }, ...SITUACOES.map((s) => ({ value: s, label: LABEL_SITUACAO[s] }))]}
      />

      <div className="card overflow-hidden">
        <ConteudoUrl>
        {projetos.length === 0 ? (<>
          {temContador && <BarraDaLista esquerda={contadores} />}
          {filtrouProjetos(f, outrosFiltros)
            ? <SemResultado busca={f.busca} />
            : <PrimeiraVez frase="Nenhuma obra cadastrada." acao={podeCriar && <NovoProjetoBotao usuarios={usuarios.filter((x) => x.ativo)} />} />}
        </>) : (
        <>
        {temContador && <BarraDaLista esquerda={contadores} className="md:hidden" />}
        <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
          {projetos.map((p) => (
            <li key={p.id} data-projeto-card={p.id} className={cn("p-4 space-y-1.5", !p.ativo && "opacity-60")}>
              <div className="flex items-start justify-between gap-2">
                <Link prefetch={false} href={`/projetos/${p.id}`} className="font-semibold text-ink min-w-0 break-words">
                  <span className="text-ink-muted font-medium tabular-nums">{p.numero}</span> {p.titulo}
                </Link>
                {selo(p)}
              </div>
              <p className="text-sm text-ink-muted">{cliente(p)}</p>
              {chips(p)}
              {p.unidade && <p className="text-xs text-ink-muted flex items-center gap-1"><MapPin className="w-3 h-3" aria-hidden /> {p.unidade.nome}</p>}
              <BarraAvanco percentual={avancos.get(p.id) ?? 0} />
              {financeiro.get(p.id) && (
                <p className="text-xs text-ink-muted tabular-nums" data-financeiro-card>
                  Medido {reais(financeiro.get(p.id)!.medido)} · a medir {reais(financeiro.get(p.id)!.aMedir)} · recebido {reais(financeiro.get(p.id)!.recebido)}
                </p>
              )}
              <div className="flex items-center justify-between gap-2">
                {celulaPrazo(p)}
                {acoes(p)}
              </div>
            </li>
          ))}
        </ul>
        <TabelaProUrl
          tela="projetos" padrao="prazo" atributos={{ "data-tabela-projetos": true }}
          barra={contadores}
          colunas={[
            { id: "numero", titulo: "Número", ordenar: "numero", largura: 96 },
            { id: "titulo", titulo: "Título", ordenar: "titulo", obrigatoria: true, minimo: 220 },
            { id: "cliente", titulo: "Cliente", ordenar: "cliente", minimo: 150, classe: "truncate" },
            { id: "responsavel", titulo: "Responsável", ordenar: "responsavel", minimo: 120, classe: "truncate", oculta: true },
            { id: "situacao", titulo: "Situação", ordenar: "situacao", largura: 128 },
            { id: "avanco", titulo: "Avanço", largura: 132 },
            { id: "periodo", titulo: "Período", largura: 172, oculta: true },
            { id: "prazo", titulo: "Prazo", ordenar: "prazo", largura: 150 },
            { id: "medido", titulo: "Medido", largura: 132, alinhar: "direita" },
            { id: "aMedir", titulo: "A medir", largura: 124, alinhar: "direita", oculta: true },
            { id: "faturado", titulo: "Faturado", largura: 124, alinhar: "direita", oculta: true },
            { id: "recebido", titulo: "Recebido", largura: 124, alinhar: "direita", oculta: true },
            { id: "retido", titulo: "Retido", largura: 112, alinhar: "direita", oculta: true },
            { id: "acoes", titulo: "Ações", fixa: true, semTitulo: true, largura: 56, alinhar: "direita", classe: "py-0.5" },
          ]}
          linhas={projetos.map((p) => ({
            id: p.id, atributos: { "data-projeto-id": p.id }, classe: p.ativo ? undefined : "opacity-60", href: `/projetos/${p.id}`,
            titulos: { cliente: cliente(p), titulo: p.titulo },
            celulas: {
              numero: <span className={cn(PLANILHA.apagado, "tabular-nums")}>{p.numero}</span>,
              titulo: (
                <span className="flex flex-col gap-0.5 min-w-0">
                  <span className="flex items-center gap-2 min-w-0">
                    <Link prefetch={false} href={`/projetos/${p.id}`} className={cn(PLANILHA.nome, "truncate hover:text-primary-600")}>{p.titulo}</Link>
                    {!p.ativo && <span className="text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full whitespace-nowrap">Inativa</span>}
                  </span>
                  {chips(p)}
                </span>
              ),
              cliente: <span className={PLANILHA.apagado}>{cliente(p)}</span>,
              responsavel: <span className={PLANILHA.apagado}>{p.responsavel?.nome ?? "—"}</span>,
              situacao: selo(p),
              avanco: <BarraAvanco percentual={avancos.get(p.id) ?? 0} compacta />,
              periodo: <span className={cn(PLANILHA.apagado, PLANILHA.data)}>{p.dataInicio || p.dataFim ? `${dataBR(p.dataInicio)} – ${dataBR(p.dataFim)}` : "—"}</span>,
              prazo: celulaPrazo(p),
              // A coluna visível: o medido e, embaixo, o recebido (as outras ligam em "Colunas")
              medido: financeiro.get(p.id)
                ? <span className="flex flex-col items-end leading-tight" data-financeiro="medido">
                    <span className="tabular-nums whitespace-nowrap">{reais(financeiro.get(p.id)!.medido)}</span>
                    <span className="text-[11px] text-ink-muted tabular-nums whitespace-nowrap">recebido {reais(financeiro.get(p.id)!.recebido)}</span>
                  </span>
                : valor(p.id, "medido"), aMedir: valor(p.id, "aMedir"), faturado: valor(p.id, "faturado"), recebido: valor(p.id, "recebido"), retido: valor(p.id, "retido"),
              acoes: acoes(p),
            },
          }))}
        />
        </>
        )}
        </ConteudoUrl>
        <div className="px-4 py-3 border-t border-surface-border">
          <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="obras" estilo="field" padrao={TAMANHO_OPERACIONAL} />
        </div>
      </div>
    </div>
    </ListaUrl>
  );
}

