"use client";

/**
 * FICHA DA OS, parte 3 — a seção "Prazos e etapas": o que o contrato prometeu (comparecer / resolver), o prazo
 * de execução da OS e das atividades, a justificativa do atraso e as etapas com prazo por modelo. Eram três
 * cartões do Resumo; o conteúdo e as regras são os mesmos.
 */
import { CalendarClock } from "lucide-react";
import { Card, CardTitulo } from "@/components/ui/card";
import { StatusPill, TOM_PRAZO } from "@/components/ui/status-pill";
import { OsPrazos } from "@/components/os/os-prazos";
import { AtrasoJustificado } from "@/components/os/central/atraso-justificado";
import { PrazoDeAtendimento } from "@/components/os/central/prazo-atendimento";
import { formatarDiaCivil, textoPrazo } from "@/lib/os/prazos";
import { prazoEfetivo } from "@/lib/os/prazo-execucao";
import type { CentralOs } from "@/lib/os/central";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export function PrazosOs({ os, central, onAtualizado }: {
  os: any;
  central: Pick<CentralOs, "prazoOs" | "prazosAtividades">;
  onAtualizado?: (parcial: any) => void;
}) {
  const comPrazo = (os.atividades ?? []).filter((a: any) => a.prazo && a.status !== "CANCELADA");
  return (
    <div className="space-y-5" data-prazos-os>
      {/* O que o contrato prometeu ao cliente (comparecer / resolver) — só no chamado de cliente em contrato */}
      <PrazoDeAtendimento os={os} />
      {/* O compromisso interno com a equipe: até quando a OS e as atividades terminam */}
      <Card as="section" data-cartao="prazos">
        <CardTitulo icone={CalendarClock}>Prazo de execução</CardTitulo>
        <div className="space-y-2.5 text-sm">
          <LinhaPrazo rotulo="Prazo da OS" dia={prazoEfetivo(os)} situacao={central.prazoOs} feminino />
          {comPrazo.map((a: any) => {
            const p = central.prazosAtividades.find((x) => x.id === a.id);
            return p ? <LinhaPrazo key={a.id} rotulo={a.titulo} dia={a.prazo} situacao={p} feminino /> : null;
          })}
          {!comPrazo.length && <PrimeiraVez compacto frase="Nenhuma atividade com prazo próprio." />}
          <AtrasoJustificado os={os} onAtualizado={(d) => onAtualizado?.(d)} />
        </div>
      </Card>
      {/* As etapas com prazo (por modelo) — a antiga aba "Prazos" */}
      <Card as="section" data-secao-sla data-cartao="etapas">
        <OsPrazos osId={os.id} />
      </Card>
    </div>
  );
}

function LinhaPrazo({ rotulo, dia, situacao, feminino }: { rotulo: string; dia: string | Date | null; situacao: CentralOs["prazoOs"]; feminino?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2" data-linha-prazo={situacao.situacao}>
      <span className="min-w-0 truncate text-ink">{rotulo}</span>
      <span className="shrink-0 text-xs text-ink-muted tabular-nums">{formatarDiaCivil(dia)}</span>
      <StatusPill tom={TOM_PRAZO[situacao.situacao] ?? "previsto"} tamanho="sm" className="shrink-0">{textoPrazo(situacao, feminino)}</StatusPill>
    </div>
  );
}
