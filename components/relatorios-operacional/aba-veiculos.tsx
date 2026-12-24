"use client";

import Link from "next/link";
import { CalendarDays, Car, CircleParking, Gauge, Route, Wrench } from "lucide-react";
import type { ParamsUrl } from "@/lib/listagem";
import { cn, formatarMoeda } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { PARAMS_PERIODO } from "@/lib/periodo";
import { hrefLista, paramsDaTela, textoHorasMin, type ListaVeiculo } from "@/lib/relatorios-operacional/abas";
import { textoVariacao } from "@/lib/relatorios-operacional/variacao";
import { textoKm } from "@/lib/veiculos/hodometro";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import type { LinhaVeiculoRelatorio, PainelVeiculos } from "@/lib/relatorios-operacional/veiculos-server";
import { GRUPOS_CUSTO_VEICULO, ROTULO_CUSTO_VEICULO, SEM_VEICULO, type GrupoCustoVeiculo } from "@/lib/relatorios-operacional/custo-veiculo";
import { avisoForaDoCusto } from "@/lib/relatorios-operacional/tabelas";
import { textoKmPorLitro } from "@/lib/veiculos/consumo";
import { textoLitros } from "@/lib/execucao/veiculo-despesa";
import type { CustoDoVeiculo, PainelCustos } from "@/lib/relatorios-operacional/veiculos-custo-server";
import { Bloco, CartaoNumero } from "./pecas";
import { Dica } from "@/components/ui/dica";
import { GraficoPontos } from "./grafico-pontos";
import { COR_CARTAO } from "./cores";
import { SemResultado } from "@/components/ui/sem-dado";

const n = (v: number) => v.toLocaleString("pt-BR");

