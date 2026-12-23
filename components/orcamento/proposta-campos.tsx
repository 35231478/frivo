"use client";

import { Input } from "@/components/ui/input";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { Select } from "@/components/ui/select";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import {
  FREQUENCIAS_RECORRENCIA, LABELS_PERIODICIDADE, LABELS_PERFIL_FATURAMENTO,
  VARIAVEIS_TERMO, formatarData, formatarMoeda,
} from "@/lib/utils";
import { FileText, Wrench, Clock } from "lucide-react";
import { InputData } from "@/components/ui/input-data";
import { CampoArt } from "@/components/arts/campo-art";
import { EquipamentosCobertos, type EquipamentoDaProposta, type LocalDaProposta } from "@/components/orcamento/equipamentos-cobertos";
import { useState } from "react";
import { useModulos } from "@/components/providers/modulos-provider";
import { rotuloRt } from "@/lib/rt/registro";
import { OPCOES_DIA_DO_MES, dataPrimeiraVenda, dataTermino, textoVigencia, maxOcorrencias, mesesDasOcorrencias, ocorrenciasDosMeses } from "@/lib/orcamentos/recorrencia";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export interface PropostaState {
  valorMensal: string;
  frequenciaContrato: string;
  diaExecucao: string;
  dataInicioContrato: string;
  vigenciaMeses: string;
  condicaoPagamento: string;
  diaFaturamento: string;
  /** Vencer sempre no dia (vazio = no dia da geração) */
  diaVencimentoContrato: string;
  perfilFaturamento: string;
  exigePcAntesNf: boolean;
  responsavelTecnicoId: string;
  artNumero: string;
  /** Anotações 01/12 (D): a ART do cadastro único (o campo mora no bloco "Responsável técnico" do formulário) */
  artId: string;
  termoReferencia: string;
  visitasPorPeriodo: string;
  equipamentosCobertos: string[];
  prazoEmergencial: string;
  prazoNormal: string;
  horarioAtendimento: string;
}

export const PROPOSTA_VAZIA: PropostaState = {
  valorMensal: "", frequenciaContrato: "MENSAL", diaExecucao: "", dataInicioContrato: "",
  vigenciaMeses: "12", condicaoPagamento: "", diaFaturamento: "", diaVencimentoContrato: "", perfilFaturamento: "",
  exigePcAntesNf: false, responsavelTecnicoId: "", artNumero: "", artId: "", termoReferencia: "",
  visitasPorPeriodo: "", equipamentosCobertos: [], prazoEmergencial: "", prazoNormal: "",
  horarioAtendimento: "",
};

interface PropostaCamposProps {
  proposta: PropostaState;
  onChange: (patch: Partial<PropostaState>) => void;
  tecnicos: { id: string; nome: string; crea?: string | null; formacao?: string | null; ativo?: boolean }[];
  termoTemplates: { id: string; nome: string; conteudo: string; ativo?: boolean }[];
  equipamentos: EquipamentoDaProposta[];
  /** O cliente e os locais dele: o levantamento dos equipamentos e a ART saem daqui */
  clienteId?: string;
  locais?: LocalDaProposta[];
  onCadastrados?: (ids: string[]) => void;
  /** O total dos serviços e produtos da tabela, para não digitar o valor de novo */
  totalItens?: number;
}

const VIGENCIAS = [6, 12, 24, 36];
/** "Repetir venda a cada" (como no CA): a periodicidade do contrato */
const REPETIR_A_CADA: Record<string, string> = { MENSAL: "1 mês", BIMESTRAL: "2 meses", TRIMESTRAL: "3 meses", SEMESTRAL: "6 meses", ANUAL: "1 ano" };

