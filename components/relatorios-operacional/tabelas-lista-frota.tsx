"use client";

import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { ROTULO_SITUACAO as ROTULO_SITUACAO_PMOC } from "@/lib/pmoc-cumprimento";
import { textoHorasMin } from "@/lib/relatorios-operacional/abas";
import type { SituacaoPmoc } from "@/lib/relatorios-operacional/climatizacao";
import type { LinhaPmocRelatorio, LinhaRetornoRelatorio } from "@/lib/relatorios-operacional/climatizacao-server";
import type { LinhaDespesaRelatorio } from "@/lib/relatorios-operacional/despesas-server";
import { textoLitros } from "@/lib/execucao/veiculo-despesa";
import { textoKm } from "@/lib/veiculos/hodometro";
import { comLitros, ROTULO_DESPESA, situacaoVeiculo, textoDias, textoPonto } from "@/lib/relatorios-operacional/tabelas";
import { ROTULO_CUSTO_VEICULO } from "@/lib/relatorios-operacional/custo-veiculo";
import type { LinhaCustoRelatorio } from "@/lib/relatorios-operacional/veiculos-custo-server";
import type { LinhaUsoRelatorio, LinhaVeiculoRelatorio } from "@/lib/relatorios-operacional/veiculos-server";
import { Cartao } from "./tabelas-lista";

const apagado = (t: string | null | undefined) => <span className={PLANILHA.apagado}>{t || "—"}</span>;
const codigo = (t: string, link: boolean) => <span className={cn(PLANILHA.codigo, link && "text-acento")}>{t}</span>;
const CODIGO_CARTAO = "font-display font-semibold tabular-nums";
const numeroKm = (km: number | null | undefined) => <span className={cn("tabular-nums", km == null && PLANILHA.apagado)}>{km == null ? "—" : textoKm(km)}</span>;
/** A ficha do veículo: só chega aqui para quem vê os veículos (lib/relatorios-operacional/acesso) */
const fichaVeiculo = (id: string) => `/veiculos/${id}/editar`;

export function TabelaVeiculos({ linhas }: { linhas: LinhaVeiculoRelatorio[] }) {
  const situacao = (v: LinhaVeiculoRelatorio) => <StatusPill tom={v.usado ? "ok" : v.status === "MANUTENCAO" ? "atencao" : "previsto"} tamanho="sm">{situacaoVeiculo(v)}</StatusPill>;
  return (
    <TabelaPro
      tela="relatorio-lista-veiculos"
      colunas={[
        { id: "placa", titulo: "Placa", largura: 130, obrigatoria: true }, { id: "modelo", titulo: "Modelo", obrigatoria: true, classe: "truncate" },
        { id: "situacao", titulo: "Situação", largura: 160 }, { id: "dias", titulo: "Dias de uso", largura: 130, alinhar: "direita" }, { id: "tempo", titulo: "Tempo percorrido", largura: 170, alinhar: "direita" },
        ...(linhas.some((l) => l.km !== undefined) ? [{ id: "km", titulo: "Km rodados", largura: 140, alinhar: "direita" as const }] : []),
      ]}
      linhas={linhas.map((l) => ({
        id: l.id, href: fichaVeiculo(l.id), atributos: { "data-veiculo": l.id }, titulos: { modelo: l.modelo },
        celulas: { km: numeroKm(l.km), placa: codigo(l.placa, true), modelo: <span className={PLANILHA.nome}>{l.modelo}</span>, situacao: situacao(l), dias: <span className="tabular-nums">{l.dias.toLocaleString("pt-BR")}</span>, tempo: <span className="tabular-nums">{textoHorasMin(l.horas)}</span> },
      }))}
      cartoes={
        <div className="p-3 grid grid-cols-1 gap-2">
          {linhas.map((l) => (
            <Cartao key={l.id} href={fichaVeiculo(l.id)} atributo="data-cartao-veiculo" id={l.id}>
              <span className="flex items-center justify-between gap-2"><span className={cn(CODIGO_CARTAO, "text-acento")}>{l.placa}</span>{situacao(l)}</span>
              <span className="flex justify-between gap-2 text-xs text-ink-muted mt-1"><span className="truncate">{l.modelo}</span>{l.usado && <span className="tabular-nums whitespace-nowrap">{textoDias(l.dias)} · {textoHorasMin(l.horas)}</span>}</span>
            </Cartao>
          ))}
        </div>
      }
    />
  );
}

