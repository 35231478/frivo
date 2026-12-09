"use client";

import { useState } from "react";
import { AlertTriangle, Camera, Cpu, Gauge, History, ImageOff, ListChecks, Package, Wallet, Wrench } from "lucide-react";
import { cn, formatarMoeda, LABELS_STATUS_OS } from "@/lib/utils";
import { GarantiaSelo } from "@/components/equipamentos/selos";
import {
  blocoUnidadeExterna, dataCurtaFicha, idadeDoEquipamento, linhasDadosTecnicos, numeroBR, rotuloPendencia, seloPmoc, textoQuantidade,
  type LinhaFicha, type PendenciaFicha,
} from "@/lib/tecnico/ficha-equipamento";
import { MESES_VALORES_RECENTES, semValores, type ValoresEquipamento, type VisaoGeralEquipamento } from "@/lib/equipamento/visao-geral";
import type { AtendimentoFicha } from "@/lib/tecnico/qr-campo";

const CARTAO = "bg-white rounded-card border border-surface-border";
const TITULO = "text-sm font-semibold text-ink flex items-center gap-2";
/** Cor só para estado: Parado em vermelho, Atenção em âmbar (a mesma regra da ficha do app) */
const TOM_PENDENCIA: Record<string, string> = { PARADO: "text-atrasado-texto", ATENCAO: "text-atencao-texto" };

/**
 * A32 — Equipamentos › Visão geral: as seções da ficha do app, na mesma ordem e com os mesmos dados (um jeito só:
 * lib/execucao/ficha-equipamento no servidor, lib/tecnico/ficha-equipamento nas regras), mais os valores. No
 * celular, uma coluna na ordem da ficha; na tela larga, o histórico à esquerda e o cadastro à direita.
 */