export function AbaVeiculos({ painel, sp }: { painel: PainelVeiculos; sp: ParamsUrl }) {
  const href = (lista: ListaVeiculo, r: { em?: string; veiculo?: string } = {}) => hrefLista("veiculos", sp, { lista, ...r });
  const abrir = (l: LinhaVeiculoRelatorio, texto: string, rotulo: string) => (
    <Link href={href("vei-usos", { veiculo: l.id })} prefetch={false} aria-label={`${rotulo} de ${l.placa}: ${texto}. Abrir a lista`} className="tabular-nums text-acento hover:underline">{texto}</Link>
  );
  // O mesmo período e o mesmo veículo da tela. O Histórico de viagens pede Veículos e OS
  const { pode } = usePermissoes();
  const verViagens = pode("veiculos", "visualizar") && pode("ordens", "visualizar");
  const daTela = paramsDaTela(sp), periodo = Object.fromEntries(Object.keys(PARAMS_PERIODO).flatMap((k) => (daTela[k] ? [[k, daTela[k]]] : [])));
  const hrefViagens = `/veiculos/viagens?${new URLSearchParams({ ...(Object.keys(periodo).length ? periodo : { periodo: "7d" }), ...(daTela.veiculoId && { veiculo: daTela.veiculoId }) })}`;
  // Sem o hodômetro registrado (o SQL dele ainda não rodou), o cartão e a coluna não aparecem
  const comKm = painel.km !== undefined;
  const km = (v: number | null | undefined) => (v == null ? "—" : textoKm(v));
  return (
    <div className="space-y-3">
      <div className={cn("grid grid-cols-2 gap-3", comKm ? "lg:grid-cols-4 2xl:grid-cols-7" : "lg:grid-cols-3 xl:grid-cols-6")} data-cartoes-relatorio>
        <CartaoNumero id="vei-uso" rotulo="Em uso" valor={n(painel.emUso)} icone={Car} cor={COR_CARTAO.atencao} href={href("vei-uso")} dica="Usados no período: com atividade iniciada, deslocamento ou checklist do dia." />
        <CartaoNumero id="vei-parados" rotulo="Disponíveis" valor={n(painel.parados)} icone={CircleParking} cor={COR_CARTAO.bom} href={href("vei-parados")} dica="Ativos e sem uso no período." />
        <CartaoNumero id="vei-manutencao" rotulo="Em manutenção" valor={n(painel.manutencao)} icone={Wrench} href={href("vei-manutencao")} dica="Em manutenção hoje e sem uso no período." />
        <CartaoNumero id="vei-todos" rotulo="Total de veículos" valor={n(painel.total)} icone={Car} cor={COR_CARTAO.neutro} href={href("vei-todos")} dica="O veículo inativo só conta se foi usado no período." />
        <CartaoNumero id="vei-usos" rotulo="Dias de uso" valor={n(painel.usos)} icone={CalendarDays} href={href("vei-usos")} dica="Cada dia de cada veículo conta uma vez." />
        <CartaoNumero longo id="vei-tempo" rotulo="Tempo percorrido" valor={textoHorasMin(painel.horas)} sub={textoVariacao(painel.horas, painel.anterior?.horas)} icone={Route} href={href("vei-usos")} dica="Do “A caminho” ao “Cheguei” das atividades com veículo. Deslocamentos simultâneos contam uma vez. A variação é ante os mesmos dias logo antes do período." />
        {comKm && <CartaoNumero longo id="vei-km" rotulo="Quilômetros rodados" valor={km(painel.km)} sub={textoVariacao(painel.km, painel.anterior?.km)} icone={Gauge} href={href("vei-usos")} dica="Pela quilometragem do checklist diário: da última leitura antes do período até a última dentro dele. A variação é ante os mesmos dias logo antes do período." />}
      </div>
      <Bloco id="veiculos-dia" titulo="Histórico de uso" sub={<>{painel.serie.porMes ? "Dias de uso por mês" : "Veículos usados por dia"}{verViagens && <>. Cada deslocamento em <Link href={hrefViagens} prefetch={false} className="font-medium text-acento hover:underline" data-ver-viagens>Histórico de viagens</Link></>}</>} href={href("vei-usos")}>
        <GraficoPontos serie={painel.serie} tipo="barras" nome={painel.serie.porMes ? "Dias de uso" : "Veículos"} formatar={n} hrefDe={(em) => href("vei-usos", { em })} />
      </Bloco>
      <div className="card overflow-hidden" data-bloco="tabela-veiculos">
        {painel.veiculos.length === 0 ? <SemResultado periodo frase="Nenhum dado no período." data-lista-vazia /> : (
          <TabelaPro
            tela="relatorio-veiculos"
            barra={<span className="text-sm text-ink-muted">Uso por veículo</span>}
            colunas={[
              { id: "placa", titulo: "Placa", largura: 130, obrigatoria: true },
              { id: "modelo", titulo: "Modelo", obrigatoria: true, classe: "truncate" },
              { id: "dias", titulo: "Dias de uso", largura: 140, alinhar: "direita" },
              { id: "tempo", titulo: "Tempo percorrido", largura: 170, alinhar: "direita" },
              ...(comKm ? [{ id: "km", titulo: "Km rodados", largura: 140, alinhar: "direita" as const }] : []),
            ]}
            linhas={painel.veiculos.map((l) => ({
              id: l.id, atributos: { "data-veiculo": l.id }, titulos: { modelo: l.modelo },
              celulas: {
                placa: <span className={PLANILHA.codigo}>{l.placa}</span>, modelo: <span className={cn(PLANILHA.nome, "truncate")}>{l.modelo}</span>,
                dias: abrir(l, n(l.dias), "Dias de uso"), tempo: abrir(l, textoHorasMin(l.horas), "Tempo percorrido"),
                km: l.km == null ? <span className={cn("tabular-nums", PLANILHA.apagado)}>{km(l.km)}</span> : abrir(l, km(l.km), "Km rodados"),
              },
            }))}
            cartoes={
              <div className="p-3 grid grid-cols-1 gap-2">
                <span className="text-sm text-ink-muted">Uso por veículo</span>
                {painel.veiculos.map((l) => (
                  <Link key={l.id} href={href("vei-usos", { veiculo: l.id })} prefetch={false} className="card block p-3 hover:border-acento" data-cartao-veiculo={l.id}>
                    <span className="flex justify-between gap-2"><span className="font-display font-semibold tabular-nums text-acento">{l.placa}</span><span className="text-sm tabular-nums text-ink">{n(l.dias)} {l.dias === 1 ? "dia" : "dias"}</span></span>
                    <span className="flex justify-between gap-2 text-xs text-ink-muted mt-0.5"><span className="truncate">{l.modelo}</span><span className="tabular-nums whitespace-nowrap">{[textoHorasMin(l.horas), l.km == null ? null : km(l.km)].filter(Boolean).join(" · ")}</span></span>
                  </Link>
                ))}
              </div>
            }
          />
        )}
      </div>
      {painel.custos && <CustoPorVeiculo custos={painel.custos} sp={sp} />}
    </div>
  );
}

