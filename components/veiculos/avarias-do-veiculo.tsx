"use client";

import { useState } from "react";
import { AlertTriangle, Camera, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { PainelDoChecklist } from "@/components/veiculos/checklists-preenchidos";
import { chaveDiaBR } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";
import { haQuantosDias, manutencaoDepois, type Avaria } from "@/lib/veiculos/avarias";

/** As avarias em aberto no alto da aba Manutenções: o que é, desde quando, quem viu, a foto e o registro do conserto */
export function AvariasDoVeiculo({ avarias, manutencoes, podeRegistrar, onRegistrar }: {
  avarias: Avaria[]; manutencoes: { dataRealizacao: string; descricao: string }[]; podeRegistrar: boolean;
  onRegistrar: (descricao: string) => void;
}) {
  const [aberto, setAberto] = useState<string | null>(null);
  if (!avarias.length) return null;
  const hoje = chaveDiaBR(new Date());
  return (
    <section className="mx-5 sm:mx-6 lg:mx-8 mt-5 sm:mt-6 border border-atencao/40 bg-atencao-claro/50 rounded-card" data-avarias-veiculo aria-label="Avarias em aberto">
      <h3 className="px-4 pt-3 flex items-center gap-1.5 text-sm font-semibold text-ink">
        <AlertTriangle className="w-4 h-4 text-atencao-texto" aria-hidden /> Avarias em aberto
        <Dica texto="Item do checklist com alerta. Sai desta lista quando um checklist mais novo responder o item sem alerta." />
      </h3>
      <ul className="divide-y divide-atencao/20 px-4">
        {avarias.map((a) => {
          const desde = chaveDiaBR(new Date(a.desde)), servico = manutencaoDepois(manutencoes, desde);
          return (
            <li key={a.item} className="py-3 flex flex-col sm:flex-row sm:items-center gap-3" data-avaria={a.item}>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium text-ink">{a.item}{a.valor && `: ${a.valor}`}</p>
                <p className="text-xs text-ink-muted mt-0.5">
                  {[`${formatarData(desde)}, ${haQuantosDias(desde, hoje)}`, a.colaborador, a.observacao].filter(Boolean).join(" · ")}
                </p>
                {servico && <p className="text-xs text-ink mt-0.5" data-avaria-servico>Manutenção em {formatarData(servico.dataRealizacao)}: {servico.descricao}. Falta o próximo checklist.</p>}
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <Button type="button" variant="secondary" size="sm" onClick={() => setAberto(a.checklistId)} data-ver-avaria>
                  {a.temFoto && <Camera className="w-4 h-4" aria-hidden />} {a.temFoto ? "Ver foto" : "Ver checklist"}
                </Button>
                {podeRegistrar && !servico && (
                  <Button type="button" size="sm" onClick={() => onRegistrar(`Conserto: ${a.item}`)} data-manutencao-da-avaria><Wrench className="w-4 h-4" aria-hidden /> Registrar manutenção</Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <PainelDoChecklist aberto={aberto ? { id: aberto, modo: "ver" } : null} colaboradores={[]} podeEditar={false} onFechar={() => setAberto(null)} />
    </section>
  );
}
