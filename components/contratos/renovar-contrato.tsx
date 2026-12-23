"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { InputData } from "@/components/ui/input-data";
import { Input } from "@/components/ui/input";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { formatarMoeda, cn } from "@/lib/utils";
import { limparAcaoDaUrl } from "@/lib/contratos/acoes-linha";
import { RENOVAR_MESES_MAX, dataDaChave, erroDoFimNovo, fimMaisMeses, mesesAteOFimNovo, numeracaoNaRenovacao, textoNumeracaoNaRenovacao } from "@/lib/contratos/renovacao";

/** O reajuste que a renovação mostra: o que já chegou (pode ir junto) ou o próximo (só informação) */
export interface ReajusteDaRenovacao {
  aplicavel: boolean; ano: number; competencia: string; percentual: string; valorAtual: number; valorNovo: number;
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
  /** A faixa da ficha: vencido, vencendo nos dias da empresa ou nada */
  situacao: "vencido" | "vencendo" | null;
  /** Dias até o fim (negativo = vencido há tantos dias) */
  dias: number;
  reajuste: ReajusteDaRenovacao | null;
}

/**
 * Proposta 5.4: RENOVAR o contrato (nunca automático). O botão fica nas ações da ficha; a faixa aparece quando o fim da
 * vigência está nos dias de aviso da empresa (ou já passou). O diálogo pede o fim novo e, se o aniversário do reajuste
 * já chegou, oferece aplicá-lo junto. Só aparece para quem tem Contratos › Editar (a rota confere de novo).
 */