/** O custo de cada veículo pelas contas a pagar. Cada valor abre os lançamentos que o formaram */
function CustoPorVeiculo({ custos, sp }: { custos: PainelCustos; sp: ParamsUrl }) {
  const href = (v?: CustoDoVeiculo, cat?: GrupoCustoVeiculo) => hrefLista("veiculos", sp, { lista: "vei-custos", ...(v && { veiculo: v.id ?? SEM_VEICULO }), ...(cat && { cat }) });
  const valor = (n: number, v?: CustoDoVeiculo, cat?: GrupoCustoVeiculo) => (n === 0 ? <span className={PLANILHA.apagado}>—</span>
    : <Link href={href(v, cat)} prefetch={false} aria-label={`${cat ? ROTULO_CUSTO_VEICULO[cat] : "Custo"} de ${v?.placa ?? "todos"}: ${formatarMoeda(n)}. Abrir a lista`} className={cn("tabular-nums text-acento hover:underline", !cat && "font-semibold")}>{formatarMoeda(n)}</Link>);
  const porKm = (v: CustoDoVeiculo) => (v.porKm === null ? null : formatarMoeda(v.porKm));
  const kmPorLitro = (v: CustoDoVeiculo) => {
    if (!v.consumo) return <span className={PLANILHA.apagado}>—</span>;
    const { kmPorLitro: n, km, litros } = v.consumo, texto = textoKmPorLitro(n);
    return <Link href={href(v, "combustivel")} prefetch={false} title={`${textoKm(km)} com ${textoLitros(litros)}`} aria-label={`Km por litro de ${v.placa}: ${texto}. Abrir os abastecimentos`} className="tabular-nums text-acento hover:underline">{texto}</Link>;
  };
  const fora = avisoForaDoCusto(custos);
  const titulo = <span className="inline-flex items-center gap-1 text-sm text-ink-muted">Custo por veículo <Dica rotulo="Custo por veículo" texto="Soma das contas a pagar do período, pela competência. A despesa de campo entra no veículo informado nela." /></span>;
  return (
    <div className="card overflow-hidden" data-bloco="tabela-custos">
      {custos.veiculos.length === 0 ? <SemResultado periodo frase="Nenhum custo de veículo no período." data-lista-vazia /> : (
        <TabelaPro
          tela="relatorio-custo-veiculos"
          barra={titulo}
          colunas={[
            { id: "placa", titulo: "Placa", largura: 130, obrigatoria: true }, { id: "modelo", titulo: "Modelo", classe: "truncate" },
            ...GRUPOS_CUSTO_VEICULO.map((g) => ({ id: g, titulo: g === "pedagio" ? "Pedágio e estac." : ROTULO_CUSTO_VEICULO[g], largura: g === "documentos" ? 180 : 150, alinhar: "direita" as const })),
            { id: "total", titulo: "Total", largura: 130, obrigatoria: true, alinhar: "direita" }, { id: "porKm", titulo: "R$ por km", largura: 110, alinhar: "direita" },
            { id: "kmPorLitro", titulo: "Km por litro", largura: 130, alinhar: "direita", dicaVisivel: true, dica: "Só entre dois abastecimentos aprovados seguidos, com litros e hodômetro do dia. Sem isso, um traço." },
          ]}
          linhas={[
            ...custos.veiculos.map((v) => ({
              id: v.id ?? SEM_VEICULO, atributos: { "data-custo-veiculo": v.id ?? SEM_VEICULO }, titulos: { modelo: v.modelo || undefined },
              celulas: {
                placa: <span className={v.id ? PLANILHA.codigo : PLANILHA.nome}>{v.placa}</span>, modelo: <span className={cn(PLANILHA.nome, "truncate")}>{v.modelo}</span>,
                ...Object.fromEntries(GRUPOS_CUSTO_VEICULO.map((g) => [g, valor(v.grupos[g], v, g)])), total: valor(v.total, v),
                porKm: <span className={cn("tabular-nums", v.porKm === null && PLANILHA.apagado)}>{porKm(v) ?? "—"}</span>,
                kmPorLitro: kmPorLitro(v),
              },
            })),
            {
              id: "total", atributos: { "data-custo-total": "" },
              celulas: { placa: <span className="font-semibold text-ink">Total</span>, modelo: null, ...Object.fromEntries(GRUPOS_CUSTO_VEICULO.map((g) => [g, valor(custos.grupos[g], undefined, g)])), total: valor(custos.total), porKm: null, kmPorLitro: null },
            },
          ]}
          cartoes={
            <div className="p-3 grid grid-cols-1 gap-2">
              {titulo}
              {custos.veiculos.map((v) => (
                <Link key={v.id ?? SEM_VEICULO} href={href(v)} prefetch={false} className="card block p-3 hover:border-acento" data-cartao-custo-veiculo={v.id ?? SEM_VEICULO}>
                  <span className="flex justify-between gap-2"><span className={cn("font-semibold text-acento", v.id && "font-display tabular-nums")}>{v.placa}</span><span className="text-sm font-semibold tabular-nums text-ink">{formatarMoeda(v.total)}</span></span>
                  <span className="flex justify-between gap-2 text-xs text-ink-muted mt-0.5"><span className="truncate">{v.modelo}</span>{v.id && <span className="tabular-nums whitespace-nowrap">{[v.porKm !== null && `${porKm(v)} por km`, `${v.consumo ? textoKmPorLitro(v.consumo.kmPorLitro) : "—"} km por litro`].filter(Boolean).join(" · ")}</span>}</span>
                  <span className="block text-xs text-ink-muted mt-1">{GRUPOS_CUSTO_VEICULO.filter((g) => v.grupos[g]).map((g) => `${ROTULO_CUSTO_VEICULO[g]} ${formatarMoeda(v.grupos[g])}`).join(" · ")}</span>
                </Link>
              ))}
              <Link href={href()} prefetch={false} className="flex justify-between gap-2 px-3 py-2 text-sm font-semibold text-ink" data-cartao-custo-total><span>Total</span><span className="tabular-nums text-acento">{formatarMoeda(custos.total)}</span></Link>
            </div>
          }
        />
      )}
      {fora && <p className="px-4 sm:px-5 py-3 border-t border-surface-border text-sm text-atencao-texto tabular-nums" data-fora-do-custo>{fora}</p>}
    </div>
  );
}