export function TabelaUsos({ linhas }: { linhas: LinhaUsoRelatorio[] }) {
  return (
    <TabelaPro
      tela="relatorio-lista-usos"
      colunas={[
        { id: "dia", titulo: "Dia", largura: 110, obrigatoria: true }, { id: "placa", titulo: "Placa", largura: 120, obrigatoria: true }, { id: "modelo", titulo: "Modelo", largura: 180, classe: "truncate" },
        { id: "colaboradores", titulo: "Colaboradores", classe: "truncate" }, { id: "ordens", titulo: "OS", largura: 200, classe: "truncate" }, { id: "checklist", titulo: "Checklist", largura: 110 },
        { id: "tempo", titulo: "Tempo percorrido", largura: 170, alinhar: "direita" },
        ...(linhas.some((l) => l.hodometro !== undefined) ? [{ id: "hodometro", titulo: "Hodômetro", largura: 140, alinhar: "direita" as const }] : []),
      ]}
      linhas={linhas.map((l) => ({
        id: l.id, href: fichaVeiculo(l.veiculoId), atributos: { "data-uso": l.id }, titulos: { modelo: l.modelo, colaboradores: l.colaboradores.join(", ") || undefined, ordens: l.ordens.join(", ") || undefined },
        celulas: {
          hodometro: numeroKm(l.hodometro),
          dia: <span className={PLANILHA.data}>{textoPonto(l.dia)}</span>, placa: codigo(l.placa, true), modelo: apagado(l.modelo), colaboradores: apagado(l.colaboradores.join(", ")), ordens: apagado(l.ordens.join(", ")),
          checklist: apagado(l.checklist ? "Feito" : null), tempo: <span className={cn("tabular-nums", !l.horas && PLANILHA.apagado)}>{l.horas ? textoHorasMin(l.horas) : "—"}</span>,
        },
      }))}
      cartoes={
        <div className="p-3 grid grid-cols-1 gap-2">
          {linhas.map((l) => (
            <Cartao key={l.id} href={fichaVeiculo(l.veiculoId)} atributo="data-cartao-uso" id={l.id}>
              <span className="flex items-center justify-between gap-2"><span className={cn(CODIGO_CARTAO, "text-acento")}>{l.placa}</span><span className="text-xs tabular-nums text-ink-muted">{textoPonto(l.dia)}</span></span>
              <span className="block text-sm text-ink truncate mt-0.5">{l.colaboradores.join(", ") || l.modelo}</span>
              <span className="flex justify-between gap-2 text-xs text-ink-muted mt-1"><span className="truncate">{l.ordens.join(", ") || (l.checklist ? "Checklist do dia" : "")}</span>{l.horas > 0 && <span className="tabular-nums whitespace-nowrap">{textoHorasMin(l.horas)}</span>}</span>
            </Cartao>
          ))}
        </div>
      }
    />
  );
}

