"use client";

import { InputData } from "@/components/ui/input-data";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { InputNumero } from "@/components/ui/input-numero";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { SecaoRecolhivel } from "@/components/ui/secao-recolhivel";
import { formatarMoeda } from "@/lib/utils";
import { arredondamentoDaRegra, erroVigencia, precoPelaRegra, type AplicaEm } from "@/lib/precos/tabela-vigente";
import { ARREDONDAMENTOS, LABEL_ARREDONDAMENTO, type Arredondamento } from "@/lib/produtos/reajuste";

/**
 * Frente F (item 1): a regra automática e a vigência da tabela de preço, no editor.
 *  - regra: desconto ou acréscimo em % sobre o preço do catálogo, para serviços e produtos, só serviços ou só
 *    produtos. Vale para todo item que não tem preço próprio na lista da tabela;
 *  - vigência: de / até (opcionais). Fora dela o cliente fica com o catálogo.
 */
export type SentidoRegra = "" | "DESCONTO" | "ACRESCIMO";
/** Em que a regra é escrita: percentual (padrão) ou reais, como no Conta Azul (`percentual` guarda o número digitado) */
export type UnidadeRegra = "PERCENTUAL" | "REAIS";
export interface RegraVigenciaEdit { sentido: SentidoRegra; unidade?: UnidadeRegra; percentual: string; aplicaEm: AplicaEm; arredondar?: Arredondamento; inicio: string; fim: string }

export const REGRA_VAZIA: RegraVigenciaEdit = { sentido: "", percentual: "", aplicaEm: "TODOS", inicio: "", fim: "" };

/** O registro gravado → edição */
export function regraVigenciaDoItem(item: Record<string, unknown> | null | undefined): RegraVigenciaEdit {
  if (!item) return REGRA_VAZIA;
  const emReais = item.regraValor != null && item.regraValor !== "" && Number(item.regraValor) !== 0;
  const gravado = emReais ? item.regraValor : item.regraPercentual;
  const p = gravado == null || gravado === "" ? null : Number(gravado);
  const dia = (v: unknown) => (typeof v === "string" ? v.slice(0, 10) : v instanceof Date ? v.toISOString().slice(0, 10) : "");
  const aplica = item.regraAplicaEm === "SERVICOS" || item.regraAplicaEm === "PRODUTOS" ? item.regraAplicaEm : "TODOS";
  return {
    ...(emReais && { unidade: "REAIS" as const }),
    sentido: p == null || !Number.isFinite(p) || p === 0 ? "" : p < 0 ? "DESCONTO" : "ACRESCIMO",
    percentual: p == null || !Number.isFinite(p) || p === 0 ? "" : String(Math.abs(p)),
    ...(item.regraArredondamento != null && { arredondar: arredondamentoDaRegra(item.regraArredondamento) }),
    aplicaEm: aplica, inicio: dia(item.vigenciaInicio), fim: dia(item.vigenciaFim),
  };
}

/** Edição → campos do cadastro (percentual com sinal: −20 = 20% de desconto) */
export function camposRegraVigencia(r: RegraVigenciaEdit) {
  const n = Number(r.percentual.replace(",", "."));
  const comRegra = r.sentido !== "" && r.percentual.trim() !== "" && Number.isFinite(n) && n > 0;
  const comSinal = comRegra ? (r.sentido === "DESCONTO" ? -n : n) : null;
  return {
    regraPercentual: r.unidade === "REAIS" ? null : comSinal,
    regraValor: r.unidade === "REAIS" ? comSinal : null,
    regraAplicaEm: comRegra ? r.aplicaEm : null,
    regraArredondamento: comRegra && r.arredondar && r.arredondar !== "NENHUM" ? r.arredondar : null,
    vigenciaInicio: r.inicio || null,
    vigenciaFim: r.fim || null,
  };
}

/** O que está errado antes de mandar (null = ok) */
export function erroRegraVigencia(r: RegraVigenciaEdit): string | null {
  if (r.sentido) {
    const n = Number(r.percentual.replace(",", "."));
    if (r.percentual.trim() === "" || !Number.isFinite(n) || n <= 0) return r.unidade === "REAIS" ? "Informe o valor da regra de ajuste." : "Informe o percentual da regra de ajuste.";
    if (r.unidade === "REAIS") return erroVigencia(r.inicio, r.fim);
    if (r.sentido === "DESCONTO" && n > 100) return "O desconto da regra vai até 100%.";
    if (r.sentido === "ACRESCIMO" && n > 1000) return "O acréscimo da regra vai até 1000%.";
  }
  return erroVigencia(r.inicio, r.fim);
}

