"use client";

import { fraseVazia } from "@/lib/listagem/frase-vazia";
import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Ban, CheckCircle2, ChevronRight, Pencil, Users, UsersRound } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import { CheckboxLinha, CheckboxPagina, SelecaoMassaProvider, useAcoesMassaDisponiveis } from "@/components/acoes-massa/selecao";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { CampoBusca, Paginacao, SelectFiltro } from "@/components/listagem/listagem-ui";
import { BOTAO_SECUNDARIO, BotaoNovo, CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { BarraCartoes } from "@/components/listagem/barra-cartoes";
import { BarraDaLista, BotaoFiltros, ContadoresLista, FiltrosAplicados, type Contador } from "@/components/listagem/filtros-lista";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { StatusPill } from "@/components/ui/status-pill";
import { GavetaEquipes } from "@/components/equipes/gaveta-equipes";
import { DICA_OCUPACAO, textoOcupacao } from "@/lib/equipes/carga";
import { DICA_VISITAS, GavetaEquipe, type AbaEquipe } from "@/components/equipes/gaveta-equipe";
import { plural } from "@/lib/texto/plural";
import { PLANILHA } from "@/lib/planilha";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { SEM_EQUIPE } from "@/lib/equipes/contratos-da-equipe";
import type { FiltrosEquipes, OrdemEquipes } from "@/lib/equipes/listagem";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { etiquetaDeOpcao } from "@/lib/listagem/etiqueta-filtro";

export interface EquipeLinha {
  id: string; nome: string; cor: string; ativa: boolean; foto: string | null; lider: string | null;
  membros: string[]; veiculos: string[]; criadoEm: string; observacoes?: string | null;
  /** Contratos ativos da equipe e as visitas deles no mês (lib/equipes/contratos-da-equipe-server) */
  contratos?: number; visitas?: number;
  /** Horas previstas no mês sobre a jornada da equipe, em %. null = sem conta (lib/equipes/carga) */
  ocupacao?: number | null;
}

const COLUNAS = (veContratos: boolean, veVisitas: boolean): ColunaPro[] => [
  { id: "equipe", titulo: "Equipe", ordenar: "nome", obrigatoria: true, minimo: 180 },
  { id: "lider", titulo: "Líder", ordenar: "lider", largura: 180, classe: "truncate" },
  { id: "membros", titulo: "Colaboradores", ordenar: "membros", largura: 280, classe: "truncate" },
  { id: "veiculos", titulo: "Veículos", ordenar: "veiculos", largura: 180, classe: "truncate" },
  ...(veContratos ? [{ id: "contratos", titulo: "Contratos", largura: 104, alinhar: "direita" as const, dica: "Contratos ativos com esta Equipe da preventiva." }] : []),
  ...(veVisitas ? [{ id: "visitas", titulo: "Visitas no mês", largura: 132, alinhar: "direita" as const, dica: DICA_VISITAS }, { id: "ocupacao", titulo: "Ocupação do mês", largura: 148, alinhar: "direita" as const, dica: DICA_OCUPACAO }] : []),
  { id: "status", titulo: "Situação", ordenar: "status", largura: 96 },
  { id: "criadoEm", titulo: "Cadastrada em", ordenar: "criadoEm", largura: 124, oculta: true },
  { id: "acoes", titulo: "Editar", fixa: true, largura: 60, alinhar: "direita", classe: "py-0.5" },
];

const ROTULO_STATUS = { inativa: "Inativas", todas: "Todas" } as const;

function Marca({ e }: { e: EquipeLinha }) {
  return e.foto
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={e.foto} alt="" loading="lazy" className="w-6 h-6 rounded-full object-cover shrink-0" />
    : <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: e.cor }} aria-hidden />;
}
const Status = ({ ativa }: { ativa: boolean }) => <StatusPill tom={ativa ? "ok" : "previsto"} tamanho="sm">{ativa ? "Ativa" : "Inativa"}</StatusPill>;
const quantos = (n: number) => (n === 1 ? "1 colaborador" : `${n} colaboradores`);

