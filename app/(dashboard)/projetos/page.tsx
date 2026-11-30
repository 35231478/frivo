import type { Metadata } from "next";
import Link from "next/link";
import { Building2, MapPin } from "lucide-react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { cn } from "@/lib/utils";
import { janela, lerOrdem, lerPaginacao, ordemPrisma, paginaValida } from "@/lib/listagem";
import { ORDEM_PADRAO_PROJETOS, ORDEM_PROJETOS } from "@/lib/listas/ordenacao";
import {
  dataBR, dataISO, hojeISO, LABEL_SITUACAO, lerFiltrosProjetos, mensagemListaVazia, prazoDaObra, SITUACOES, textoPrazo,
  TOM_PRAZO, TOM_SITUACAO, whereProjetos, type Situacao,
} from "@/lib/projetos/regras";
import { avancoDosProjetos } from "@/lib/projetos/servidor";
import { financeiroDasObras } from "@/lib/projetos/medicao-financeiro-server";
import { pendenciasDasMedicoes } from "@/lib/projetos/medicao-pendencias-server";
import { reais } from "@/lib/projetos/planilha";
import { StatusPill } from "@/components/ui/status-pill";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { NovoProjetoBotao } from "@/components/projetos/projeto-gaveta";
import { BarraAvanco } from "@/components/projetos/barra-avanco";
import {
  BuscaUrl, ConteudoUrl, FiltroCheckUrl, FiltroDataUrl, FiltroSelectUrl, LimparBuscaUrl, ListaUrl, PaginacaoUrl, TabelaProUrl,
} from "@/components/listagem/lista-url";
import { PLANILHA } from "@/lib/planilha";
import { alertasDasObras } from "@/lib/projetos/alertas-server";
import { hrefAlerta, LABEL_ALERTA, TOM_ALERTA, type Alerta } from "@/lib/projetos/alertas";
import { podeVerCustoDaObra } from "@/lib/projetos/custo-server";

export const metadata: Metadata = { title: "Projetos" };

