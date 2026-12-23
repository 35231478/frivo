"use client";

import type { ReactNode } from "react";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { InputHora } from "@/components/ui/input-hora";

/**
 * O bloco "Agendamento" das gavetas: dia + hora lado a lado, num quadro com legenda. É o MESMO da gaveta
 * "Editar OS" do Calendário (components/os/central/editar-os.tsx) e do aceite da solicitação na gaveta de
 * Solicitações (Portal rodada 2, PR D): um jeito só de escolher quando o atendimento acontece.
 *  - `nomeDia`/`nomeHora`: o nome do campo para o ERRO NO CAMPO (o erro do servidor cai no campo certo);
 *  - `abaixoDaHora`: um atalho embaixo da hora (ex.: "Usar 09:00", a sugestão da gaveta Editar OS);
 *  - `obrigatorio`: marca os dois campos com asterisco (o aceite exige dia e hora).
 */
export function CamposAgendamento({
  legenda, rotuloDia, rotuloHora, dia, hora, onDia, onHora, desabilitado, abaixoDoDia, dicaDia, dicaHora, placeholderHora,
  nomeDia, nomeHora, obrigatorio, abaixoDaHora, atributos,
}: {
  legenda: string;
  rotuloDia: string;
  rotuloHora: string;
  dia: string;
  hora: string;
  onDia: (v: string) => void;
  onHora: (v: string) => void;
  desabilitado?: boolean;
  dicaDia?: string;
  dicaHora?: string;
  placeholderHora?: string;
  nomeDia: string;
  nomeHora: string;
  obrigatorio?: boolean;
  abaixoDaHora?: ReactNode;
  abaixoDoDia?: ReactNode;
  atributos?: Record<string, string | undefined>;
}) {
  return (
    <fieldset className="rounded-lg border border-surface-border bg-surface-alt/40 p-3" {...atributos} data-agenda-os>
      <legend className="px-1 text-xs font-semibold text-ink-muted uppercase tracking-wider">{legenda}</legend>
      <FormGrid>
        <div data-dia-os>
          <FormField label={rotuloDia} name={nomeDia} valor={dia} dica={dicaDia} required={obrigatorio}>
            <InputData aria-label={rotuloDia} value={dia} onChange={onDia} disabled={desabilitado} />
          </FormField>
          {abaixoDoDia}
        </div>
        <div data-hora-os>
          <FormField label={rotuloHora} name={nomeHora} valor={hora} dica={dicaHora} required={obrigatorio}>
            <InputHora aria-label={rotuloHora} value={hora} onChange={onHora} disabled={desabilitado} placeholder={placeholderHora} />
          </FormField>
          {abaixoDaHora}
        </div>
      </FormGrid>
    </fieldset>
  );
}
