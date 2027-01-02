"use client";

import { Fragment, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { hrefFluxoDiario } from "@/lib/financeiro/fluxo-diario";
import {
  ROTULO_LADO_MENSAL, ROTULO_VER, VER_MENSAL, hrefCelulaMensal, hrefDoValorMensal, hrefFluxoMensal, ladosDoVer, linhasDoMensal, parDaLinha, parDoGrupo, rotuloMesCurto, valorDoLado,
  type CelulaMensal, type GrupoMensal, type MesFluxo, type Par, type VerMensal,
} from "@/lib/financeiro/fluxo-mensal";
import type { OpcaoChip } from "@/lib/financeiro/relacao-contas";
import { CABECALHO_PRESO, MolduraRelatorio, PRIMEIRA_PRESA, PilulaRelatorio, TOTAL_PRESO } from "@/components/relatorios/moldura-relatorio";
import { AnoComSetas, BotaoAtualizar, EscolhaRelatorio } from "@/components/relatorios/periodo-ano";
import { GavetaLancamentosDoValor, ValorClicavel } from "@/components/relatorios/lancamentos-valor";
import { SeletorContas } from "@/components/financeiro/seletor-contas";
import { GraficoFluxoMensal } from "@/components/financeiro/grafico-fluxo-mensal";
import { AlternarVisaoFluxo, ROTULOS_DA_BARRA } from "@/components/financeiro/alternar-visao-fluxo";

export interface FluxoMensalViewProps {
  ano: number;
  ver: VerMensal;
  meses: MesFluxo[];
  total: Omit<MesFluxo, "mes">;
  /** As categorias nos grupos do plano (3.01…, 4.01…): o que abre embaixo de cada total */
  gruposRecebimento: GrupoMensal[];
  gruposPagamento: GrupoMensal[];
  contas: { id: string; nome: string }[];
  escolhidas: string[];
  contasParam: string;
  /** Os centros de custo do filtro (null = todos) */
  centros: string[] | null;
  opcoesCentro: OpcaoChip[];
  /** O valor de cada categoria no filtro das listas (o link dos valores) */
  filtroDaCategoria: Record<string, string>;
  /** As listas do previsto que a pessoa pode ver; sem elas, o valor abre a gaveta dos lançamentos */
  podeReceber: boolean;
  podePagar: boolean;
  /** O mês que o Diário abre ("AAAA-MM"): o de hoje no ano de hoje; senão, janeiro */
  mesDoDiario: string;
}

type Grupo = "recebimentos" | "pagamentos";

/**
 * Fluxo de caixa mensal (docs/fluxo-extrato/proposta.md, Parte 4.2): o ano, a conta, o centro de custo e o que mostrar, que
 * valem ao escolher; o gráfico dos doze meses e a tabela por categoria. Como no Conta Azul, o valor é link: o realizado abre
 * o Extrato e o previsto, Contas a receber ou a pagar, com o filtro que dá o mesmo total.
 */
export function FluxoMensalView(p: FluxoMensalViewProps) {
  const router = useRouter();
  const [carregando, iniciar] = useTransition();
  // Abertos: os totais ("recebimentos", "pagamentos") e os grupos do plano ("recebimentos:3.01 …")
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [celula, setCelula] = useState<string | null>(null);
  const contas = p.contasParam || null;
  const ir = (m: { ano?: number; contas?: string | null; ver?: VerMensal; centros?: string[] | null }) => {
    const n = { ano: p.ano, contas, ver: p.ver, centros: p.centros, ...m };
    iniciar(() => router.push(hrefFluxoMensal(n.ano, n.contas, n.ver, n.centros)));
  };
  const gruposDe = (g: Grupo) => (g === "recebimentos" ? p.gruposRecebimento : p.gruposPagamento);
  const alternar = (k: string) => setAbertos((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const queAbrem = (["recebimentos", "pagamentos"] as const).flatMap((g) => (gruposDe(g).length ? [g, ...gruposDe(g).filter((x) => x.rotulo).map((x) => `${g}:${x.rotulo}`)] : []));
  const tudoAberto = queAbrem.length > 0 && queAbrem.every((k) => abertos.has(k));
  const exportar = (formato: string) => `/api/financeiro/fluxo-caixa/exportar${hrefFluxoMensal(p.ano, contas, p.ver, p.centros).replace(/^[^?]*/, "")}&formato=${formato}`;

  const lados = ladosDoVer(p.ver);
  const colunas: { chave: string; rotulo: string; dados: Omit<MesFluxo, "mes"> }[] = [
    ...p.meses.map((m) => ({ chave: m.mes, rotulo: rotuloMesCurto(m.mes), dados: m })),
    { chave: "total", rotulo: `Total ${p.ano}`, dados: p.total },
  ];
  // O Total fica preso à direita (globals.css): as colunas dele, uma ao lado da outra
  const ladoPreso = (chave: string, lado: (typeof lados)[number]) => (chave !== "total" ? undefined : lados.length > 1 ? lado : "");
  const daConta = contas ? p.escolhidas.join(",") : null;
  const lista = (lado: "previsto" | "realizado", mes: string, abre: Omit<CelulaMensal, "lado" | "mes">, categorias: string[] | null) => {
    if (lado === "previsto" && !(abre.tipo === "recebimentos" ? p.podeReceber : p.podePagar)) return null;
    return {
      href: hrefDoValorMensal({ ano: p.ano, contas: daConta, centros: p.centros }, { ...abre, lado, mes }, categorias, p.filtroDaCategoria),
      lista: lado === "realizado" ? "Extrato" : abre.tipo === "recebimentos" ? "Contas a receber" : "Contas a pagar",
    };
  };
  /** `abre`: a linha tem lançamentos (o saldo e a diferença são conta de outras linhas); `categorias`: as da linha (null = todas) */
  const celulas = (par: Par, chave: string, l: { rotulo: string; saida?: boolean; destaque?: boolean }, abre?: Omit<CelulaMensal, "lado" | "mes">, categorias: string[] | null = null) => lados.map((lado) => {
    const v = valorDoLado(par, lado, l.saida), texto = valorSemMoeda(v);
    return (
      <td key={`${chave}-${lado}`} className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap", lado === "previsto" && lados.length > 1 ? "text-ink-muted" : "text-ink",
        l.destaque && v < 0 && "text-atrasado", lado === lados[0] && "border-l border-surface-border", chave === "total" && "bg-surface-alt")} data-mes={chave} data-lado={lado} data-total-preso={ladoPreso(chave, lado)}>
        {abre && lado !== "diferenca"
          ? <ValorClicavel valor={v} texto={texto} rotulo={`${l.rotulo}, ${chave === "total" ? `total ${p.ano}` : rotuloMesCurto(chave)}, ${ROTULO_LADO_MENSAL[lado]}`} onAbrir={() => setCelula(hrefCelulaMensal({ ano: p.ano, contas, centros: p.centros }, { ...abre, lado, mes: chave }))}
              abre={lista(lado, chave, abre, categorias)} />
          : texto}
      </td>
    );
  });
  const nome = (fundo: string, recuo: string) => cn(PRIMEIRA_PRESA, fundo, recuo, "text-left pr-3 font-[inherit] max-sm:max-w-40 max-sm:text-xs sm:whitespace-nowrap");
  const botaoNivel = (chave: string, rotulo: string, dado: Record<string, string>) => (
    <button type="button" onClick={() => alternar(chave)} className="inline-flex items-center gap-1.5 text-left text-ink hover:text-acento" aria-expanded={abertos.has(chave)} {...dado}>
      {abertos.has(chave) ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />} {rotulo}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className={cn("flex flex-wrap items-end gap-3 max-md:gap-y-2 print:hidden", ROTULOS_DA_BARRA)} data-barra-fluxo>
        <AnoComSetas ano={p.ano} ir={(ano) => ir({ ano })} />
        <AlternarVisaoFluxo visao="mensal" hrefDiario={hrefFluxoDiario(p.mesDoDiario, contas)} hrefMensal={hrefFluxoMensal(p.ano, contas, p.ver, p.centros)} />
        <SeletorContas contas={p.contas} escolhidas={p.escolhidas} navegar={(m) => { if (m.contas !== undefined) ir({ contas: m.contas }); }} titulo="Filtrar por conta" />
        <PilulaRelatorio id="centros" titulo="Centro de custo" opcoes={p.opcoesCentro} marcados={p.centros} aoMudar={(centros) => ir({ centros })} />
        <EscolhaRelatorio rotulo="Mostrar" dado="ver" valor={p.ver} aoEscolher={(ver) => ir({ ver })} opcoes={VER_MENSAL.map((valor) => ({ valor, rotulo: ROTULO_VER[valor] }))} />
        <BotaoAtualizar atualizar={() => iniciar(() => router.refresh())} carregando={carregando} />
      </div>

      <MolduraRelatorio id="fluxo-mensal" compacto titulo="Fluxo de caixa mensal" grupo="Fluxo de caixa" carregando={carregando} exportar={exportar}
        sub={p.centros ? "Com filtro de centro de custo, a tabela mostra o resultado do mês, sem o saldo das contas." : undefined}
        grafico={<GraficoFluxoMensal meses={p.meses} ver={p.ver} contasParam={p.contasParam} semSaldo={!!p.centros} />}
        niveis={{ tudoAberto, alternar: () => setAbertos(tudoAberto ? new Set() : new Set(queAbrem)), vazio: !queAbrem.length }}>
        <table className="min-w-full text-sm" data-tabela-mensal data-lados={lados.length}>
          <thead className={CABECALHO_PRESO}>
            <tr>
              <th rowSpan={lados.length > 1 ? 2 : 1} className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 max-sm:!min-w-40 sm:min-w-[220px]">Categoria</th>
              {colunas.map((c) => (
                <th key={c.chave} colSpan={lados.length} className={cn("px-3 py-2 border-l border-surface-border whitespace-nowrap", lados.length > 1 ? "text-center" : "text-right")} data-coluna-mes={c.chave} {...(c.chave === "total" && TOTAL_PRESO)}>{c.rotulo}</th>
              ))}
            </tr>
            {lados.length > 1 && (
              <tr>
                {colunas.map((c) => lados.map((lado) => (
                  <th key={`${c.chave}-${lado}`} className={cn("text-right font-medium px-3 py-1.5 whitespace-nowrap", lado === "previsto" && "border-l border-surface-border")} data-total-preso={ladoPreso(c.chave, lado)}>{ROTULO_LADO_MENSAL[lado]}</th>
                )))}
              </tr>
            )}
          </thead>
          <tbody className="divide-y divide-surface-border">
            {linhasDoMensal(!!p.centros).map((l) => {
              const grupo = l.grupo;
              const porCat = (d: Omit<MesFluxo, "mes">) => (grupo === "recebimentos" ? d.recebimentosPorCategoria : d.pagamentosPorCategoria);
              const linhaCategoria = (categoria: string, recuo: string) => (
                <tr key={`${grupo}-${categoria}`} data-categoria-mensal={categoria} data-grupo={grupo}>
                  <th scope="row" className={nome("bg-white font-normal text-ink-muted", cn(recuo, "py-1.5"))}>{categoria}</th>
                  {colunas.map((c) => celulas(porCat(c.dados)[categoria] ?? { previsto: 0, realizado: 0 }, c.chave, { rotulo: categoria, saida: l.saida }, { tipo: grupo!, categoria }, [categoria]))}
                </tr>
              );
              return (
                <Fragment key={l.chave}>
                  <tr className={cn(l.destaque ? "bg-surface-alt font-semibold" : grupo ? "font-semibold" : "")} data-linha-mensal={l.chave}>
                    <th scope="row" className={nome(l.destaque ? "bg-surface-alt" : "bg-white", "pl-3 py-2")}>
                      {grupo && gruposDe(grupo).length ? botaoNivel(grupo, l.rotulo, { "data-abrir-grupo": grupo }) : <span className="text-ink">{l.rotulo}</span>}
                    </th>
                    {colunas.map((c) => celulas(parDaLinha(c.dados, l.chave), c.chave, l, grupo && { tipo: grupo }))}
                  </tr>
                  {/* Total › grupo do plano (3.01…) › categoria. Plano sem grupos: as categorias direto */}
                  {grupo && abertos.has(grupo) && gruposDe(grupo).map((g) => {
                    if (!g.rotulo) return g.categorias.map((c) => linhaCategoria(c, "pl-9"));
                    const chave = `${grupo}:${g.rotulo}`;
                    return (
                      <Fragment key={chave}>
                        <tr className="font-medium" data-grupo-mensal={g.rotulo} data-grupo={grupo}>
                          <th scope="row" className={nome("bg-white", "pl-4 sm:pl-7 py-1.5")}>{botaoNivel(chave, g.rotulo, { "data-abrir-grupo-plano": g.rotulo })}</th>
                          {colunas.map((c) => celulas(parDoGrupo(porCat(c.dados), g), c.chave, { rotulo: g.rotulo, saida: l.saida }, { tipo: grupo, grupo: g.rotulo }, g.categorias))}
                        </tr>
                        {abertos.has(chave) && g.categorias.map((c) => linhaCategoria(c, "pl-8 sm:pl-[3.75rem]"))}
                      </Fragment>
                    );
                  })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </MolduraRelatorio>
      <GavetaLancamentosDoValor url={celula} onFechar={() => setCelula(null)} />
    </div>
  );
}
