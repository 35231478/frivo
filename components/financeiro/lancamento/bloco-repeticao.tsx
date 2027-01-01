"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { Dica } from "@/components/ui/dica";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import {
  MAX_OCORRENCIAS, MIN_OCORRENCIAS, MSG_OCORRENCIAS, PASSO_MAX_UNIDADE, PERSONALIZAR, ROTULO_UNIDADE, UNIDADES,
  chaveDaConfig, configDaChave, msgPassoNaUnidade, opcoesDeRepeticao, passoValidoNaUnidade, previaComFim,
  type ConfigRepeticao, type RegraComFim, type Unidade,
} from "@/lib/financeiro/recorrencia";

/*
 * REPETIR LANÇAMENTO, as peças da tela (docs/contas-receber/proposta.md, 1.2; docs/contas-pagar/componente-comum.md,
 * itens 3 e 7). Sem nada de receita aqui dentro: o formulário comum (form-lancamento.tsx) liga a chave pelo tipo, e a
 * despesa adota as mesmas peças. As regras (datas, prévia, validação, usadas por último) são as do módulo comum
 * lib/financeiro/recorrencia.ts, as mesmas do servidor.
 */

export const AJUDA_REPETIR = "Cria uma conta para cada ocorrência, todas de uma vez, cada uma com vencimento e competência próprios. Cobrança com OS, PMOC, fatura ou nota fiscal é contrato.";
const AJUDA_PREVIA = "As contas criadas ao salvar, com o número de cada uma. A competência anda junto com o vencimento.";

/** "Repetir lançamento?": a chave acima do título "Condição de pagamento" (a posição do Conta Azul, nos dois tipos); ligada, as configurações ficam ao lado dela */
export function ChaveRepetir({ ligada, onChange }: { ligada: boolean; onChange: (ligada: boolean) => void }) {
  return (
    <div className="w-fit max-sm:w-full [&>label]:py-[9px] lg:[&>label]:py-0.5" data-chave-repetir>
      <ToggleSwitch checked={ligada} onChange={onChange} label="Repetir lançamento?" dica={AJUDA_REPETIR} />
    </div>
  );
}

/**
 * "Configurações de repetição": as usadas por último, os atalhos e o "Personalizar…" (repetir a cada N, a frequência e o
 * término após N ocorrências). Sempre com fim.
 */
export function ConfiguracaoRepeticao({ valor, ultimas, onChange }: {
  valor: ConfigRepeticao;
  /** As usadas por último neste navegador (o primeiro grupo do seletor) */
  ultimas: readonly ConfigRepeticao[];
  onChange: (c: ConfigRepeticao) => void;
}) {
  const [personalizar, setPersonalizar] = useState(false);
  const opcoes = opcoesDeRepeticao(ultimas, valor);
  const grupo = (g: "ultimas" | "atalhos") => opcoes.filter((o) => o.grupo === g).map((o) => <option key={o.chave} value={o.chave}>{o.rotulo}</option>);
  function escolher(chave: string) {
    if (chave === PERSONALIZAR) { setPersonalizar(true); return; }
    const c = configDaChave(chave);
    if (c) onChange(c);
  }
  return (
    <>
      <Select value={chaveDaConfig(valor)} onChange={(e) => escolher(e.target.value)} aria-label="Configurações de repetição" data-config-repeticao>
        {opcoes.some((o) => o.grupo === "ultimas") && <optgroup label="Usadas por último">{grupo("ultimas")}</optgroup>}
        <optgroup label="Mais usadas">{grupo("atalhos")}</optgroup>
        <option value={PERSONALIZAR} data-personalizar>Personalizar…</option>
      </Select>
      <Modal aberto={personalizar} onFechar={() => setPersonalizar(false)} titulo="Recorrência" tamanho="sm" folha>
        <PersonalizarRepeticao valor={valor} onCancelar={() => setPersonalizar(false)} onConfirmar={(c) => { onChange(c); setPersonalizar(false); }} />
      </Modal>
    </>
  );
}