/** As contas a pagar que formaram o custo do veículo: cada linha abre a conta */
export function TabelaCustos({ linhas }: { linhas: LinhaCustoRelatorio[] }) {
  const abastecimentos = comLitros(linhas);
  const litros = (l: LinhaCustoRelatorio) => <span className={cn("tabular-nums", l.litros == null && PLANILHA.apagado)}>{l.litros == null ? "—" : textoLitros(l.litros)}</span>;
  const href = (l: LinhaCustoRelatorio) => `/financeiro/contas-pagar/${l.contaId}`;
  const valor = (l: LinhaCustoRelatorio) => <span className="tabular-nums whitespace-nowrap font-semibold text-ink">{formatarMoeda(l.valor)}</span>;
  return (
    <TabelaPro
      tela="relatorio-lista-custos"
      colunas={[
        { id: "data", titulo: "Data", largura: 110, obrigatoria: true }, { id: "placa", titulo: "Placa", largura: 130, obrigatoria: true }, { id: "tipo", titulo: "Tipo", largura: 200, classe: "truncate" },
        { id: "descricao", titulo: "Descrição", classe: "truncate" }, { id: "colaborador", titulo: "Colaborador", largura: 180, classe: "truncate" }, { id: "conta", titulo: "Conta a pagar", largura: 150 },
        ...(abastecimentos ? [{ id: "litros", titulo: "Litros", largura: 100, alinhar: "direita" as const }, { id: "hodometro", titulo: "Hodômetro", largura: 130, alinhar: "direita" as const }] : []), { id: "valor", titulo: "Valor", largura: 120, alinhar: "direita" },
      ]}
      linhas={linhas.map((l) => ({
        id: l.id, href: href(l), atributos: { "data-custo": l.id }, titulos: { descricao: l.descricao, colaborador: l.colaborador ?? undefined },
        celulas: {
          data: <span className={PLANILHA.data}>{textoPonto(l.dia)}</span>, placa: codigo(l.placa, false), tipo: apagado(ROTULO_CUSTO_VEICULO[l.grupo]), descricao: <span className={PLANILHA.nome}>{l.descricao}</span>,
          colaborador: apagado(l.colaborador), conta: codigo(l.conta, true), litros: litros(l), hodometro: numeroKm(l.hodometro), valor: valor(l),
        },
      }))}
      cartoes={
        <div className="p-3 grid grid-cols-1 gap-2">
          {linhas.map((l) => (
            <Cartao key={l.id} href={href(l)} atributo="data-cartao-custo" id={l.id}>
              <span className="flex items-center justify-between gap-2"><span className={CODIGO_CARTAO}>{l.placa}</span>{valor(l)}</span>
              <span className="block text-sm text-ink truncate mt-0.5">{l.descricao}</span>
              <span className="flex justify-between gap-2 text-xs text-ink-muted mt-1"><span className="truncate">{l.colaborador ?? ROTULO_CUSTO_VEICULO[l.grupo]}</span><span className="tabular-nums whitespace-nowrap">{l.conta} · {textoPonto(l.dia)}</span></span>
              {abastecimentos && <span className="flex justify-between gap-2 text-xs text-ink-muted mt-0.5"><span>Litros {litros(l)}</span><span>Hodômetro {numeroKm(l.hodometro)}</span></span>}
            </Cartao>
          ))}
        </div>
      }
    />
  );
}

const TOM_DESPESA: Record<LinhaDespesaRelatorio["situacao"], TomStatus> = { "des-reembolsadas": "ok", "des-pendentes": "atencao", "des-empresa": "previsto" };

