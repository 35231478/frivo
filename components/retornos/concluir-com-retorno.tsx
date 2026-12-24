"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { InputData } from "@/components/ui/input-data";
import { StatusPill } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";
import { dataBR, hojeISO } from "@/lib/pmoc";
import { MSG_DATA_PASSADA, PRAZOS_RETORNO, dataDaEscolha, type PrazoRetorno, type ProximaManutencao } from "@/lib/retornos/regras";
import type { OfertaRetorno } from "@/lib/retornos/ao-concluir";

type Escolha = "nao" | PrazoRetorno | "data";
const ROTULO: Record<string, string> = { nao: "Não programar", 6: "Em 6 meses", 12: "Em 12 meses", data: "Escolher data" };
const ESCOLHAS: Escolha[] = ["nao", ...PRAZOS_RETORNO, "data"];

/**
 * RP2: o Concluir pergunta a próxima manutenção? Null = conclui direto (o servidor decide: módulo, permissão, última
 * atividade em aberto, cliente sem contrato e OS sem retorno combinado). Sem conexão também conclui direto.
 */
export async function buscarOfertaRetorno(osId: string, atividadeId: string): Promise<OfertaRetorno | null> {
  try {
    const r = await fetch(`/api/ordens/${osId}/atividades/${atividadeId}/proxima-manutencao`, { cache: "no-store" });
    if (!r.ok) return null;
    const j = await r.json();
    return j?.oferta && Array.isArray(j.oferta.equipamentos) ? j.oferta : null;
  } catch { return null; }
}

/** O aviso da conclusão: o retorno combinado ou o que impediu (a atividade concluiu de qualquer jeito) */
export function textoRetornoCombinado(d: { retornoProgramado?: { dataPrevista?: string; erro?: string } } | null): { tipo: "ok" | "erro"; texto: string } | null {
  const r = d?.retornoProgramado;
  if (!r) return null;
  if (r.dataPrevista) return { tipo: "ok", texto: `Atividade concluída. Próxima manutenção prevista para ${dataBR(r.dataPrevista)}.` };
  return { tipo: "erro", texto: r.erro ?? "Não foi possível combinar a próxima manutenção. Tente de novo." };
}

const listaEquipamentos = (nomes: string[]) => (nomes.length ? nomes.join(", ") : "sem equipamento atendido");

/**
 * "Concluir a atividade" com o campo opcional "Próxima manutenção" (rascunho aprovado em 09/12): em 6 ou 12 meses,
 * uma data, ou não programar (o padrão). É um aviso em Pendências, não uma OS.
 */
export function ModalConcluirComRetorno({ oferta, concluindo, onVoltar, onConcluir }: {
  oferta: OfertaRetorno; concluindo: boolean; onVoltar: () => void; onConcluir: (p: ProximaManutencao | null) => void;
}) {
  const hoje = hojeISO();
  const [escolha, setEscolha] = useState<Escolha>("nao");
  const [dataEscolhida, setDataEscolhida] = useState("");

  const proxima: ProximaManutencao | null =
    escolha === "nao" ? null : escolha === "data" ? (dataEscolhida ? { dataPrevista: dataEscolhida } : null) : { meses: escolha };
  const dataPrevista = proxima ? dataDaEscolha(proxima, hoje) : null;
  const passada = !!dataPrevista && dataPrevista < hoje;
  const faltaData = escolha === "data" && !dataEscolhida;
  const servico = oferta.servico ?? "Manutenção";
  const aviso = oferta.avisoDias ? `aviso ${oferta.avisoDias} dia${oferta.avisoDias === 1 ? "" : "s"} antes em Pendências` : "aviso na data em Pendências";

  return (
    <Modal aberto onFechar={onVoltar} titulo="Concluir a atividade" tamanho="md" folha>
      <div className="space-y-4" data-concluir-com-retorno>
        <div className="rounded-lg border border-surface-border bg-surface-page px-3 py-2.5">
          <p className="text-sm font-semibold text-ink">{servico}</p>
          <p className="text-xs text-ink-muted mt-0.5 break-words">
            {oferta.equipamentos.length === 1 ? "1 equipamento" : `${oferta.equipamentos.length} equipamentos`}
            {oferta.equipamentos.length ? `: ${oferta.equipamentos.join(", ")}` : ""}
          </p>
        </div>

        <div className="space-y-1.5">
          <p className="text-sm font-medium text-ink" id="rotulo-proxima-manutencao">Próxima manutenção (opcional)</p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby="rotulo-proxima-manutencao">
            {ESCOLHAS.map((o) => (
              <button key={o} type="button" role="radio" aria-checked={escolha === o} onClick={() => setEscolha(o)} data-escolha-concluir={o}
                className={cn("text-sm px-3 py-1.5 rounded-lg border transition-colors",
                  escolha === o ? "border-acento bg-acento-claro/50 text-ink font-medium" : "border-surface-border text-ink-muted hover:border-primary-200")}>
                {ROTULO[o]}
              </button>
            ))}
          </div>
          {escolha === "data" && <InputData value={dataEscolhida} onChange={setDataEscolhida} aria-label="Data da próxima manutenção" className="max-w-[12rem]" />}
        </div>

        {dataPrevista && (
          <div className="rounded-lg border border-acento/30 bg-acento-claro/40 px-3 py-2.5" data-retorno-previsto>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-ink">Retorno previsto em <span className="tabular-nums">{dataBR(dataPrevista)}</span></p>
              <StatusPill tom="previsto" tamanho="sm">Aviso, não é OS</StatusPill>
            </div>
            <p className="text-xs text-ink-muted mt-1 break-words">{servico} · {listaEquipamentos(oferta.equipamentos)} · {aviso}</p>
          </div>
        )}
        {passada && <p className="text-xs text-atrasado" role="alert">{MSG_DATA_PASSADA}</p>}

        <p className="text-xs text-ink-muted">Não entra na agenda nem na lista de OS. Dá para mudar depois na ficha do cliente.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onVoltar} disabled={concluindo}>Voltar</Button>
          <Button type="button" variant="success" onClick={() => onConcluir(proxima)} loading={concluindo} disabled={passada || faltaData} data-confirmar-concluir>
            Concluir
          </Button>
        </div>
      </div>
    </Modal>
  );
}