export function EquipesListaClient({ itens, total, filtros: f, resumo, podeGerenciar, veContratos = false, veVisitas = false, semEquipe = 0, podeMover = false }: {
  itens: EquipeLinha[]; total: number; filtros: FiltrosEquipes; resumo: { ativas: number; inativas: number }; podeGerenciar: boolean;
  veContratos?: boolean; veVisitas?: boolean; /** Contratos ativos sem equipe nem colaborador */ semEquipe?: number; podeMover?: boolean;
}) {
  const { busca, setBusca, navegar, limpar, pendente } = useListagemUrl({ chave: "equipes", qAtual: f.q, rota: "/equipes" });
  const massa = useAcoesMassaDisponiveis("equipes");
  const router = useRouter();
  const caminho = usePathname();
  const sp = useSearchParams();
  const [montando, setMontando] = useState(false);
  // A gaveta da equipe: o id dela, SEM_EQUIPE ou nada
  const [aberta, setAberta] = useState<{ id: string; aba: AbaEquipe } | null>(null);
  const equipeAberta = itens.find((e) => e.id === aberta?.id);
  const abrir = (id: string, aba: AbaEquipe = "dados") => setAberta({ id, aba });
  const colunas = COLUNAS(veContratos, veVisitas);
  // A ficha volta para esta lista como estava, com a busca e o filtro
  const de = encodeURIComponent(sp?.toString() ? `${caminho}?${sp}` : caminho ?? "/equipes");
  const ficha = (id: string) => (podeGerenciar ? `/equipes/${id}/editar?de=${de}` : undefined);

  const filtros: FiltroDef[] = [{
    id: "status", label: "Status", params: ["status", "inativas"], etiqueta: () => etiquetaDeOpcao("Status", f.status, ROTULO_STATUS),
    render: () => (
      <SelectFiltro rotulo="Status" valor={f.status === "ativa" ? "" : f.status} onChange={(v) => navegar({ status: v || null, inativas: null })} vazio="Ativas" className="w-full max-w-none"
        opcoes={[{ value: "inativa", label: "Inativas" }, { value: "todas", label: "Todas" }]} />
    ),
  }];
  const contadores: Contador[] = [
    { id: "ativas", rotulo: "Ativas", valor: resumo.ativas, principal: true, icone: CheckCircle2, cor: "text-ok-texto", ativo: f.status === "ativa", onClick: () => navegar({ status: null, inativas: null }) },
    { id: "inativas", rotulo: "Inativas", valor: resumo.inativas, icone: Ban, cor: "text-ink-muted", ativo: f.status === "inativa", onClick: () => navegar({ status: f.status === "inativa" ? null : "inativa", inativas: null }) },
  ];
  const ordenar = (k: string) => {
    const dir = f.ordem === k && f.dir === "asc" ? "desc" : "asc";
    navegar({ ordem: k === "nome" ? null : (k as OrdemEquipes), dir: dir === "asc" ? null : "desc" });
  };
  const vazio = <span className="text-ink-subtle">—</span>;
  const linhaSemEquipe = veContratos && semEquipe > 0 && (
    <button type="button" onClick={() => abrir(SEM_EQUIPE, "contratos")} data-contratos-sem-equipe
      className="flex w-full items-center gap-2 border-t border-surface-border px-3 py-2.5 text-left text-sm text-ink hover:bg-surface-alt">
      <span className="font-medium">Sem equipe:</span> {plural(semEquipe, "contrato", "contratos")}
      <ChevronRight className="ml-auto w-4 h-4 text-ink-subtle" aria-hidden />
    </button>
  );

  return (
    <SelecaoMassaProvider entidade="equipes" idsPagina={itens.map((e) => e.id)} total={total}>
    <div className="space-y-3" data-listagem-equipes>
      <CabecalhoLista
        titulo="Equipes" total={total} carregando={pendente}
        busca={<CampoBusca valor={busca} onChange={setBusca} carregando={pendente} rotulo="Pesquisar equipe" placeholder="Pesquisar equipes" />}
        filtros={<BotaoFiltros tela="equipes" filtros={filtros} navegar={navegar} />}
        maisAcoes={podeGerenciar ? (
          <button type="button" onClick={() => setMontando(true)} className={BOTAO_SECUNDARIO} title="Montar equipes" aria-label="Montar equipes" data-montar-equipes>
            <Users className="w-4 h-4" aria-hidden /><span className="hidden lg:inline">Montar equipes</span>
          </button>
        ) : null}
        novo={podeGerenciar ? <BotaoNovo rotulo="Nova equipe" onClick={() => setMontando(true)} dados={{ "data-nova-equipe": "" }} /> : null}
      />
      <FiltrosAplicados filtros={filtros} navegar={navegar} onLimpar={limpar} />

      <div className={cn("transition-opacity", pendente && "opacity-60")}>
        {itens.length === 0 ? (
          <div className="bg-white border border-surface-border rounded-card overflow-hidden">
            <BarraDaLista esquerda={<ContadoresLista contadores={contadores} />} />
            {f.q || f.status !== "ativa"
              ? <SemResultado busca={f.q} onLimpar={limpar} />
              : <PrimeiraVez icone={UsersRound} frase={fraseVazia("equipe", { feminino: true, inativos: resumo.inativas })} acao={podeGerenciar && <AcaoVazio rotulo="Nova equipe" onClick={() => setMontando(true)} />} />}
            {linhaSemEquipe}
          </div>
        ) : (
          <>
            <div className="md:hidden bg-white border border-surface-border rounded-card overflow-hidden" data-visao="mobile">
              <BarraDaLista esquerda={<ContadoresLista contadores={contadores} />} />
              <BarraCartoes colunas={[...(massa ? [{ id: "sel", titulo: "Selecionar a página", cabecalho: <CheckboxPagina /> }] : []), ...colunas]}
                ordenacao={{ ativa: f.ordem, dir: f.dir, onOrdenar: ordenar }} />
              <div className="divide-y divide-surface-border">
                {itens.map((e) => {
                  const corpo = (
                    <>
                      <span className="mt-1.5"><Marca e={e} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0 font-semibold text-ink leading-tight">{e.nome}</span>
                          <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0 mt-0.5" aria-hidden />
                        </span>
                        <span className="block text-xs text-ink-muted truncate mt-0.5">{e.lider ? `Líder: ${e.lider}` : "Sem líder"}</span>
                        <span className="block text-xs text-ink-subtle truncate">{[quantos(e.membros.length), ...e.veiculos].join(" · ")}</span>
                        {veContratos && <span className="block text-xs text-ink-subtle" data-contratos-cartao>{[plural(e.contratos ?? 0, "contrato", "contratos"), ...(veVisitas ? [`${plural(e.visitas ?? 0, "visita", "visitas")} no mês`, ...(e.ocupacao != null && e.visitas ? [`${textoOcupacao(e.ocupacao)} de ocupação`] : [])] : [])].join(" · ")}</span>}
                        {!e.ativa && <span className="inline-block mt-1.5"><Status ativa={false} /></span>}
                      </span>
                    </>
                  );
                  const classe = cn("flex min-w-0 flex-1 items-start gap-3 p-3", !e.ativa && "opacity-60");
                  return (
                    <div key={e.id} data-equipe-id={e.id} className="flex items-stretch">
                      {massa && <div className="pl-3 pt-3"><CheckboxLinha id={e.id} rotulo={e.nome} /></div>}
                      <button type="button" onClick={() => abrir(e.id)} className={cn(classe, "text-left active:bg-surface-alt")} data-abrir-equipe={e.id}>{corpo}</button>
                    </div>
                  );
                })}
              </div>
              {linhaSemEquipe}
            </div>
            <div className="hidden md:block">
              <TabelaPro
                tela="equipes" className="bg-white border border-surface-border rounded-card overflow-hidden" atributos={{ "data-tabela-equipes": true }}
                ordenacao={{ ativa: f.ordem, dir: f.dir, onOrdenar: ordenar }}
                barra={<ContadoresLista contadores={contadores} />}
                colunas={[...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxPagina />, classe: "pl-3" }] : []), ...colunas]}
                linhas={itens.map((e) => {
                  const href = ficha(e.id);
                  const nome = <><Marca e={e} /><span className={cn(PLANILHA.nome, "truncate")}>{e.nome}</span></>;
                  return {
                    id: e.id, atributos: { "data-equipe-id": e.id }, classe: e.ativa ? undefined : "opacity-60", aoAbrir: () => abrir(e.id),
                    titulos: { equipe: e.nome, lider: e.lider ?? undefined, membros: e.membros.join(", ") || undefined, veiculos: e.veiculos.join(", ") || undefined },
                    celulas: {
                      sel: massa ? <CheckboxLinha id={e.id} rotulo={e.nome} /> : null,
                      equipe: <button type="button" onClick={() => abrir(e.id)} className="flex max-w-full items-center gap-2 min-w-0 text-left hover:text-primary-600" data-abrir-equipe={e.id}>{nome}</button>,
                      lider: e.lider ? <span className="text-ink">{e.lider}</span> : vazio,
                      membros: e.membros.length ? <span className="text-ink"><span className="tabular-nums">{e.membros.length}</span><span className={PLANILHA.apagado}> · {e.membros.join(", ")}</span></span> : vazio,
                      veiculos: e.veiculos.length ? <span className={PLANILHA.codigo}>{e.veiculos.join(", ")}</span> : vazio,
                      contratos: e.contratos
                        ? <button type="button" onClick={() => abrir(e.id, "contratos")} className={cn(PLANILHA.numero, "text-primary-600 hover:underline")} aria-label={`${plural(e.contratos, "contrato", "contratos")} da ${e.nome}`} data-abrir-contratos={e.id}>{e.contratos}</button>
                        : vazio,
                      visitas: e.visitas ? <span className={PLANILHA.numero}>{e.visitas}</span> : vazio,
                      ocupacao: e.ocupacao != null && e.visitas ? <span className={cn(PLANILHA.numero, e.ocupacao > 100 && "font-semibold text-atrasado-texto")} data-ocupacao>{textoOcupacao(e.ocupacao)}</span> : vazio,
                      status: <Status ativa={e.ativa} />,
                      criadoEm: <span className={PLANILHA.data}>{formatarData(e.criadoEm)}</span>,
                      acoes: href ? (
                        <Link prefetch={false} href={href} title="Editar" aria-label={`Editar ${e.nome}`} data-editar-equipe className="inline-flex p-1.5 rounded text-ink-muted hover:text-primary-600 hover:bg-primary-50"><Pencil className="w-4 h-4" aria-hidden /></Link>
                      ) : null,
                    },
                  };
                })}
              />
              {linhaSemEquipe && <div className="mt-2 bg-white border border-surface-border rounded-card overflow-hidden [&>button]:border-t-0">{linhaSemEquipe}</div>}
            </div>
          </>
        )}
      </div>
      <Paginacao total={total} pagina={f.pagina} porPagina={f.porPagina} onNavegar={navegar} estilo="field" padrao={TAMANHO_OPERACIONAL} />
      <GavetaEquipe
        aberto={!!aberta && (aberta.id === SEM_EQUIPE || !!equipeAberta)} equipe={equipeAberta ? { ...equipeAberta, observacoes: equipeAberta.observacoes ?? null } : null}
        aba={aberta?.aba ?? "dados"} onAba={(aba) => setAberta((a) => a && { ...a, aba })} onFechar={() => setAberta(null)}
        hrefEditar={equipeAberta && ficha(equipeAberta.id)} veContratos={veContratos} podeMover={podeMover} aoMudar={() => router.refresh()}
      />
      <GavetaEquipes aberto={montando} onFechar={() => { setMontando(false); router.refresh(); }} podeGerenciar={podeGerenciar} />
    </div>
    <BarraAcoesMassa />
    </SelecaoMassaProvider>
  );
}