/** Cada linha abre a tela Despesas de campo no dia, no colaborador e no tipo da despesa */
export function TabelaDespesas({ linhas }: { linhas: LinhaDespesaRelatorio[] }) {
  const href = (l: LinhaDespesaRelatorio) => `/financeiro/despesas-campo?${new URLSearchParams({ situacao: "TODAS", colaborador: l.tecnicoId, categoria: l.categoria, de: l.dia, ate: l.dia })}`;
  const situacao = (l: LinhaDespesaRelatorio) => <StatusPill tom={TOM_DESPESA[l.situacao]} tamanho="sm">{l.aguardando ? "Aguardando aprovação" : ROTULO_DESPESA[l.situacao]}</StatusPill>;
  const valor = (l: LinhaDespesaRelatorio) => <span className="tabular-nums whitespace-nowrap font-semibold text-ink">{formatarMoeda(l.valor)}</span>;
  return (
    <TabelaPro
      tela="relatorio-lista-despesas"
      colunas={[
        { id: "data", titulo: "Data", largura: 110, obrigatoria: true }, { id: "colaborador", titulo: "Colaborador", obrigatoria: true, classe: "truncate" }, { id: "tipo", titulo: "Tipo", largura: 150, classe: "truncate" },
        { id: "descricao", titulo: "Descrição", largura: 200, classe: "truncate" }, { id: "os", titulo: "OS", largura: 120 }, { id: "cliente", titulo: "Cliente", largura: 200, classe: "truncate" },
        { id: "situacao", titulo: "Situação", largura: 190 }, { id: "valor", titulo: "Valor", largura: 120, alinhar: "direita" },
      ]}
      linhas={linhas.map((l) => ({
        id: l.id, href: href(l), atributos: { "data-despesa": l.id }, titulos: { colaborador: l.colaborador, tipo: l.tipo, descricao: l.descricao ?? undefined, cliente: l.cliente ?? undefined },
        celulas: {
          data: <span className={PLANILHA.data}>{textoPonto(l.dia)}</span>, colaborador: <span className={PLANILHA.nome}>{l.colaborador}</span>, tipo: apagado(l.tipo), descricao: apagado(l.descricao), os: apagado(l.os), cliente: apagado(l.cliente),
          situacao: situacao(l), valor: valor(l),
        },
      }))}
      cartoes={
        <div className="p-3 grid grid-cols-1 gap-2">
          {linhas.map((l) => (
            <Cartao key={l.id} href={href(l)} atributo="data-cartao-despesa" id={l.id}>
              <span className="flex items-center justify-between gap-2"><span className="text-sm font-medium text-ink truncate">{l.tipo}</span>{valor(l)}</span>
              <span className="block text-sm text-ink-muted truncate mt-0.5">{l.colaborador}</span>
              <span className="flex items-center justify-between gap-2 text-xs text-ink-muted mt-1"><span className="truncate">{[textoPonto(l.dia), l.os, l.cliente].filter(Boolean).join(" · ")}</span>{situacao(l)}</span>
            </Cartao>
          ))}
        </div>
      }
    />
  );
}

const TOM_PMOC: Record<SituacaoPmoc, TomStatus> = { REALIZADA: "ok", ATRASADA: "atrasado", NAO_REALIZADA: "atrasado", PREVISTA: "previsto" };

/** Cada linha abre a OS da manutenção; sem OS (ou sem acesso a ela), o plano */
export function TabelaPmoc({ linhas, abreOs }: { linhas: LinhaPmocRelatorio[]; abreOs: boolean }) {
  const href = (l: LinhaPmocRelatorio) => (l.osId && abreOs ? `/ordens/${l.osId}` : `/pmoc/${l.pmocId}`);
  const situacao = (l: LinhaPmocRelatorio) => <StatusPill tom={TOM_PMOC[l.situacao]} tamanho="sm">{ROTULO_SITUACAO_PMOC[l.situacao]}</StatusPill>;
  return (
    <TabelaPro
      tela="relatorio-lista-pmoc"
      colunas={[
        { id: "data", titulo: "Data", largura: 110, obrigatoria: true }, { id: "cliente", titulo: "Cliente", obrigatoria: true, classe: "truncate" }, { id: "local", titulo: "Local", largura: 180, classe: "truncate" },
        { id: "equipamento", titulo: "Equipamento", largura: 230, classe: "truncate" }, { id: "servico", titulo: "Serviço", largura: 180, classe: "truncate" }, { id: "os", titulo: "OS", largura: 120 }, { id: "situacao", titulo: "Situação", largura: 140 },
      ]}
      linhas={linhas.map((l) => ({
        id: l.id, href: href(l), atributos: { "data-manutencao": l.id }, titulos: { cliente: l.cliente, local: l.local, equipamento: l.equipamento, servico: l.servico },
        celulas: {
          data: <span className={PLANILHA.data}>{textoPonto(l.dia)}</span>, cliente: <span className={PLANILHA.nome}>{l.cliente}</span>, local: apagado(l.local), equipamento: apagado(l.equipamento), servico: apagado(l.servico),
          os: l.numero ? codigo(l.numero, abreOs) : apagado(null), situacao: situacao(l),
        },
      }))}
      cartoes={
        <div className="p-3 grid grid-cols-1 gap-2">
          {linhas.map((l) => (
            <Cartao key={l.id} href={href(l)} atributo="data-cartao-manutencao" id={l.id}>
              <span className="flex items-center justify-between gap-2"><span className="text-sm font-medium text-ink truncate">{l.equipamento}</span>{situacao(l)}</span>
              <span className="block text-xs text-ink-muted truncate mt-0.5">{l.cliente} · {l.local}</span>
              <span className="flex justify-between gap-2 text-xs text-ink-muted mt-1"><span className="truncate">{[l.numero, l.servico].filter(Boolean).join(" · ")}</span><span className="tabular-nums">{textoPonto(l.dia)}</span></span>
            </Cartao>
          ))}
        </div>
      }
    />
  );
}

