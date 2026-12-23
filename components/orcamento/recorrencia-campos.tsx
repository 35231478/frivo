"use client";

import { useState, type ReactNode } from "react";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import {
  OPCOES_DIA_DO_MES, UNIDADES_REPETICAO, dataPrimeiraVenda, dataTermino, frequenciaDaRepeticao, maxOcorrencias, mesesDasOcorrencias,
  ocorrenciasDosMeses, repeticaoDaFrequencia, textoVigencia, type UnidadeRepeticao,
} from "@/lib/orcamentos/recorrencia";
import { formatarData } from "@/lib/utils";

const VIGENCIAS = [6, 12, 24, 36];

export interface RecorrenciaState {
  /** A periodicidade do contrato (MENSAL…ANUAL) */
  frequencia: string;
  /** AAAA-MM-DD */
  inicio: string;
  /** Dia da geração das vendas (1 a 31; 31 = último dia do mês) */
  diaGeracao: string;
  /** Vigência em meses; vazio = indeterminado (ou a data de `fim`, quando `terminoEmData`) */
  meses: string;
}

/** Um valor que a tela calcula e a pessoa só lê */
export function Calculado({ valor, dado }: { valor: string; dado: string }) {
  return (
    <div className="flex min-h-10 items-center rounded-lg border border-surface-border bg-surface-alt/60 px-3 text-sm font-medium text-ink" {...{ [`data-${dado}`]: "" }}>{valor}</div>
  );
}

/**
 * "Configurações de recorrência" (como no Conta Azul), um bloco só para a venda recorrente e para o contrato: repetir a
 * cada (número e unidade), início, dia da geração, primeira venda, término (período ou indeterminado) e vigência.
 */