export function PropostaCampos({ proposta, onChange, tecnicos, termoTemplates, equipamentos, clienteId = "", locais = [], onCadastrados, totalItens = 0 }: PropostaCamposProps) {
  const temEquipamentos = useModulos().tem("equipamentos");
  // Termos de referência saiu de Configurações (Edione, 07/12): o bloco só aparece na proposta antiga que já tem termo.
  // Fica aberto enquanto a tela estiver montada, mesmo se o texto for apagado durante a edição.
  const [mostrarTermo] = useState(() => !!proposta.termoReferencia?.trim());
  const vigencia = proposta.vigenciaMeses ? Number(proposta.vigenciaMeses) : null;
  // Vigência fora das opções prontas (18 meses, por exemplo): Término em "Personalizar…", em número de ocorrências
  const [personalizado, setPersonalizado] = useState(() => !!vigencia && !VIGENCIAS.includes(vigencia));
  const ocorrencias = ocorrenciasDosMeses(vigencia ?? 12, proposta.frequenciaContrato);
  const termino = dataTermino(proposta.dataInicioContrato, vigencia);
  const primeiraVenda = dataPrimeiraVenda(proposta.dataInicioContrato, proposta.diaFaturamento ? Number(proposta.diaFaturamento) : null);
  const Calculado = ({ valor, attr }: { valor: string; attr: string }) => (
    <div className="flex h-10 items-center rounded-lg border border-surface-border bg-surface-alt/60 px-3 text-sm font-medium text-ink" {...{ [attr]: "" }}>{valor}</div>
  );

  function aplicarTemplate(id: string) {
    const t = termoTemplates.find((x) => x.id === id);
    if (t) onChange({ termoReferencia: t.conteudo });
  }

  function inserirVariavel(v: string) {
    onChange({ termoReferencia: `${proposta.termoReferencia}${proposta.termoReferencia && !proposta.termoReferencia.endsWith(" ") ? " " : ""}${v}` });
  }

  return (
    <div className="space-y-6">
      {/* Configurações de recorrência (22/12, como no Conta Azul): a venda recorrente é o contrato; estes campos vão para ele */}
      <div className="card-padded" data-recorrencia>
        <FormSection title="Configurações de recorrência">
          <FormGrid cols={3}>
            <FormField label="Repetir venda a cada" dica="De quanto em quanto tempo a venda se repete. No contrato, é o Repetir a cada.">
              <Select value={proposta.frequenciaContrato} onChange={(e) => onChange({ frequenciaContrato: e.target.value, ...(personalizado && vigencia ? { vigenciaMeses: String(mesesDasOcorrencias(ocorrencias, e.target.value)) } : {}) })} data-repetir-a-cada>
                {FREQUENCIAS_RECORRENCIA.map((f) => (
                  <option key={f} value={f}>{REPETIR_A_CADA[f] ?? LABELS_PERIODICIDADE[f]}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Data de início">
              <InputData value={proposta.dataInicioContrato}
                onChange={(v) => onChange({ dataInicioContrato: v })} />
            </FormField>
            <FormField label="Dia da geração das vendas" dica="Dia do mês em que a venda do período é gerada, de 1 a 30 ou o último dia do mês. A geração sozinha no dia se liga no contrato.">
              <Select value={proposta.diaFaturamento} onChange={(e) => onChange({ diaFaturamento: e.target.value })} placeholder="Selecione..." data-dia-geracao>
                {OPCOES_DIA_DO_MES.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
              </Select>
            </FormField>
            <FormField label="Data da primeira venda" hint="Calculada" dica="O dia da geração no mês do início. Se esse dia já passou quando o contrato começa, a primeira venda sai no próprio dia do início.">
              <Calculado valor={primeiraVenda ? formatarData(primeiraVenda) : "—"} attr="data-primeira-venda" />
            </FormField>
            <FormField label="Término" dica="Em quantos meses o contrato termina. Personalizar: após o número de ocorrências informado. Indeterminado: sem data de término.">
              <Select value={personalizado ? "PERSONALIZAR" : proposta.vigenciaMeses} data-termino
                onChange={(e) => {
                  const v = e.target.value;
                  setPersonalizado(v === "PERSONALIZAR");
                  onChange({ vigenciaMeses: v === "PERSONALIZAR" ? String(mesesDasOcorrencias(ocorrencias, proposta.frequenciaContrato)) : v });
                }}>
                {VIGENCIAS.map((m) => <option key={m} value={m}>Após {m} meses</option>)}
                <option value="PERSONALIZAR">Personalizar…</option>
                <option value="">Indeterminado</option>
              </Select>
            </FormField>
            {personalizado && (
              <FormField label="Após quantas ocorrências" required dica={`Quantas vendas o contrato gera, de 1 a ${maxOcorrencias(proposta.frequenciaContrato)} nesta frequência.`}>
                <Input type="number" inputMode="numeric" min="1" max={maxOcorrencias(proposta.frequenciaContrato)} value={vigencia ? String(ocorrencias) : ""} data-ocorrencias
                  onChange={(e) => onChange({ vigenciaMeses: e.target.value ? String(mesesDasOcorrencias(Number(e.target.value), proposta.frequenciaContrato)) : "" })}
                  onBlur={() => { if (!vigencia) onChange({ vigenciaMeses: String(mesesDasOcorrencias(12, proposta.frequenciaContrato)) }); }} />
              </FormField>
            )}
            <FormField label="Data de término" hint="Calculada">
              <Calculado valor={termino ? formatarData(termino) : vigencia ? "—" : "Sem término"} attr="data-data-termino" />
            </FormField>
            <FormField label="Vigência total" hint="Calculada">
              <Calculado valor={textoVigencia(vigencia)} attr="data-vigencia-total" />
            </FormField>
            <FormField label="Vencer sempre no dia" dica="O dia do vencimento de cada venda. Em branco, vence no dia da geração.">
              <Select value={proposta.diaVencimentoContrato} onChange={(e) => onChange({ diaVencimentoContrato: e.target.value })} placeholder="No dia da geração" data-vencer-no-dia>
                {OPCOES_DIA_DO_MES.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
              </Select>
            </FormField>
          </FormGrid>
          <p className="text-xs text-ink-muted" data-envio-no-contrato>
            A geração e o envio automáticos ficam no contrato, em Faturamento automático, desligados por padrão.
          </p>
        </FormSection>
      </div>

      {/* Dados do contrato proposto */}
      <div className="card-padded">
        <FormSection title="Dados do contrato proposto">
          <FormGrid cols={3}>
            <FormField label="Valor mensal (R$)" required name="valorMensal">
              <InputDinheiro semPrefixo className="text-left" valor={proposta.valorMensal === "" ? null : Number(proposta.valorMensal)}
                onChange={(v) => onChange({ valorMensal: v == null ? "" : String(v) })} />
              {totalItens > 0 && Number(proposta.valorMensal || 0) !== totalItens && (
                <button type="button" className="mt-1 text-xs font-medium text-primary-600 hover:underline" onClick={() => onChange({ valorMensal: totalItens.toFixed(2) })} data-usar-total-itens>
                  Usar o total dos itens: {formatarMoeda(totalItens)}
                </button>
              )}
            </FormField>
            <FormField label="Dia de execução" dica="Dia do mês previsto para a visita.">
              <Input type="number" min="1" max="31" value={proposta.diaExecucao}
                onChange={(e) => onChange({ diaExecucao: e.target.value })} placeholder="Ex.: 5" />
            </FormField>
            <FormField label="Condição de pagamento" dica="Exemplos: 30 dias após a medição; todo dia 05.">
              <Input value={proposta.condicaoPagamento}
                onChange={(e) => onChange({ condicaoPagamento: e.target.value })} placeholder="Ex.: todo dia 05" />
            </FormField>
            <FormField label="Perfil de faturamento">
              <Select value={proposta.perfilFaturamento} onChange={(e) => onChange({ perfilFaturamento: e.target.value })} placeholder="Selecione...">
                {Object.entries(LABELS_PERFIL_FATURAMENTO).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Responsável técnico">
              <Select value={proposta.responsavelTecnicoId} onChange={(e) => onChange({ responsavelTecnicoId: e.target.value })} placeholder="Selecione...">
                {tecnicos.map((t) => (
                  <option key={t.id} value={t.id}>{rotuloRt(t)}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="ART" dica="Do cadastro de ARTs do cliente. Vai para o contrato e para os planos de manutenção. Pode ficar em branco e entrar uma vez só na hora de publicar os planos.">
              <div data-art-proposta>
                <CampoArt clienteId={clienteId || null} artId={proposta.artId || null} numeroLegado={proposta.artNumero}
                  onChange={(id, numero) => onChange({ artId: id ?? "", artNumero: numero ?? "" })} />
              </div>
            </FormField>
          </FormGrid>
          <label className="flex items-center gap-2 text-sm text-ink cursor-pointer mt-2">
            <input type="checkbox" checked={proposta.exigePcAntesNf}
              onChange={(e) => onChange({ exigePcAntesNf: e.target.checked })}
              className="w-4 h-4 rounded border-surface-border text-primary-600 focus:ring-primary-500" />
            Exige pedido de compra (PC) antes da emissão da NF
          </label>
        </FormSection>
      </div>

      {/* Termo de referência: só na proposta antiga que já tem */}
      {mostrarTermo && <div className="card-padded" data-termo-referencia>
        <FormSection title="Termo de referência">
          <FormField label="Carregar de um template">
            {/* Ação de carregar (copia o texto): sempre escolha nova, só termos ativos */}
            <SeletorCadastro entidade="termos-referencia" itens={termoTemplates} valor="" onChange={(v) => { if (v) aplicarTemplate(v); }} placeholder="Selecione um template..." />
          </FormField>
          <div className="flex flex-wrap gap-1.5">
            {VARIAVEIS_TERMO.map((v) => (
              <button key={v} type="button" onClick={() => inserirVariavel(v)}
                className="inline-flex items-center gap-1 text-[11px] font-mono bg-primary-50 text-primary-700 border border-primary-100 rounded px-2 py-1 hover:bg-primary-100 transition-colors">
                <FileText className="w-3 h-3" /> {v}
              </button>
            ))}
          </div>
          <FormField label="Conteúdo do termo">
            <Textarea value={proposta.termoReferencia} onChange={(e) => onChange({ termoReferencia: e.target.value })} rows={10}
              placeholder="Ex.: A CONTRATADA prestará serviços de manutenção preventiva para {{cliente_nome}}, no valor mensal de {{valor_mensal}}..." />
          </FormField>
        </FormSection>
      </div>}

      {/* Escopo */}
      <div className="card-padded">
        <FormSection title="Escopo dos serviços">
          <div className="flex items-center gap-2 text-xs text-ink-muted mb-1">
            <Wrench className="w-3.5 h-3.5" /> Os serviços inclusos são os listados em <strong>Itens inclusos no contrato</strong>.
          </div>
          <FormGrid cols={2}>
            <FormField label="Visitas por período" dica="Quantidade de visitas em cada ciclo de recorrência.">
              <Input type="number" min="1" value={proposta.visitasPorPeriodo}
                onChange={(e) => onChange({ visitasPorPeriodo: e.target.value })} placeholder="Ex.: 1" />
            </FormField>
          </FormGrid>
          {/* Campo-ponte: sem o módulo Equipamentos, a empresa não tem parque a cobrir — o campo some */}
          {temEquipamentos && (
          <FormField label="Equipamentos cobertos" className="!max-w-full lg:!max-w-[75%]">
            <EquipamentosCobertos clienteId={clienteId} equipamentos={equipamentos} locais={locais} selecionados={proposta.equipamentosCobertos}
              onChange={(ids) => onChange({ equipamentosCobertos: ids })} onCadastrados={onCadastrados} />
          </FormField>
          )}
        </FormSection>
      </div>

      {/* Prazo de atendimento prometido (vira o padrão do contrato ao converter a proposta) */}
      <div className="card-padded">
        <FormSection title="Prazo de atendimento">
          <FormGrid cols={3}>
            <FormField label="Atendimento emergencial (horas)">
              <Input type="number" min="0" value={proposta.prazoEmergencial}
                onChange={(e) => onChange({ prazoEmergencial: e.target.value })} placeholder="Ex.: 4" />
            </FormField>
            <FormField label="Atendimento normal (horas)">
              <Input type="number" min="0" value={proposta.prazoNormal}
                onChange={(e) => onChange({ prazoNormal: e.target.value })} placeholder="Ex.: 48" />
            </FormField>
            <FormField label="Horário de atendimento">
              <Input value={proposta.horarioAtendimento}
                onChange={(e) => onChange({ horarioAtendimento: e.target.value })} placeholder="Ex.: Seg-Sex 8h-18h" />
            </FormField>
          </FormGrid>
          <p className="flex items-center gap-1.5 text-xs text-ink-muted"><Clock className="w-3.5 h-3.5" /> Aparecem no documento da proposta e viram o prazo de atendimento do contrato quando a proposta é convertida.</p>
        </FormSection>
      </div>
    </div>
  );
}
