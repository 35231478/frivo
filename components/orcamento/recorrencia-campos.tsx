"use client";

import { useState, type ReactNode } from "react";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { useModulos } from "@/components/providers/modulos-provider";
import { Select } from "@/components/ui/select";
import {
  MAX_REPETICAO, OPCOES_DIA_DO_MES, dataPrimeiraVenda, dataTermino, intervaloDaRepeticao, maxOcorrencias, mesesDasOcorrencias,
  ocorrenciasDosMeses, repeticaoDoIntervalo, textoVigencia, type UnidadeRepeticao,
} from "@/lib/orcamentos/recorrencia";
import { formatarData } from "@/lib/utils";

const VIGENCIAS = [6, 12, 24, 36];

export interface RecorrenciaState {
  /** De quantos em quantos meses a venda se repete */
  passo: number;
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
  const ocorrencias = ocorrenciasDosMeses(vigencia ?? 12, valor.passo);
  const termino = emData ? terminoEmData!.fim : dataTermino(valor.inicio, vigencia);
  const primeiraVenda = dataPrimeiraVenda(valor.inicio, valor.diaGeracao ? Number(valor.diaGeracao) : null);
  const mudarPasso = (passo: number) =>
    onChange({ passo, ...(personalizado && vigencia ? { meses: String(mesesDasOcorrencias(ocorrencias, passo)) } : {}) });

  return (
    <FormSection title="Configurações de recorrência">
      <FormGrid cols={3}>
        <FormField label="Repetir venda a cada" required={diaObrigatorio} name={nomes?.frequencia} valor={String(valor.passo)} dica="De quanto em quanto tempo a venda se repete, sempre pelo valor total da venda.">
          <RepetirACada passo={valor.passo} onChange={mudarPasso} />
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
              onChange({ meses: v === "PERSONALIZAR" ? String(mesesDasOcorrencias(ocorrencias, valor.passo)) : v });
            }}>
            {VIGENCIAS.map((m) => <option key={m} value={m}>Após {m} meses</option>)}
            <option value="PERSONALIZAR">Personalizar…</option>
            {terminoEmData && <option value="DATA">Em uma data</option>}
            <option value="">Indeterminado</option>
          </Select>
        </FormField>
        {personalizado && !emData && (
          <FormField label="Após quantas ocorrências" required dica={`Quantas vendas o contrato gera, de 1 a ${maxOcorrencias(valor.passo)} nesta frequência.`}>
            <Input type="number" inputMode="numeric" min="1" max={maxOcorrencias(valor.passo)} value={vigencia ? String(ocorrencias) : ""} data-ocorrencias
              onChange={(e) => onChange({ meses: e.target.value ? String(mesesDasOcorrencias(Number(e.target.value), valor.passo)) : "" })}
              onBlur={() => { if (!vigencia) onChange({ meses: String(mesesDasOcorrencias(12, valor.passo)) }); }} />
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

/**
 * "Repetir visitas a cada": a mesma frequência da cobrança (o padrão) ou outra, só das visitas. Vai para o plano de manutenção
 * criado a partir do contrato; o plano que já existe muda no cronograma dele.
 */
export function FrequenciaDasVisitas({ valor, passoCobranca, onChange, nome, planoCriado = false }: {
  /** Meses entre as visitas; null = igual à cobrança */
  valor: number | null; passoCobranca: number; onChange: (meses: number | null) => void; nome?: string;
  /** O contrato já salvo pode ter plano: a ajuda diz onde mudar o dele */
  planoCriado?: boolean;
}) {
  // Sem o módulo PMOC não há plano que use a frequência; o que já está gravado continua à vista
  if (!useModulos().tem("pmoc") && valor === null) return null;
  return (
    <FormField label="Repetir visitas a cada" name={nome} valor={String(valor ?? "")}
      dica={`De quanto em quanto tempo o plano de manutenção prevê a visita. Não muda a cobrança.${planoCriado ? " O plano já criado muda no cronograma dele." : ""}`}>
      <div className="space-y-2">
        <Select value={valor === null ? "IGUAL" : "OUTRA"} aria-label="Frequência das visitas" data-frequencia-visitas
          onChange={(e) => onChange(e.target.value === "IGUAL" ? null : passoCobranca)}>
          <option value="IGUAL">Igual à cobrança</option>
          <option value="OUTRA">Outra frequência</option>
        </Select>
        {valor !== null && <RepetirACada passo={valor} onChange={onChange} rotulo="Repetir visitas a cada" dado="visitas" />}
      </div>
    </FormField>
  );
}

/**
 * "Repetir a cada" [número] [meses ou anos], como no Conta Azul: qualquer intervalo de 1 a 60 meses ou de 1 a 5 anos. O que
 * a pessoa digita fica no campo até valer; ao sair com um número fora do limite, vale o limite (vazio volta ao anterior).
 * Trocar para anos mantém o número (2 meses, 2 anos); o que não cabe em anos se converte (18 meses, 2 anos).
 */
function RepetirACada({ passo, onChange, rotulo = "Repetir a cada", dado = "repetir" }: { passo: number; onChange: (passo: number) => void; rotulo?: string; dado?: string }) {
  const [unidade, setUnidade] = useState<UnidadeRepeticao>(() => repeticaoDoIntervalo(passo).unidade);
  const [digitado, setDigitado] = useState<string | null>(null);
  const naUnidade: UnidadeRepeticao = passo % 12 === 0 ? unidade : "MES";
  const quantidade = naUnidade === "ANO" ? passo / 12 : passo;
  const max = MAX_REPETICAO[naUnidade];
  const aplicar = (q: number, u: UnidadeRepeticao) => { const n = intervaloDaRepeticao(q, u); if (n && n !== passo) onChange(n); };
  return (
    <div className="flex gap-2">
      <Input type="number" inputMode="numeric" min="1" max={max} value={digitado ?? String(quantidade)} className="w-20" aria-label={`${rotulo}: quantidade`} {...{ [`data-${dado}-quantidade`]: "" }}
        onChange={(e) => { setDigitado(e.target.value); aplicar(Number(e.target.value), naUnidade); }}
        onBlur={() => { if (digitado) aplicar(Math.min(max, Math.max(1, Math.trunc(Number(digitado)) || quantidade)), naUnidade); setDigitado(null); }} />
      <Select value={naUnidade} className="flex-1" aria-label={`${rotulo}: unidade`} {...{ [`data-${dado}-a-cada`]: passo }}
        onChange={(e) => { const u = e.target.value as UnidadeRepeticao; setUnidade(u); setDigitado(null); aplicar(quantidade <= MAX_REPETICAO[u] ? quantidade : Math.round(passo / 12), u); }}>
        <option value="MES">{quantidade > 1 ? "meses" : "mês"}</option>
        <option value="ANO">{quantidade > 1 ? "anos" : "ano"}</option>
      </Select>
    </div>
  );
}
