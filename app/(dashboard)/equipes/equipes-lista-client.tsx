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
import { PLANILHA } from "@/lib/planilha";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";
import type { FiltrosEquipes, OrdemEquipes } from "@/lib/equipes/listagem";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { etiquetaDeOpcao } from "@/lib/listagem/etiqueta-filtro";

export interface EquipeLinha {
  id: string; nome: string; cor: string; ativa: boolean; foto: string | null; lider: string | null;
  membros: string[]; veiculos: string[]; criadoEm: string;
}

const COLUNAS: ColunaPro[] = [
  { id: "equipe", titulo: "Equipe", ordenar: "nome", obrigatoria: true, minimo: 180 },
  { id: "lider", titulo: "Líder", ordenar: "lider", largura: 180, classe: "truncate" },
  { id: "membros", titulo: "Colaboradores", ordenar: "membros", largura: 280, classe: "truncate" },
  { id: "veiculos", titulo: "Veículos", ordenar: "veiculos", largura: 180, classe: "truncate" },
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

export function EquipesListaClient({ itens, total, filtros: f, resumo, podeGerenciar }: {
  itens: EquipeLinha[]; total: number; filtros: FiltrosEquipes; resumo: { ativas: number; inativas: number }; podeGerenciar: boolean;
}) {
  const { busca, setBusca, navegar, limpar, pendente } = useListagemUrl({ chave: "equipes", qAtual: f.q, rota: "/equipes" });
  const massa = useAcoesMassaDisponiveis("equipes");
  const router = useRouter();
  const caminho = usePathname();
  const sp = useSearchParams();
  const [montando, setMontando] = useState(false);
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
          </div>
        ) : (
          <>
            <div className="md:hidden bg-white border border-surface-border rounded-card overflow-hidden" data-visao="mobile">
              <BarraDaLista esquerda={<ContadoresLista contadores={contadores} />} />
              <BarraCartoes colunas={[...(massa ? [{ id: "sel", titulo: "Selecionar a página", cabecalho: <CheckboxPagina /> }] : []), ...COLUNAS]}
                ordenacao={{ ativa: f.ordem, dir: f.dir, onOrdenar: ordenar }} />
              <div className="divide-y divide-surface-border">
                {itens.map((e) => {
                  const href = ficha(e.id);
                  const corpo = (
                    <>
                      <span className="mt-1.5"><Marca e={e} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0 font-semibold text-ink leading-tight">{e.nome}</span>
                          {href && <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0 mt-0.5" aria-hidden />}
                        </span>
                        <span className="block text-xs text-ink-muted truncate mt-0.5">{e.lider ? `Líder: ${e.lider}` : "Sem líder"}</span>
                        <span className="block text-xs text-ink-subtle truncate">{[quantos(e.membros.length), ...e.veiculos].join(" · ")}</span>
                        {!e.ativa && <span className="inline-block mt-1.5"><Status ativa={false} /></span>}
                      </span>
                    </>
                  );
                  const classe = cn("flex min-w-0 flex-1 items-start gap-3 p-3", !e.ativa && "opacity-60");
                  return (
                    <div key={e.id} data-equipe-id={e.id} className="flex items-stretch">
                      {massa && <div className="pl-3 pt-3"><CheckboxLinha id={e.id} rotulo={e.nome} /></div>}
                      {href
                        ? <Link prefetch={false} href={href} className={cn(classe, "active:bg-surface-alt")}>{corpo}</Link>
                        : <div className={classe}>{corpo}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="hidden md:block">
              <TabelaPro
                tela="equipes" className="bg-white border border-surface-border rounded-card overflow-hidden" atributos={{ "data-tabela-equipes": true }}
                ordenacao={{ ativa: f.ordem, dir: f.dir, onOrdenar: ordenar }}
                barra={<ContadoresLista contadores={contadores} />}
                colunas={[...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxPagina />, classe: "pl-3" }] : []), ...COLUNAS]}
                linhas={itens.map((e) => {
                  const href = ficha(e.id);
                  const nome = <><Marca e={e} /><span className={cn(PLANILHA.nome, "truncate")}>{e.nome}</span></>;
                  return {
                    id: e.id, atributos: { "data-equipe-id": e.id }, classe: e.ativa ? undefined : "opacity-60", href,
                    titulos: { equipe: e.nome, lider: e.lider ?? undefined, membros: e.membros.join(", ") || undefined, veiculos: e.veiculos.join(", ") || undefined },
                    celulas: {
                      sel: massa ? <CheckboxLinha id={e.id} rotulo={e.nome} /> : null,
                      equipe: href
                        ? <Link prefetch={false} href={href} className="flex items-center gap-2 min-w-0 hover:text-primary-600">{nome}</Link>
                        : <span className="flex items-center gap-2 min-w-0">{nome}</span>,
                      lider: e.lider ? <span className="text-ink">{e.lider}</span> : vazio,
                      membros: e.membros.length ? <span className="text-ink"><span className="tabular-nums">{e.membros.length}</span><span className={PLANILHA.apagado}> · {e.membros.join(", ")}</span></span> : vazio,
                      veiculos: e.veiculos.length ? <span className={PLANILHA.codigo}>{e.veiculos.join(", ")}</span> : vazio,
                      status: <Status ativa={e.ativa} />,
                      criadoEm: <span className={PLANILHA.data}>{formatarData(e.criadoEm)}</span>,
                      acoes: href ? (
                        <Link prefetch={false} href={href} title="Editar" aria-label={`Editar ${e.nome}`} data-editar-equipe className="inline-flex p-1.5 rounded text-ink-muted hover:text-primary-600 hover:bg-primary-50"><Pencil className="w-4 h-4" aria-hidden /></Link>
                      ) : null,
                    },
                  };
                })}
              />
            </div>
          </>
        )}
      </div>
      <Paginacao total={total} pagina={f.pagina} porPagina={f.porPagina} onNavegar={navegar} estilo="field" padrao={TAMANHO_OPERACIONAL} />
      <GavetaEquipes aberto={montando} onFechar={() => { setMontando(false); router.refresh(); }} podeGerenciar={podeGerenciar} />
    </div>
    <BarraAcoesMassa />
    </SelecaoMassaProvider>
  );
}
