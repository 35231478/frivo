"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { useAcumuladoDoIndice } from "@/components/contratos/percentual-do-indice";
import { formatarData, formatarMoeda, LABELS_INDICE_REAJUSTE, cn } from "@/lib/utils";
import { limparAcaoDaUrl } from "@/lib/contratos/acoes-linha";
import type { DescontoContrato, ItemContrato } from "@/lib/contratos/itens";
import { MSG_PERCENTUAL, valorNovoDe, type AlcanceNaJanela } from "@/lib/contratos/reajuste";
import { lerPercentual } from "@/lib/contratos/reajuste-lote";
import { RENOVAR_MESES_MAX, dataDaChave, erroDoFimNovo, fimMaisMeses, mesesAteOFimNovo, numeracaoNaRenovacao, textoNumeracaoNaRenovacao, type RecusaRegistrada } from "@/lib/contratos/renovacao";

/** O reajuste que a renovação mostra: o que já chegou (pode ir junto) ou o próximo (só informação) */
export interface ReajusteDaRenovacao {
  aplicavel: boolean; ano: number; competencia: string; percentual: string; valorAtual: number; valorNovo: number;
  /** O índice e o percentual em número, para vir preenchido na gaveta */
  indice?: string | null; pct?: number;
}

export interface DadosRenovacao {
  contratoId: string;
  numero: string;
  /** O fim da vigência de agora ("2027-08-31") */
  fimAtual: string;
  /** O fim novo sugerido (12 meses depois) */
  fimSugerido: string;
  /** D3: o início da vigência ("2026-12-01") e a periodicidade da cobrança, para a prévia da numeração das parcelas */
  inicio?: string;
  periodicidade?: string | null;
  intervaloMeses?: number | null;
  /** A faixa da ficha: vencido, vencendo nos dias da empresa ou nada */
  situacao: "vencido" | "vencendo" | null;
  /** Dias até o fim (negativo = vencido há tantos dias) */
  dias: number;
  reajuste: ReajusteDaRenovacao | null;
  /** O índice do contrato, quando ele tem reajuste anual: a gaveta abre nele mesmo sem percentual combinado */
  indice?: string | null;
  /** O aniversário que já chegou e espera o percentual ("mai/2027") */
  aniversarioPendente?: string | null;
  /** O valor do contrato com os itens e o desconto: a prévia do percentual digitado (a conta do servidor) */
  valor?: { mensal: number; itens: readonly ItemContrato[]; desconto: DescontoContrato } | null;
  /** O cliente já recusou renovar esta vigência (registrado em Outras ações) */
  recusa?: RecusaRegistrada | null;
  /** O contrato pede o aceite do cliente: percentual digitado não vale aqui */
  exigeAceite?: boolean;
  /** De que cobrança em diante vale o percentual digitado, com e sem renovar */
  alcance?: { renovando: AlcanceNaJanela; semRenovar: AlcanceNaJanela };
}

/**
 * Proposta 5.4: RENOVAR o contrato (nunca automático). O botão fica no rodapé do contrato e abre a gaveta com as duas
 * chaves do Conta Azul: Renovar (o fim novo) e Reajustar (o que está previsto ou outro percentual). Só aparece para quem
 * tem Contratos › Editar (a rota confere de novo).
 */
export function RenovarContrato({ dados, abrirAoCarregar = false }: {
  dados: DadosRenovacao;
  /** Frente F, item 4: o "Renovar" da linha da lista abre o contrato com a gaveta já aberta (`?acao=renovar`) */
  abrirAoCarregar?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    if (!abrirAoCarregar) return;
    setAberto(true);
    limparAcaoDaUrl();
  }, [abrirAoCarregar]);
  return (
    <>
      <Button type="button" variant="primary" className="min-h-[44px] whitespace-nowrap" onClick={() => setAberto(true)} data-renovar-contrato>
        <RefreshCw className="hidden sm:block w-4 h-4" aria-hidden /> <span>Renovar<span className="hidden sm:inline"> contrato</span></span>
      </Button>
      {/* Renovado ou reajustado, a gaveta recomeça com o fim e o valor novos */}
      <GavetaRenovacao key={`${dados.fimAtual}|${dados.valor?.mensal ?? ""}|${dados.reajuste?.ano ?? ""}`} dados={dados} aberto={aberto} onFechar={() => setAberto(false)} />
    </>
  );
}