/** As OS que voltaram: cada linha abre a OS de retorno. `porEquipamento` = a lista de retornos (uma linha por equipamento) */
export function TabelaRetornos({ linhas, abreOs, porEquipamento }: { linhas: LinhaRetornoRelatorio[]; abreOs: boolean; porEquipamento: boolean }) {
  const href = (l: LinhaRetornoRelatorio) => (abreOs ? `/ordens/${l.osId}` : undefined);
  const garantia = (l: LinhaRetornoRelatorio) => (l.garantia && porEquipamento ? <StatusPill tom="atencao" tamanho="sm">Garantia</StatusPill> : null);
  const depois = (l: LinhaRetornoRelatorio) => (l.dias === null ? "—" : textoDias(l.dias));
  return (
    <TabelaPro
      tela={porEquipamento ? "relatorio-lista-retornos" : "relatorio-lista-garantias"}
      colunas={[
        { id: "os", titulo: "OS", largura: 130, obrigatoria: true }, { id: "cliente", titulo: "Cliente", obrigatoria: true, classe: "truncate" }, { id: "local", titulo: "Local", largura: 160, classe: "truncate" },
        ...(porEquipamento ? [{ id: "equipamento", titulo: "Equipamento", largura: 210, classe: "truncate" }] : []),
        { id: "abertura", titulo: "Abertura", largura: 110 }, { id: "origem", titulo: "OS anterior", largura: 120 }, { id: "depois", titulo: "Depois de", largura: 100, alinhar: "direita" as const },
        { id: "tecnicos", titulo: "Quem fez", largura: 190, classe: "truncate" }, ...(porEquipamento ? [{ id: "garantia", titulo: "Garantia", largura: 110 }] : []),
      ]}
      linhas={linhas.map((l) => ({
        id: l.id, href: href(l), atributos: { "data-retorno": l.id }, titulos: { cliente: l.cliente, local: l.local ?? undefined, equipamento: l.equipamento ?? undefined, tecnicos: l.tecnicos.join(", ") || undefined },
        celulas: {
          os: codigo(l.numero, abreOs), cliente: <span className={PLANILHA.nome}>{l.cliente}</span>, local: apagado(l.local), equipamento: apagado(l.equipamento), abertura: <span className={PLANILHA.data}>{formatarData(l.aberta)}</span>,
          origem: apagado(l.origem), depois: <span className={cn("tabular-nums", PLANILHA.apagado)}>{depois(l)}</span>, tecnicos: apagado(l.tecnicos.join(", ")), garantia: garantia(l) ?? apagado(null),
        },
      }))}
      cartoes={
        <div className="p-3 grid grid-cols-1 gap-2">
          {linhas.map((l) => (
            <Cartao key={l.id} href={href(l)} atributo="data-cartao-retorno" id={l.id}>
              <span className="flex items-center justify-between gap-2"><span className={cn(CODIGO_CARTAO, abreOs && "text-acento")}>{l.numero}</span>{garantia(l) ?? <span className="text-xs tabular-nums text-ink-muted">{formatarData(l.aberta)}</span>}</span>
              <span className="block text-sm font-medium text-ink truncate mt-0.5">{l.equipamento ?? l.cliente}</span>
              <span className="block text-xs text-ink-muted truncate">{[l.equipamento && l.cliente, l.local].filter(Boolean).join(" · ")}</span>
              <span className="block text-xs text-ink-muted truncate mt-1">{[l.origem, l.dias !== null && `${textoDias(l.dias)} antes`, l.tecnicos.join(", ")].filter(Boolean).join(" · ")}</span>
            </Cartao>
          ))}
        </div>
      }
    />
  );
}