export function VisaoGeralEquipamento({ dados, onVerAtendimentos, avisoGarantiaDias }: {
  dados: VisaoGeralEquipamento; onVerAtendimentos?: () => void;
  /** GER-05: os dias de aviso da garantia da empresa */
  avisoGarantiaDias?: number;
}) {
  const { info, conhecidos, qr, ficha, valores } = dados;
  const tecnicos = linhasDadosTecnicos(info, ficha, qr);
  const externa = blocoUnidadeExterna(info, conhecidos);
  const idade = idadeDoEquipamento(ficha.tecnicos);
  const pmoc = seloPmoc(ficha.pmoc);
  const faltam = tecnicos.filter((l) => l.falta).length;

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start" data-visao-geral={info.id}>
      {/* Coluna do histórico (no celular, as seções entram na ordem da ficha pelo `order`) */}
      <div className="contents lg:flex lg:flex-col lg:gap-4">
        {ficha.historico && (
          <>
            <Secao titulo="Pendências abertas" icone={AlertTriangle} contagem={ficha.pendencias.length} dado="pendencias" ordem="order-2"
              vazio="Nenhuma pendência aberta.">
              {ficha.pendencias.length > 0 && <ul className="divide-y divide-surface-border">{ficha.pendencias.map((p) => <LinhaPendencia key={p.id} p={p} />)}</ul>}
            </Secao>
            <Secao titulo="Últimos atendimentos" icone={History} dado="atendimentos" ordem="order-3" vazio="Nenhum atendimento concluído."
              acao={onVerAtendimentos && ficha.atendimentos.length > 0
                ? <button type="button" onClick={onVerAtendimentos} className="text-xs text-primary-600 hover:text-primary-700" data-ver-atendimentos>Ver todos</button>
                : undefined}>
              {ficha.atendimentos.length > 0 && <ul className="divide-y divide-surface-border">{ficha.atendimentos.map((h) => <LinhaAtendimento key={h.chave} h={h} />)}</ul>}
            </Secao>
            {ficha.medicoes.length > 0 && (
              <Secao titulo="Últimas medições" icone={Gauge} dado="medicoes" ordem="order-4">
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 divide-y sm:divide-y-0 divide-surface-border">
                  {ficha.medicoes.map((m) => (
                    <li key={m.itemId} className="flex items-baseline justify-between gap-3 py-2 sm:border-b sm:border-surface-border/60" data-medicao={m.itemId}>
                      <span className="min-w-0 text-sm text-ink break-words">{m.texto}</span>
                      <span className="shrink-0 text-right">
                        <span className="block text-sm font-semibold text-ink tabular-nums whitespace-nowrap">{numeroBR(m.valor)}{m.unidade ? ` ${m.unidade}` : ""}</span>
                        <span className="block text-[11px] text-ink-muted tabular-nums">{dataCurtaFicha(m.data)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Secao>
            )}
            {ficha.pecas.length > 0 && (
              <Secao titulo="Peças trocadas" icone={Package} dado="pecas" ordem="order-5">
                <ul className="divide-y divide-surface-border">
                  {ficha.pecas.map((p) => (
                    <li key={p.chave} className="flex items-start justify-between gap-3 py-2" data-peca>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-ink break-words">{p.descricao}</span>
                        <span className="flex flex-wrap gap-x-3 text-[11px] text-ink-muted">
                          <span className="tabular-nums whitespace-nowrap">{textoQuantidade(p)}</span>
                          <span className="whitespace-nowrap">{p.osNumero}</span>
                          <span className="tabular-nums">{dataCurtaFicha(p.data)}</span>
                        </span>
                      </span>
                      {typeof p.valor === "number" && <span className="shrink-0 text-sm font-semibold text-ink tabular-nums" data-peca-valor>{formatarMoeda(p.valor)}</span>}
                    </li>
                  ))}
                </ul>
              </Secao>
            )}
          </>
        )}
      </div>

      {/* Coluna do cadastro */}
      <div className="contents lg:flex lg:flex-col lg:gap-4">
        <section className={cn(CARTAO, "order-1 p-4 flex gap-3 items-start")} data-visao-resumo>
          <Foto src={ficha.foto} alt={info.titulo} />
          <div className="min-w-0 space-y-2">
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm" data-visao-selos>
              <GarantiaSelo fim={info.garantiaAte} avisoDias={avisoGarantiaDias} />
              {pmoc && <span className="text-ink" data-selo="pmoc" title={ficha.pmoc?.nome}>{pmoc}</span>}
              {idade && <span className="text-ink" data-selo="idade" title={idade.base}><span className="text-ink-muted">Idade</span> {idade.texto}</span>}
            </p>
            {idade && <p className="text-[11px] text-ink-muted">{idade.base}</p>}
            {faltam > 0 && <p className="text-xs text-atencao-texto" data-visao-faltam={faltam}>{faltam === 1 ? "1 dado técnico falta no cadastro." : `${faltam} dados técnicos faltam no cadastro.`}</p>}
          </div>
        </section>

        {valores && <SecaoValores v={valores} />}

        <Secao titulo="Unidade externa" icone={Cpu} dado="externa" ordem="order-7" vazio={externa.vazio ? "Sem unidade externa no cadastro." : undefined}>
          {!externa.vazio && <Linhas linhas={externa.linhas} />}
        </Secao>

        <Secao titulo="Dados técnicos" icone={ListChecks} dado="tecnicos" ordem="order-8">
          <Linhas linhas={tecnicos} />
        </Secao>
      </div>
    </div>
  );
}

function SecaoValores({ v }: { v: ValoresEquipamento }) {
  return (
    <Secao titulo="Valores" icone={Wallet} dado="valores" ordem="order-6" vazio={semValores(v) ? "Nada cobrado neste equipamento." : undefined}>
      {!semValores(v) && (
        <dl className="divide-y divide-surface-border">
          <LinhaValor rotulo="Peças e materiais cobrados" chave="pecas" valor={v.pecas.total} quantidade={v.pecas.quantidade} />
          <LinhaValor rotulo="Serviços adicionais cobrados" chave="adicionais" valor={v.adicionais.total} quantidade={v.adicionais.quantidade} />
          <LinhaValor rotulo="Total cobrado" chave="total" valor={v.total} forte />
          <LinhaValor rotulo={`Últimos ${MESES_VALORES_RECENTES} meses`} chave="recentes" valor={v.recentes} />
          {v.aAvaliar.quantidade > 0 && (
            <LinhaValor rotulo="Adicionais a avaliar" chave="a-avaliar" valor={v.aAvaliar.total} quantidade={v.aAvaliar.quantidade} tom="text-atencao-texto" />
          )}
        </dl>
      )}
    </Secao>
  );
}

function LinhaValor({ rotulo, chave, valor, quantidade, forte, tom }: { rotulo: string; chave: string; valor: number; quantidade?: number; forte?: boolean; tom?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2" data-valor={chave}>
      <dt className={cn("text-sm min-w-0", forte ? "font-semibold text-ink" : "text-ink-muted", tom)}>
        {rotulo}{quantidade !== undefined && <span className="text-[11px] text-ink-muted tabular-nums"> ({quantidade})</span>}
      </dt>
      <dd className={cn("text-sm tabular-nums whitespace-nowrap", forte ? "font-bold text-ink" : "font-medium text-ink", tom)}>{formatarMoeda(valor)}</dd>
    </div>
  );
}

function Secao({ titulo, icone: Icone, contagem, dado, ordem, vazio, acao, children }: {
  titulo: string; icone: typeof Wrench; contagem?: number; dado: string; ordem: string; vazio?: string; acao?: React.ReactNode; children?: React.ReactNode;
}) {
  return (
    <section className={cn(CARTAO, "p-4", ordem)} {...{ [`data-visao-${dado}`]: "" }}>
      <div className="flex items-center justify-between gap-2 mb-2">
        <h3 className={TITULO}>
          <Icone className="w-4 h-4 text-primary-500" aria-hidden /> {titulo}
          {contagem !== undefined && contagem > 0 && <span className="text-[11px] bg-surface-alt text-ink-muted px-1.5 py-0.5 rounded-full tabular-nums" data-contagem>{contagem}</span>}
        </h3>
        {acao}
      </div>
      {children || (vazio && <p className="text-sm text-ink-subtle" data-vazio>{vazio}</p>)}
    </section>
  );
}

function Foto({ src, alt }: { src: string | null; alt: string }) {
  const [falhou, setFalhou] = useState(false);
  if (src && !falhou) {
    // eslint-disable-next-line @next/next/no-img-element -- a foto vem da rota do escritório (confere a permissão)
    return <img src={src} alt={`Foto do cadastro: ${alt}`} onError={() => setFalhou(true)} className="shrink-0 w-24 h-[72px] rounded-lg object-cover bg-surface-alt border border-surface-border" data-visao-foto />;
  }
  return (
    <div className="shrink-0 w-24 h-[72px] rounded-lg bg-surface-alt flex flex-col items-center justify-center gap-0.5 text-center" data-visao-sem-foto>
      <ImageOff className="w-5 h-5 text-ink-subtle" aria-hidden />
      <p className="text-[10px] leading-tight text-ink-muted">Sem foto no cadastro</p>
    </div>
  );
}

function LinhaPendencia({ p }: { p: PendenciaFicha }) {
  return (
    <li className="py-2 space-y-0.5" data-pendencia={p.tipo ?? "PMOC"}>
      <p className="flex items-baseline justify-between gap-3">
        <span className={cn("text-sm font-semibold", (p.tipo && TOM_PENDENCIA[p.tipo]) || "text-ink")}>{rotuloPendencia(p)}</span>
        <span className="shrink-0 text-[11px] text-ink-muted tabular-nums">{dataCurtaFicha(p.data)}</span>
      </p>
      <p className="text-sm text-ink break-words">{p.descricao}</p>
    </li>
  );
}

function LinhaAtendimento({ h }: { h: AtendimentoFicha }) {
  return (
    <li className="py-2.5 space-y-1" data-atendimento={h.chave}>
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-ink min-w-0 break-words">{h.tipoServico ? `${h.tipoServico}: ` : ""}{h.titulo}</span>
        <span className="shrink-0 text-[11px] text-ink-muted tabular-nums">{dataCurtaFicha(h.data)}</span>
      </p>
      <p className="flex flex-wrap gap-x-3 text-[11px] text-ink-muted">
        <span className="whitespace-nowrap">{h.osNumero}</span>
        {h.tecnico && <span className="inline-flex items-center gap-1"><Wrench className="w-3 h-3" aria-hidden />{h.tecnico}</span>}
        <span>{LABELS_STATUS_OS[h.status] ?? h.status}</span>
        {h.fotos > 0 && <span className="inline-flex items-center gap-1 tabular-nums"><Camera className="w-3 h-3" aria-hidden />{h.fotos}</span>}
      </p>
      {h.checklist && (
        <p className="text-xs text-ink-muted flex flex-wrap items-center gap-1.5" data-atendimento-checklist>
          <span className="px-1.5 py-px rounded bg-ok-claro text-ok-texto font-semibold">{h.checklist.ok} OK</span>
          {h.checklist.atencao > 0 && <span className="px-1.5 py-px rounded bg-atencao-claro text-atencao-texto font-semibold">{h.checklist.atencao} Atenção</span>}
          {h.checklist.naoSeAplica > 0 && <span className="px-1.5 py-px rounded bg-surface-linha text-ink-muted font-semibold">{h.checklist.naoSeAplica} N/A</span>}
          {h.checklist.itensAtencao.length > 0 && <span className="text-atencao-texto">{h.checklist.itensAtencao.join(" · ")}</span>}
        </p>
      )}
      {h.observacao && <p className="text-xs text-ink whitespace-pre-wrap"><span className="text-ink-muted">Observação: </span>{h.observacao}</p>}
      {h.adicionais.length > 0 && <p className="text-xs text-ink"><span className="text-ink-muted">Adicional: </span>{h.adicionais.join(" · ")}</p>}
    </li>
  );
}

/** Rótulo e valor, uma linha por dado; o que falta, "falta" apagado (a mesma regra da ficha do app) */
function Linhas({ linhas }: { linhas: LinhaFicha[] }) {
  return (
    <dl className="divide-y divide-surface-border">
      {linhas.map((l) => (
        <div key={l.chave} className="flex items-baseline justify-between gap-3 py-2" data-linha={l.chave} data-falta={l.falta || undefined}>
          <dt className="text-sm text-ink-muted shrink-0">{l.rotulo}</dt>
          <dd className={cn("text-sm text-right min-w-0 break-words", l.falta ? "text-ink-subtle italic" : "text-ink font-medium")}>{l.valor}</dd>
        </div>
      ))}
    </dl>
  );
}
