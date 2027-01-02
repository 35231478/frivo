"use client";

/**
 * O PAGAMENTO DA COMPRA, o mesmo bloco na Nova compra e no Receber (como no Conta Azul): Gerar financeiro, forma, conta,
 * condição (à vista ou em parcelas), o 1º vencimento, o intervalo e Editar parcelas, com o vencimento e o valor de cada uma.
 * As parcelas acompanham o total enquanto ninguém mexe nelas; depois de mexidas, o ajuste é proporcional.
 */
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { TabelaParcelas, mudarParcela } from "@/components/financeiro/editor-parcelas";
import { cn, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { diasDoCartao, faturaQueVence, parcelasNasFaturas, rotuloMesFatura, vencimentoNoCartao } from "@/lib/financeiro/fatura-cartao";
import { CADASTROS } from "@/lib/cadastros/registro";
import { motivoParcelas, parcelasParaTotal } from "@/lib/compras/movimento";
import {
  OPCOES_PARCELAMENTO, diaValido, dividirEmParcelas, rotuloParcelamento, somaParcelas, vencimentoPadrao, type IntervaloParcelas, type Parcelamento, type ParcelaPlano,
} from "@/lib/financeiro/parcelas";

export const INTERVALOS_COMPRA: { valor: string; rotulo: string }[] = [
  { valor: "mensal", rotulo: "Mensal" }, ...[7, 14, 15, 28, 30].map((n) => ({ valor: String(n), rotulo: `A cada ${n} dias` })),
];
const intervaloDe = (v: string): IntervaloParcelas => (v === "mensal" ? { tipo: "MENSAL" } : { tipo: "DIAS", dias: Number(v) });

export interface PagamentoInicial { formaPagamento?: string | null; contaBancariaId?: string | null; parcelas?: ParcelaPlano[]; gerarFinanceiro?: boolean; condicao?: Parcelamento }

/** O estado do pagamento. `base`: a data da compra, de onde sai o vencimento sugerido */
export function usePagamentoCompra(inicial: PagamentoInicial, total: number, base: string) {
  const ps = inicial.parcelas ?? [];
  const [gerar, setGerar] = useState(inicial.gerarFinanceiro ?? true);
  const [forma, setForma] = useState(inicial.formaPagamento ?? "");
  const [conta, setConta] = useState(inicial.contaBancariaId ?? "");
  const [condicao, setCondicaoBruta] = useState<Parcelamento>(ps.length > 1 ? ps.length : ps.length === 1 ? (ps[0].vencimento === base ? "AVISTA" : 1) : inicial.condicao ?? "AVISTA");
  const [primeiro, setPrimeiroBruto] = useState(ps[0]?.vencimento ?? "");
  const [intervalo, setIntervaloBruto] = useState("mensal");
  // As parcelas gravadas (ou editadas) valem até trocar a condição, o 1º vencimento ou o intervalo
  const [editadas, setEditadas] = useState<ParcelaPlano[] | null>(ps.length ? ps : null);
  // Compra no cartão (padrão Conta Azul): o vencimento é o da fatura em que a compra cai; dá para trocar
  const [cartao, setCartao] = useState<ReturnType<typeof diasDoCartao>>(null);
  const vencimento = primeiro || (base ? (cartao ? vencimentoNoCartao(base, cartao) : vencimentoPadrao(base, condicao)) : "");
  const fatura = cartao && vencimento ? faturaQueVence(vencimento, cartao) : null;
  const n = condicao === "AVISTA" ? 1 : condicao;
  const [totalDasEditadas, setTotalDasEditadas] = useState(() => somaParcelas(ps));
  const plano = useMemo<ParcelaPlano[]>(() => {
    if (!(total > 0)) return [];
    if (editadas) return totalDasEditadas === total ? editadas : parcelasParaTotal(editadas, total);
    if (!diaValido(vencimento)) return [];
    const ps = dividirEmParcelas(total, n, vencimento, intervaloDe(intervalo));
    return cartao && intervalo === "mensal" ? parcelasNasFaturas(ps, cartao) : ps;
  }, [total, editadas, totalDasEditadas, vencimento, n, intervalo, cartao]);
  const motivo = gerar && total > 0 ? motivoParcelas(total, plano) : null;
  return {
    gerar, setGerar, forma, setForma, conta, setConta, setCartao, fatura, condicao, vencimento, intervalo, plano, motivo, total,
    setCondicao: (c: Parcelamento) => { setCondicaoBruta(c); setEditadas(null); setPrimeiroBruto(""); },
    setPrimeiro: (v: string) => { setPrimeiroBruto(v); setEditadas(null); },
    setIntervalo: (v: string) => { setIntervaloBruto(v); setEditadas(null); },
    editar: (i: number, campo: keyof ParcelaPlano, v: string) => { setTotalDasEditadas(total); setEditadas(mudarParcela(plano, i, campo, v)); if (i === 0 && campo === "vencimento") setPrimeiroBruto(v); },
    /** O que vai no corpo das duas rotas */
    corpo: () => ({ formaPagamento: forma || null, contaBancariaId: conta || null, gerarFinanceiro: gerar }),
  };
}
export type PagamentoCompra = ReturnType<typeof usePagamentoCompra>;

export const DICA_GERAR_FINANCEIRO = "Ligado, a compra gera as contas a pagar, e o pedido entra como previsão no fluxo de caixa. Desligado, só o estoque muda.";

export function BlocoPagamento({ p, obrigatorio = true, compacto, titulo }: {
  p: PagamentoCompra; obrigatorio?: boolean; compacto?: boolean;
  /** O título do bloco, com o Gerar financeiro na mesma linha */
  titulo?: ReactNode;
}) {
  const parcelado = p.condicao !== "AVISTA" && p.condicao > 1;
  // Quem compra sem acesso às contas financeiras (o Almoxarife) não escolhe a conta: fica a do pedido ou a padrão
  const { pode } = usePermissoes();
  const veContas = CADASTROS["contas-bancarias"].permissoes.listar!.some(([m, a]) => pode(m, a));
  return (
    <div className="space-y-4" data-pagamento-compra>
      <div className={cn(titulo && "flex flex-wrap items-center gap-x-8")}>
        {titulo}
        <div className={cn("w-fit", titulo && "sm:[&>label]:py-0")} data-gerar-financeiro={p.gerar ? "sim" : "nao"}>
          <ToggleSwitch checked={p.gerar} onChange={p.setGerar} label="Gerar financeiro" dica={DICA_GERAR_FINANCEIRO} />
        </div>
      </div>
      {p.gerar && (
        <>
          <div className={cn("grid grid-cols-2 gap-4", compacto ? "sm:grid-cols-3" : "lg:grid-cols-5")}>
            <FormField label="Forma de pagamento">
              <Select value={p.forma} onChange={(e) => p.setForma(e.target.value)} data-forma-pagamento>
                <option value="">Selecione…</option>
                {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </FormField>
            {veContas && <FormField label="Conta de pagamento">
              <SeletorCadastro entidade="contas-bancarias" valor={p.conta} vazio="Conta padrão" onChange={(v) => p.setConta(v)} aoConhecer={(c) => p.setCartao(diasDoCartao(c))} nome="contaBancariaId" />
            </FormField>}
            <FormField label="Condição de pagamento" required={obrigatorio}>
              <Select value={String(p.condicao)} data-condicao-pagamento onChange={(e) => p.setCondicao(e.target.value === "AVISTA" ? "AVISTA" : Number(e.target.value))}>
                {OPCOES_PARCELAMENTO.map((o) => <option key={o} value={o}>{rotuloParcelamento(o)}</option>)}
              </Select>
            </FormField>
            <FormField label={parcelado ? "1º vencimento" : "Vencimento"} name={parcelado ? undefined : "parcelas"} valor={p.vencimento} required={obrigatorio} hint={p.fatura ? `Fatura de ${rotuloMesFatura(p.fatura)}` : undefined}>
              <InputData value={p.vencimento} onChange={p.setPrimeiro} aria-label={parcelado ? "1º vencimento" : "Vencimento"} />
            </FormField>
            {parcelado && (
              <FormField label="Intervalo">
                <Select value={p.intervalo} onChange={(e) => p.setIntervalo(e.target.value)} data-intervalo>
                  {INTERVALOS_COMPRA.map((i) => <option key={i.valor} value={i.valor}>{i.rotulo}</option>)}
                </Select>
              </FormField>
            )}
          </div>
          {parcelado && (
            <FormField label="Parcelas" name="parcelas" rotuloOculto error={p.plano.length ? p.motivo ?? undefined : undefined}>
              <details className="group rounded-lg border border-surface-border" data-editar-parcelas>
                <summary className="flex items-center justify-between cursor-pointer select-none px-4 py-2.5 text-sm font-semibold text-ink">
                  Editar parcelas ({p.plano.length || p.condicao})
                  <ChevronDown className="w-4 h-4 text-ink-muted transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <div className="px-3 pb-3">
                  {p.plano.length
                    ? <TabelaParcelas plano={p.plano} total={p.total} onMudar={p.editar} />
                    : <p className="text-sm text-ink-muted px-1">Informe os itens e o 1º vencimento para ver as parcelas.</p>}
                </div>
              </details>
            </FormField>
          )}
        </>
      )}
    </div>
  );
}