/** O aviso do fim da vigência, no topo do contrato: nos dias de aviso da empresa ou já vencido. O Renovar é o do rodapé */
export function FaixaRenovacao({ dados }: { dados: DadosRenovacao }) {
  if (!dados.situacao) return null;
  const vencido = dados.situacao === "vencido";
  const n = Math.abs(dados.dias);
  const quando = vencido
    ? `Vigência terminou em ${dataDaChave(dados.fimAtual)} (há ${n} ${n === 1 ? "dia" : "dias"}).`
    : dados.dias === 0 ? `Vigência termina hoje (${dataDaChave(dados.fimAtual)}).`
    : `Vigência termina em ${dataDaChave(dados.fimAtual)} (em ${n} ${n === 1 ? "dia" : "dias"}).`;
  return (
    <div
      className={cn("rounded-card border px-4 py-3 flex items-center gap-3", vencido ? "bg-atrasado-claro border-atrasado/20" : "bg-atencao-claro border-atencao/20")}
      data-faixa-renovacao={dados.situacao}
    >
      <CalendarClock className={cn("w-5 h-5 shrink-0", vencido ? "text-atrasado-texto" : "text-atencao-texto")} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-semibold", vencido ? "text-atrasado-texto" : "text-atencao-texto")}>{quando}</p>
        {dados.recusa
          ? <p className="text-xs text-ink-muted break-words" data-recusa-renovacao>O cliente recusou a renovação em {formatarData(dados.recusa.em)}: {dados.recusa.motivo}</p>
          : <p className="text-xs text-ink-muted">A renovação não é automática: renove ou mude a situação do contrato.</p>}
      </div>
    </div>
  );
}