export function RenovarContrato({ dados, variante, abrirAoCarregar = false }: {
  dados: DadosRenovacao; variante: "botao" | "faixa";
  /** Frente F, item 4: o "Renovar" da linha da lista abre a ficha com o diálogo já aberto (`?acao=renovar`) */
  abrirAoCarregar?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const abrir = () => setAberto(true);
  useEffect(() => {
    if (!abrirAoCarregar) return;
    setAberto(true);
    limparAcaoDaUrl();
  }, [abrirAoCarregar]);

  const dialogo = <DialogoRenovacao dados={dados} aberto={aberto} onFechar={() => setAberto(false)} />;

  if (variante === "botao") {
    return (
      <>
        <Button type="button" variant="primary" className="min-h-[44px]" onClick={abrir} data-renovar-contrato>
          <RefreshCw className="w-4 h-4" aria-hidden /> Renovar contrato
        </Button>
        {dialogo}
      </>
    );
  }
  if (!dados.situacao) return null;
  const vencido = dados.situacao === "vencido";
  const n = Math.abs(dados.dias);
  const quando = vencido
    ? `Vigência terminou em ${dataDaChave(dados.fimAtual)} (há ${n} ${n === 1 ? "dia" : "dias"}).`
    : dados.dias === 0 ? `Vigência termina hoje (${dataDaChave(dados.fimAtual)}).`
    : `Vigência termina em ${dataDaChave(dados.fimAtual)} (em ${n} ${n === 1 ? "dia" : "dias"}).`;
  return (
    <div
      className={cn("rounded-card border px-4 py-3 flex flex-wrap items-center gap-3", vencido ? "bg-atrasado-claro border-atrasado/20" : "bg-atencao-claro border-atencao/20")}
      data-faixa-renovacao={dados.situacao}
    >
      <CalendarClock className={cn("w-5 h-5 shrink-0", vencido ? "text-atrasado-texto" : "text-atencao-texto")} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-semibold", vencido ? "text-atrasado-texto" : "text-atencao-texto")}>{quando}</p>
        <p className="text-xs text-ink-muted">A renovação não é automática: renove ou mude a situação do contrato.</p>
      </div>
      <Button type="button" variant="primary" className="min-h-[44px]" onClick={abrir} data-renovar-faixa>
        <RefreshCw className="w-4 h-4" aria-hidden /> Renovar contrato
      </Button>
      {dialogo}
    </div>
  );
}

function DialogoRenovacao({ dados, aberto, onFechar }: { dados: DadosRenovacao; aberto: boolean; onFechar: () => void }) {
  const router = useRouter();
  const [fimNovo, setFimNovo] = useState(dados.fimSugerido);
  const [aplicar, setAplicar] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const erro = erroDoFimNovo(dados.fimAtual, fimNovo);
  const r = dados.reajuste;
  // D3 (como no CA): "por mais N meses" leva ao fim novo; a data também pode ser escolhida (aí o N some se não fechar)
  const meses = mesesAteOFimNovo(dados.fimAtual, fimNovo);
  const [mesesDigitados, setMesesDigitados] = useState<string | null>(null);
  const mudarMeses = (t: string) => {
    setMesesDigitados(t);
    const n = Number(t);
    if (Number.isInteger(n) && n >= 1 && n <= RENOVAR_MESES_MAX) setFimNovo(fimMaisMeses(dados.fimAtual, n));
  };
  const numeracao = dados.inicio ? numeracaoNaRenovacao({ inicio: dados.inicio, fimAtual: dados.fimAtual, fimNovo, periodicidade: dados.periodicidade }) : null;

  async function renovar() {
    setTentou(true);
    if (erro) return;
    setSalvando(true);
    try {
      const res = await fetch(`/api/contratos/${dados.contratoId}/renovacao`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fimNovo, fimEsperado: dados.fimAtual,
          reajuste: r?.aplicavel && aplicar ? { ano: r.ano, valorEsperado: r.valorAtual } : null,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d?.erro ?? "Não foi possível renovar o contrato. Tente de novo.", "erro"); return; }
      toast(`Contrato renovado até ${dataDaChave(fimNovo)}.`);
      if (d?.reajuste?.texto) toast(d.reajuste.texto);
      if (d?.reajuste?.erro) toast(`Renovado, mas o reajuste não foi aplicado: ${d.reajuste.erro}`, "erro");
      onFechar();
      router.refresh();
    } catch {
      toast("Sem conexão: o contrato não foi renovado. Tente de novo.", "erro");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal aberto={aberto} onFechar={() => { if (!salvando) onFechar(); }} tamanho="sm" titulo={`Renovar o contrato ${dados.numero}`}>
      <div className="space-y-4" data-dialogo-renovacao>
        <p className="text-sm text-ink-muted">Data de término atual: <span className="font-medium text-ink">{dataDaChave(dados.fimAtual)}</span></p>
        <div>
          <div className="flex items-end gap-3">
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
          {tentou && erro && <p className="text-xs text-atrasado-texto mt-1" data-erro-fim-novo>{erro}</p>}
        </div>
        {r?.aplicavel && (
          <ToggleSwitch
            checked={aplicar} onChange={setAplicar}
            label={`Aplicar o reajuste de ${r.percentual} (${r.competencia})`}
            description={`${formatarMoeda(r.valorAtual)} → ${formatarMoeda(r.valorNovo)} a partir do mês atual`}
          />
        )}
        {r && !r.aplicavel && (
          <p className="text-sm text-ink-muted" data-reajuste-futuro>
            Próximo reajuste: {r.competencia} · {formatarMoeda(r.valorAtual)} → {formatarMoeda(r.valorNovo)}, em Contratos › Reajustes
          </p>
        )}
        {numeracao && !erro && (
          <p className="text-sm text-ink" data-numeracao-renovacao>{textoNumeracaoNaRenovacao(numeracao, fimNovo)}</p>
        )}
        <p className="text-xs text-ink-muted">As cobranças previstas acompanham a vigência nova. O histórico do contrato guarda a renovação.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar} disabled={salvando}>Cancelar</Button>
          <Button type="button" variant="primary" loading={salvando} onClick={renovar} data-confirmar-renovacao>Renovar</Button>
        </div>
      </div>
    </Modal>
  );
}