/** O "Personalizar…": repetir a cada N (dias, semanas, meses ou anos) e término após N ocorrências */
function PersonalizarRepeticao({ valor, onConfirmar, onCancelar }: { valor: ConfigRepeticao; onConfirmar: (c: ConfigRepeticao) => void; onCancelar: () => void }) {
  const [unidade, setUnidade] = useState<Unidade>(valor.unidade);
  const [passo, setPasso] = useState(String(valor.passo));
  const [ocorrencias, setOcorrencias] = useState(String(valor.ocorrencias));
  const [erro, setErro] = useState("");
  function confirmar() {
    const p = Number(passo), n = Number(ocorrencias);
    if (!passoValidoNaUnidade(unidade, p)) { setErro(msgPassoNaUnidade(unidade)); return; }
    if (!Number.isInteger(n) || n < MIN_OCORRENCIAS || n > MAX_OCORRENCIAS) { setErro(MSG_OCORRENCIAS); return; }
    onConfirmar({ unidade, passo: p, ocorrencias: n });
  }
  return (
    <div className="space-y-5" data-personalizar-repeticao>
      {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-personalizar>{erro}</div>}
      <div className="space-y-3">
        <p className="text-sm font-semibold text-ink border-b border-surface-border pb-2">Frequência da recorrência</p>
        <div className="flex items-end gap-3">
          <FormField label="Repetir a cada" required className="w-28">
            <Input type="number" inputMode="numeric" min={1} max={PASSO_MAX_UNIDADE[unidade]} value={passo} onChange={(e) => setPasso(e.target.value)}
              className={PLANILHA.numero} data-passo-repeticao />
          </FormField>
          <FormField label="Frequência" required className="w-40">
            <Select value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade)} data-unidade-repeticao>
              {UNIDADES.map((u) => <option key={u} value={u}>{Number(passo) === 1 ? ROTULO_UNIDADE[u].um : ROTULO_UNIDADE[u].varios}</option>)}
            </Select>
          </FormField>
        </div>
      </div>
      <div className="space-y-3">
        <p className="text-sm font-semibold text-ink border-b border-surface-border pb-2">Término da recorrência</p>
        <label className="flex items-center gap-2 text-sm text-ink" data-termino-repeticao>
          <input type="radio" checked readOnly name="termino-repeticao" />
          Após
          <Input type="number" inputMode="numeric" min={MIN_OCORRENCIAS} max={MAX_OCORRENCIAS} value={ocorrencias} onChange={(e) => setOcorrencias(e.target.value)}
            className={cn(PLANILHA.numero, "w-24")} aria-label="Quantas ocorrências" data-ocorrencias-repeticao />
          ocorrências
        </label>
      </div>
      <div className="flex justify-between gap-2">
        <Button variant="secondary" onClick={onCancelar}>Cancelar</Button>
        <Button onClick={confirmar} data-confirmar-personalizar>Confirmar</Button>
      </div>
    </div>
  );
}

/** "Recorrências previstas (N)": recolhida, com "1/12", vencimento, a descrição com a competência e o valor */
export function PreviaRepeticao({ regra, descricao, valor }: { regra: RegraComFim; descricao: string; valor: number }) {
  const previa = previaComFim({ ...regra, descricao, valor });
  return (
    <details className="group rounded-lg border border-surface-border" data-previa-repeticao>
      <summary className="flex items-center justify-between cursor-pointer select-none px-4 py-2.5 text-sm font-semibold text-ink">
        <span className="flex items-center gap-1.5">
          Recorrências previstas ({previa.length})
          <Dica texto={AJUDA_PREVIA} rotulo="Recorrências previstas" />
        </span>
        <ChevronDown className="w-4 h-4 text-ink-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-surface-border max-h-72 overflow-y-auto">
        {previa.length === 0 ? (
          <p className="px-4 py-4 text-sm text-ink-subtle" data-previa-vazia>Escolha a repetição e o 1º vencimento para ver as contas.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-alt/80 backdrop-blur">
              <tr className={PLANILHA.cabecalho}>
                <th className={cn(PLANILHA.th, "text-left w-16")}>Nº</th>
                <th className={cn(PLANILHA.th, "text-left")}>Vencimento</th>
                <th className={cn(PLANILHA.th, "text-left")}>Descrição</th>
                <th className={cn(PLANILHA.th, "text-right")}>Valor (R$)</th>
              </tr>
            </thead>
            <tbody>
              {previa.map((o) => (
                <tr key={o.numero} className="border-t border-surface-border" data-previa-linha={o.numero}>
                  <td className="px-4 py-1.5 text-ink-muted tabular-nums">{o.numero}/{o.total}</td>
                  <td className={cn("px-4 py-1.5", PLANILHA.data)}>{formatarData(o.vencimento)}</td>
                  <td className="px-4 py-1.5 text-ink truncate max-w-[16rem]">{o.descricao}</td>
                  <td className={cn("px-4 py-1.5 text-right", PLANILHA.numero)}>{formatarMoeda(o.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </details>
  );
}