export const assinaturaRegra = (r: RegraVigenciaEdit) => JSON.stringify(camposRegraVigencia(r));

export function RegraVigenciaTabela({ valor, onMudar }: { valor: RegraVigenciaEdit; onMudar: (r: RegraVigenciaEdit) => void }) {
  const set = (p: Partial<RegraVigenciaEdit>) => onMudar({ ...valor, ...p });
  const { regraPercentual, regraValor, regraArredondamento } = camposRegraVigencia(valor);
  const exemplo = regraPercentual != null || regraValor != null ? precoPelaRegra(100, regraPercentual ?? 0, regraValor, arredondamentoDaRegra(regraArredondamento)) : null;
  const emReais = valor.unidade === "REAIS";
  const noCampo = valor.percentual.trim() === "" ? null : Number(valor.percentual.replace(",", "."));
  const onde = { TODOS: "serviço ou produto", SERVICOS: "serviço", PRODUTOS: "produto" }[valor.aplicaEm];
  const erroDatas = erroVigencia(valor.inicio, valor.fim);
  return (
    <div className="space-y-4" data-regra-vigencia>
      <SecaoRecolhivel titulo="Regra de ajuste">
        <FormGrid cols={valor.sentido ? 2 : 3}>
          <FormField label="Operação">
            <Select value={valor.sentido} onChange={(e) => set({ sentido: e.target.value as SentidoRegra })} data-regra-sentido>
              <option value="">Sem regra</option>
              <option value="DESCONTO">Desconto</option>
              <option value="ACRESCIMO">Acréscimo</option>
            </Select>
          </FormField>
          {valor.sentido && (
            <FormField label="Em">
              <Select value={emReais ? "REAIS" : "PERCENTUAL"} onChange={(e) => set({ unidade: e.target.value as UnidadeRegra })} data-regra-unidade>
                <option value="PERCENTUAL">Percentual (%)</option>
                <option value="REAIS">Reais (R$)</option>
              </Select>
            </FormField>
          )}
          {valor.sentido && (
            <FormField label={`${valor.sentido === "DESCONTO" ? "Desconto" : "Acréscimo"} (${emReais ? "R$" : "%"})`}>
              {emReais
                ? <InputDinheiro semPrefixo valor={noCampo} onChange={(v) => set({ percentual: v == null ? "" : String(v) })} placeholder="Ex.: 20" data-regra-percentual />
                : <InputNumero valor={noCampo} onChange={(v) => set({ percentual: v == null ? "" : String(v) })} placeholder="Ex.: 20" data-regra-percentual />}
            </FormField>
          )}
          {valor.sentido && (
            <FormField label="Vale para">
              <Select value={valor.aplicaEm} onChange={(e) => set({ aplicaEm: e.target.value as AplicaEm })} data-regra-aplica>
                <option value="TODOS">Serviços e produtos</option>
                <option value="SERVICOS">Só serviços</option>
                <option value="PRODUTOS">Só produtos</option>
              </Select>
            </FormField>
          )}
          {valor.sentido && (
            <FormField label="Arredondamento" dica="O preço calculado sobe até o final escolhido. O preço próprio de um item não muda.">
              <Select value={valor.arredondar ?? "NENHUM"} onChange={(e) => set({ arredondar: e.target.value as Arredondamento })} data-regra-arredondar>
                {ARREDONDAMENTOS.map((a) => <option key={a} value={a}>{LABEL_ARREDONDAMENTO[a]}</option>)}
              </Select>
            </FormField>
          )}
        </FormGrid>
        {exemplo != null && (
          <p className="text-xs text-ink-muted mt-1.5" data-regra-exemplo>
            Um {onde} de {formatarMoeda(100)} no catálogo sai por {formatarMoeda(exemplo)}. Os itens da lista abaixo ficam com o preço da lista.
          </p>
        )}
      </SecaoRecolhivel>
      <SecaoRecolhivel titulo="Vigência">
        <FormGrid cols={2}>
          <FormField label="Data de início de vigência"><span data-vigencia-inicio><InputData value={valor.inicio} onChange={(iso) => set({ inicio: iso })} /></span></FormField>
          <FormField label="Data de término de vigência" error={erroDatas ?? undefined}><span data-vigencia-fim><InputData value={valor.fim} onChange={(iso) => set({ fim: iso })} /></span></FormField>
        </FormGrid>
        <p className="text-xs text-ink-muted mt-1.5">Sem término, a tabela vale por tempo indefinido. Fora da vigência valem os preços do catálogo.</p>
      </SecaoRecolhivel>
    </div>
  );
}