export function RecorrenciaCampos({ valor, onChange, terminoEmData, inicioTravado, diaObrigatorio = false, vazioDoDia = "Selecione...", nomes, children }: {
  valor: RecorrenciaState;
  onChange: (patch: Partial<RecorrenciaState>) => void;
  /** O contrato aceita também a data exata de término (o gravado fora dos períodos prontos abre nela) */
  terminoEmData?: { ativo: boolean; fim: string; onAtivar: (ativo: boolean) => void; onFim: (v: string) => void };
  /** Por que a data de início não muda mais (o contrato salvo) */
  inicioTravado?: string;
  diaObrigatorio?: boolean;
  vazioDoDia?: string;
  /** Os nomes dos campos no formulário (para o erro cair no campo) */
  nomes?: { frequencia?: string; inicio?: string; diaGeracao?: string; fim?: string };
  /** Campos a mais na mesma grade */
  children?: ReactNode;
}) {
  const vigencia = valor.meses ? Number(valor.meses) : null;
  const emData = !!terminoEmData?.ativo;
  // Vigência fora das opções prontas (18 meses, por exemplo): Término em "Personalizar…", em número de ocorrências
  const [personalizado, setPersonalizado] = useState(() => !emData && !!vigencia && !VIGENCIAS.includes(vigencia));
  const ocorrencias = ocorrenciasDosMeses(vigencia ?? 12, valor.frequencia);
  const termino = emData ? terminoEmData!.fim : dataTermino(valor.inicio, vigencia);
  const primeiraVenda = dataPrimeiraVenda(valor.inicio, valor.diaGeracao ? Number(valor.diaGeracao) : null);
  const { quantidade, unidade } = repeticaoDaFrequencia(valor.frequencia);
  const mudarFrequencia = (q: number, u: UnidadeRepeticao) => {
    const frequencia = frequenciaDaRepeticao(q, u);
    onChange({ frequencia, ...(personalizado && vigencia ? { meses: String(mesesDasOcorrencias(ocorrencias, frequencia)) } : {}) });
  };

  return (
    <FormSection title="Configurações de recorrência">
      <FormGrid cols={3}>
        <FormField label="Repetir venda a cada" required={diaObrigatorio} name={nomes?.frequencia} valor={valor.frequencia} dica="De quanto em quanto tempo a venda se repete, sempre pelo valor total da venda.">
          <div className="flex gap-2">
            <Select value={String(quantidade)} onChange={(e) => mudarFrequencia(Number(e.target.value), unidade)} className="w-20" aria-label="Repetir a cada: quantidade" data-repetir-quantidade>
              {UNIDADES_REPETICAO[unidade].map((q) => <option key={q} value={q}>{q}</option>)}
            </Select>
            <Select value={unidade} onChange={(e) => mudarFrequencia(1, e.target.value as UnidadeRepeticao)} className="flex-1" aria-label="Repetir a cada: unidade" data-repetir-a-cada={valor.frequencia}>
              <option value="MES">{quantidade > 1 ? "meses" : "mês"}</option>
              <option value="ANO">ano</option>
            </Select>
          </div>
        </FormField>
        <FormField label="Data de início" required={diaObrigatorio} name={nomes?.inicio} valor={valor.inicio} dica={inicioTravado}>
          {inicioTravado
            ? <Calculado valor={valor.inicio ? formatarData(valor.inicio) : "—"} dado="inicio-travado" />
            : <InputData value={valor.inicio} onChange={(v) => onChange({ inicio: v })} aria-label="Data de início" />}
        </FormField>
        <FormField label="Dia da geração das vendas" required={diaObrigatorio} name={nomes?.diaGeracao} valor={valor.diaGeracao} dica="Dia do mês em que a venda do período é gerada, de 1 a 30 ou o último dia do mês. A geração sozinha no dia se liga no Envio automático do contrato.">
          <Select value={valor.diaGeracao} onChange={(e) => onChange({ diaGeracao: e.target.value })} placeholder={vazioDoDia} data-dia-geracao>
            {OPCOES_DIA_DO_MES.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
          </Select>
        </FormField>
        <FormField label="Data da primeira venda" hint="Calculada" dica="O dia da geração no mês do início. Se esse dia já passou quando o contrato começa, a primeira venda sai no próprio dia do início.">
          <Calculado valor={primeiraVenda ? formatarData(primeiraVenda) : "—"} dado="primeira-venda" />
        </FormField>
        <FormField label="Término" dica={`Em quantos meses o contrato termina. Personalizar: após o número de ocorrências informado.${terminoEmData ? " Em uma data: no dia escolhido." : ""} Indeterminado: sem data de término.`}>
          <Select value={emData ? "DATA" : personalizado ? "PERSONALIZAR" : valor.meses} data-termino
            onChange={(e) => {
              const v = e.target.value;
              setPersonalizado(v === "PERSONALIZAR");
              if (v === "DATA") { terminoEmData?.onFim(termino ?? ""); terminoEmData?.onAtivar(true); return; }
              if (emData) terminoEmData?.onAtivar(false);
              onChange({ meses: v === "PERSONALIZAR" ? String(mesesDasOcorrencias(ocorrencias, valor.frequencia)) : v });
            }}>
            {VIGENCIAS.map((m) => <option key={m} value={m}>Após {m} meses</option>)}
            <option value="PERSONALIZAR">Personalizar…</option>
            {terminoEmData && <option value="DATA">Em uma data</option>}
            <option value="">Indeterminado</option>
          </Select>
        </FormField>
        {personalizado && !emData && (
          <FormField label="Após quantas ocorrências" required dica={`Quantas vendas o contrato gera, de 1 a ${maxOcorrencias(valor.frequencia)} nesta frequência.`}>
            <Input type="number" inputMode="numeric" min="1" max={maxOcorrencias(valor.frequencia)} value={vigencia ? String(ocorrencias) : ""} data-ocorrencias
              onChange={(e) => onChange({ meses: e.target.value ? String(mesesDasOcorrencias(Number(e.target.value), valor.frequencia)) : "" })}
              onBlur={() => { if (!vigencia) onChange({ meses: String(mesesDasOcorrencias(12, valor.frequencia)) }); }} />
          </FormField>
        )}
        <FormField label="Data de término" hint={emData ? undefined : <>Vigência total: <span data-vigencia-total>{textoVigencia(vigencia)}</span></>} name={nomes?.fim} valor={termino ?? ""}>
          {emData
            ? <InputData value={terminoEmData!.fim} onChange={terminoEmData!.onFim} aria-label="Data de término" />
            : <Calculado valor={termino ? formatarData(termino) : vigencia ? "—" : "Sem término"} dado="data-termino" />}
        </FormField>
        {children}
      </FormGrid>
    </FormSection>
  );
}