export default async function ProjetosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const f = lerFiltrosProjetos(sp);
  const session = await exigirModuloNaPagina("projetos");
  const { empresaId, permissoes, role } = session.user!;
  const podeCriar = pode(permissoes, "projetos", "criar", role);
  const hoje = hojeISO();

  // O-4 (PR C): o filtro das Pendências — medição a emitir / aguardando aprovação
  const filtroMedicao = sp.medicao === "emitir" || sp.medicao === "aguardando" ? sp.medicao : null;
  const idsMedicao = filtroMedicao ? await pendenciasDasMedicoes(empresaId).then((pm) => (filtroMedicao === "emitir" ? pm.aEmitir : [...new Set(pm.aguardando.map((a) => a.projetoId))])) : null;
  // O-6 (PR C): os alertas de todas as obras num lugar só (o custo acima do orçado só para quem vê custo); "Com alerta" filtra
  const alertas = await alertasDasObras(empresaId, { verCusto: podeVerCustoDaObra(session.user) });
  const soComAlerta = sp.alerta === "1";
  const base = whereProjetos(empresaId, f, hoje);
  const ids = [idsMedicao, soComAlerta ? [...alertas.keys()] : null].filter((x): x is string[] => !!x);
  const where = ids.length ? { AND: [base, ...ids.map((l) => ({ id: { in: l } }))] } : base;
  const { pagina: paginaPedida, porPagina } = lerPaginacao(sp);
  const orderBy = ordemPrisma(lerOrdem(sp, ORDEM_PROJETOS), ORDEM_PROJETOS, ORDEM_PADRAO_PROJETOS) as never;
  const [total, usuarios] = await Promise.all([
    prisma.projeto.count({ where: where as never }),
    prisma.usuario.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
  ]);
  const pagina = paginaValida(paginaPedida, porPagina, total);
  const { skip, take } = janela(pagina, porPagina);
  const projetos = await prisma.projeto.findMany({
    where: where as never, orderBy, skip, take,
    select: {
      id: true, numero: true, titulo: true, situacao: true, dataInicio: true, dataFim: true, dataEntrega: true, ativo: true, avancoManual: true, planoRecebimento: true,
      cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } }, responsavel: { select: { nome: true } },
    },
  });
  const [avancos, financeiro] = await Promise.all([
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
          <Link key={a.tipo} href={hrefAlerta(p.id, a)} data-alerta={a.tipo}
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
      <InativarRegistro url={`/api/projetos/${p.id}`} modulo="projetos" acaoReativar="editar" ativo={p.ativo} nome={`${p.numero} — ${p.titulo}`} entidade="projeto" />
    </div>
  );

  return (
    <ListaUrl chave="projetos" paramBusca="busca" qAtual={f.busca}>
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><Building2 className="w-5 h-5 text-ink-muted" aria-hidden /></div>
          <h1 className="page-title">Projetos</h1>
          <span className="text-xs font-semibold text-ink-muted bg-surface-alt border border-surface-border px-2.5 py-1 rounded-full" data-total>{total}</span>
        </div>
        {podeCriar && <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto"><NovoProjetoBotao usuarios={usuarios} /></div>}
      </div>

      <div className="card overflow-hidden">
        <div className="p-4 border-b border-surface-border flex flex-wrap items-center gap-2 bg-surface-alt/40">
          <div className="flex-1 min-w-[220px]">
            <BuscaUrl lista="projetos" placeholder="Pesquisar por número, título, cliente ou local" rotulo="Pesquisar projetos" />
          </div>
          <FiltroSelectUrl param="situacao" vazio="Todas as situações" rotulo="Filtrar por situação"
            opcoes={[{ value: "ANDAMENTO", label: "Em andamento" }, ...SITUACOES.map((s) => ({ value: s, label: LABEL_SITUACAO[s] }))]} />
          <FiltroSelectUrl param="responsavel" vazio="Todos os responsáveis" rotulo="Filtrar por responsável" opcoes={usuarios.map((u) => ({ value: u.id, label: u.nome }))} />
          <div className="flex items-center gap-1.5" data-filtro-periodo>
            <FiltroDataUrl param="de" titulo="Período: de" />
            <span className="text-xs text-ink-muted">a</span>
            <FiltroDataUrl param="ate" titulo="Período: até" />
          </div>
          <FiltroSelectUrl param="medicao" vazio="Todas as medições" rotulo="Filtrar por medição"
            opcoes={[{ value: "emitir", label: "Medição a emitir" }, { value: "aguardando", label: "Medição aguardando aprovação" }]} />
          <FiltroCheckUrl param="atrasadas" rotulo="Só atrasadas" />
          <FiltroCheckUrl param="alerta" rotulo="Com alerta" />
          <FiltroCheckUrl param="inativos" rotulo="Mostrar inativos" />
        </div>

        <ConteudoUrl>
        {projetos.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-center" data-lista-vazia>
            <p className="text-sm font-medium text-ink">Nenhum projeto encontrado</p>
            <p className="text-xs text-ink-muted">{mensagemListaVazia(f, podeCriar)}</p>
            <LimparBuscaUrl />
          </div>
        ) : (
        <>
        <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
          {projetos.map((p) => (
            <li key={p.id} data-projeto-card={p.id} className={cn("p-4 space-y-1.5", !p.ativo && "opacity-60")}>
              <div className="flex items-start justify-between gap-2">
                <Link href={`/projetos/${p.id}`} className="font-semibold text-ink min-w-0 break-words">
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
          barra={<span>{total === 1 ? "1 projeto" : `${total} projetos`}</span>}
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
                    <Link href={`/projetos/${p.id}`} className={cn(PLANILHA.nome, "truncate hover:text-primary-600")}>{p.titulo}</Link>
                    {!p.ativo && <span className="text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full whitespace-nowrap">Inativo</span>}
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
          <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="projetos" />
        </div>
      </div>
    </div>
    </ListaUrl>
  );
}