function GavetaRenovacao({ dados, aberto, onFechar }: { dados: DadosRenovacao; aberto: boolean; onFechar: () => void }) {
  const router = useRouter();
  const r = dados.reajuste;
  const [renovar, setRenovar] = useState(true);
  const [reajustar, setReajustar] = useState(!!r?.aplicavel);
  const [fimNovo, setFimNovo] = useState(dados.fimSugerido);
  const [salvando, setSalvando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const erroFim = renovar ? erroDoFimNovo(dados.fimAtual, fimNovo) : null;
  // D3 (como no CA): "por mais N meses" leva ao fim novo; a data também pode ser escolhida (aí o N some se não fechar)
  const meses = mesesAteOFimNovo(dados.fimAtual, fimNovo);
  const [mesesDigitados, setMesesDigitados] = useState<string | null>(null);
  const mudarMeses = (t: string) => {
    setMesesDigitados(t);
    const n = Number(t);
    if (Number.isInteger(n) && n >= 1 && n <= RENOVAR_MESES_MAX) setFimNovo(fimMaisMeses(dados.fimAtual, n));
  };
  const numeracao = renovar && dados.inicio ? numeracaoNaRenovacao({ inicio: dados.inicio, fimAtual: dados.fimAtual, fimNovo, periodicidade: dados.periodicidade, intervaloMeses: dados.intervaloMeses }) : null;

  // Reajustar: vem com o que está previsto no contrato; a pessoa pode trocar o índice e o percentual
  const previsto = r?.pct ? String(r.pct).replace(".", ",") : "";
  const [indice, setIndice] = useState<string>(r?.indice ?? dados.indice ?? "PERCENTUAL_FIXO");
  const [texto, setTexto] = useState(previsto);
  const digitou = useRef(!!previsto);
  const dica = useAcumuladoDoIndice(indice, aberto && reajustar ? dados.contratoId : "", (p) => { if (!digitou.current) setTexto(String(p).replace(".", ",")); });
  const percentual = lerPercentual(texto);
  const doPrevisto = !!r?.aplicavel && indice === (r.indice ?? "PERCENTUAL_FIXO") && percentual === (r.pct ?? null);
  const erroPercentual = reajustar && percentual == null ? MSG_PERCENTUAL : null;
  const valor = dados.valor ?? null;
  const valorNovo = !reajustar || percentual == null ? null : doPrevisto ? r!.valorNovo : valor ? valorNovoDe({ valorMensal: valor.mensal, itens: valor.itens, desconto: valor.desconto }, percentual) : null;
  const alcance = reajustar ? (renovar ? dados.alcance?.renovando : dados.alcance?.semRenovar) : null;
  const soComAceite = !!dados.exigeAceite && !r?.aplicavel;

  async function confirmar() {
    setTentou(true);
    if (erroFim || erroPercentual || (!renovar && !reajustar)) return;
    const reajuste = !reajustar ? null : doPrevisto ? { ano: r!.ano, valorEsperado: r!.valorAtual } : { indice, percentual, valorEsperado: valor!.mensal };
    setSalvando(true);
    try {
      const res = await fetch(`/api/contratos/${dados.contratoId}/${renovar ? "renovacao" : "reajuste"}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(renovar ? { fimNovo, fimEsperado: dados.fimAtual, reajuste } : { acao: doPrevisto ? "APLICAR" : "PERCENTUAL", ...reajuste }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d?.erro ?? `Não foi possível ${renovar ? "renovar" : "reajustar"} o contrato. Tente de novo.`, "erro"); return; }
      if (renovar) toast(`Contrato renovado até ${dataDaChave(fimNovo)}.`);
      const aplicado = renovar ? d?.reajuste?.texto : d?.texto;
      if (aplicado) toast(aplicado);
      if (d?.reajuste?.erro) toast(`Renovado, mas o reajuste não foi aplicado: ${d.reajuste.erro}`, "erro");
      onFechar();
      router.refresh();
    } catch {
      toast(`Sem conexão: o contrato não foi ${renovar ? "renovado" : "reajustado"}. Tente de novo.`, "erro");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Drawer aberto={aberto} onFechar={() => { if (!salvando) onFechar(); }} tamanho="pequena" titulo={`Renovar o contrato ${dados.numero}`}
      rodape={(
        <>
          <Button type="button" variant="secondary" onClick={onFechar} disabled={salvando}>Cancelar</Button>
          <Button type="button" variant="primary" loading={salvando} disabled={!renovar && !reajustar} onClick={confirmar} data-confirmar-renovacao>
            {renovar && reajustar ? "Renovar e reajustar" : reajustar ? "Reajustar" : "Renovar"}
          </Button>
        </>
      )}>
      <div className="divide-y divide-surface-linha" data-dialogo-renovacao>
        <section className="pb-4" data-chave-renovar>
          <ToggleSwitch label="Renovar" description={`Data de término atual: ${dataDaChave(dados.fimAtual)}`} checked={renovar} onChange={setRenovar} disabled={salvando} />
          {renovar && (
            <div className="space-y-2">
              <div className="flex items-start gap-3">
                <div className="w-28 shrink-0">
                  <label className="text-xs font-semibold text-ink" htmlFor="renovacao-meses">Por mais (meses)</label>
                  <Input id="renovacao-meses" type="number" inputMode="numeric" min={1} max={RENOVAR_MESES_MAX} data-renovar-meses
                    value={mesesDigitados ?? (meses != null ? String(meses) : "")} onChange={(e) => mudarMeses(e.target.value)} onBlur={() => setMesesDigitados(null)} />
                </div>
                <div className="flex-1 min-w-0">
                  <label className="text-xs font-semibold text-ink" htmlFor="renovacao-fim">Nova data de término</label>
                  <InputData id="renovacao-fim" value={fimNovo} onChange={(v) => { setMesesDigitados(null); setFimNovo(v); }} aria-label="Nova data de término" />
                </div>
              </div>
              {tentou && erroFim && <p className="text-xs text-atrasado-texto" data-erro-fim-novo>{erroFim}</p>}
              {numeracao && !erroFim && <p className="text-sm text-ink-muted" data-numeracao-renovacao>{textoNumeracaoNaRenovacao(numeracao, fimNovo)}</p>}
            </div>
          )}
        </section>
        {(valor || r) && (
          <section className="pt-1" data-chave-reajustar>
            <ToggleSwitch label="Reajustar" checked={reajustar} onChange={setReajustar} disabled={salvando || soComAceite || (!valor && !r?.aplicavel)}
              description={soComAceite ? "Este contrato pede o aceite do cliente: reajuste em Contratos › Reajustes." : r ? `Previsto: ${r.percentual} em ${r.competencia}` : dados.aniversarioPendente ? `Pendente: aniversário de ${dados.aniversarioPendente}, sem percentual` : undefined} />
            {reajustar && (
              <div className="space-y-3 pb-2">
                <div className="grid grid-cols-2 gap-3">
                  <FormField label="Índice">
                    <Select value={indice} disabled={salvando || dados.exigeAceite} onChange={(e) => { digitou.current = false; setTexto(""); setIndice(e.target.value); }} data-renovar-indice>
                      {Object.entries(LABELS_INDICE_REAJUSTE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </Select>
                  </FormField>
                  <FormField label="Percentual (%)" error={tentou ? erroPercentual ?? undefined : undefined}>
                    <Input value={texto} inputMode="decimal" placeholder="0,00" disabled={salvando || dados.exigeAceite}
                      onChange={(e) => { digitou.current = true; setTexto(e.target.value); }} data-renovar-percentual />
                  </FormField>
                </div>
                {dica && <p className="text-xs text-ink-muted">{dica}</p>}
                {valorNovo != null && (
                  <p className="text-sm text-ink tabular-nums" data-valor-reajustado>
                    Valor: {formatarMoeda(valor?.mensal ?? r!.valorAtual)} → <span className="font-semibold">{formatarMoeda(valorNovo)}</span>
                  </p>
                )}
                {r && !r.aplicavel && alcance?.aniversario !== r.competencia && <p className="text-xs text-ink-muted" data-reajuste-futuro>O reajuste de {r.competencia} continua previsto.</p>}
              </div>
            )}
          </section>
        )}
        <p className="pt-4 text-xs text-ink-muted" data-alcance-reajuste>
          {alcance?.cobranca ? `Vale a partir da cobrança de ${alcance.cobranca}.` : "Vale nas cobranças previstas do mês atual em diante."} O que já virou cobrança não muda.
        </p>
      </div>
    </Drawer>
  );
}
