"use client";

import { aVista } from "@/components/ui/a-vista";
import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, ChevronDown, Percent, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { InputData } from "@/components/ui/input-data";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { FormField } from "@/components/ui/form-field";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { CampoContaBancaria } from "@/components/financeiro/campo-conta-bancaria";
import { Bloco, PainelDetalhe, Recolhivel } from "@/components/financeiro/detalhe/painel-detalhe";
import { BoletoAoReceber } from "@/components/financeiro/boleto-ao-receber";
import { useDescartarEdicoes } from "@/components/financeiro/detalhe/use-descartar-edicoes";
import { chaveHojeBR } from "@/lib/fuso";
import { formatarData, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { motivoSemConta } from "@/lib/financeiro/conta-obrigatoria";
import { baixaFutura, msgBaixaFutura } from "@/lib/financeiro/baixa-futura";
import { motivoEncargosRecebimento, totalDoRecebimento, type Encargos, type TipoLancamento } from "@/lib/financeiro/detalhe-lancamento";
import { lerFeriados, passouDoPrazo, ultimoDiaSemJuros, type FeriadosJson } from "@/lib/financeiro/dia-util-cobranca";
import { ROTULO_MEIO_COBRANCA, sugestaoEncargos, type EncargosPorMeio } from "@/lib/financeiro/cobranca-encargos";

/** O que o painel manda para quem grava (o POST de recebimentos / pagamentos) */
export interface DadosInformar extends Encargos {
  valor: number; data: string; formaPagamento: string | null; contaBancariaId: string; comentario: string | null;
  /** O boleto ainda vale no banco e a pessoa deixou marcado para cancelar antes de lançar */
  cancelarBoleto?: boolean;
}

const ROTULOS = {
  receita: { titulo: "Informar recebimento", secao: "Informações do recebimento", movimento: "recebimento", data: "Data do recebimento", forma: "Forma de recebimento", valor: "Valor recebido", total: "Total Recebido", confirmar: "Confirmar recebimento" },
  despesa: { titulo: "Informar pagamento", secao: "Informações do pagamento", movimento: "pagamento", data: "Data do pagamento", forma: "Forma de pagamento", valor: "Valor pago", total: "Total Pago", confirmar: "Confirmar pagamento" },
} as const;

/** Os campos de encargo de cada lado, quando quem usa não diz (o Conta Azul não tem tarifa no pagar) */
const ENCARGOS_PADRAO: Record<TipoLancamento, readonly (keyof Encargos)[]> = {
  receita: ["juros", "multa", "desconto", "tarifa"],
  despesa: ["juros", "multa", "desconto"],
};
const ROTULO_ENCARGO: Record<keyof Encargos, string> = { juros: "Juros", multa: "Multa", desconto: "Desconto", tarifa: "Tarifa" };

const GATILHO_RODAPE = "inline-flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-lg text-sm font-semibold bg-white border border-surface-border text-ink hover:bg-surface-alt whitespace-nowrap";
const BOTAO_SECAO = "inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold text-white bg-acento hover:bg-acento-hover";

/**
 * "Informar recebimento" / "Informar pagamento" (docs/financeiro/detalhe-do-lancamento.md, PR B), o painel do Conta
 * Azul (r09, r10) empilhado por cima do detalhe: Valor da parcela (travado), Data*, Forma, Conta*, Valor recebido*,
 * Juros*, Multa*, Desconto*, Tarifa* (só na receita) e o "Total Recebido" grande à direita; depois Observações e Anexos
 * (abrem e fecham). Rodapé: Cancelar | Outras ações ▾ (Confirmar e emitir recibo) | Confirmar recebimento.
 *
 * Não sabe gravar: `onConfirmar` manda os dados e devolve o erro (ou null). As regras do valor (parcial, boleto) vêm
 * de quem usa (`motivoValor`), as mesmas do servidor. Cancelar, Esc e o X chamam `onCancelar`: um nível só, e com
 * algo preenchido perguntam "Descartar edições?" antes (useDescartarEdicoes).
 *
 * `antes` e `depois`: os blocos do lançamento e o rateio (blocos-informar), como no Conta Azul.
 */
interface PropsInformar {
  aberto: boolean; tipo: TipoLancamento;
  /** O número da conta, ao lado do título */
  numero: string;
  /** "Valor da parcela" (travado): o valor da conta ou da parcela */
  valorParcela: number;
  /** O que falta: o "Valor recebido" começa nele (baixa total) */
  saldo: number;
  inicial: { formaPagamento: string | null; contaBancariaId: string };
  /** Por que este valor não pode (null = pode): as regras de baixa parcial e do boleto. PR C: recebe também os encargos */
  motivoValor: (valor: number, encargos: Encargos) => string | null;
  /** Por que não dá para emitir o recibo junto (null = dá), dado se este valor quita a conta. Sem ele, sem a opção */
  motivoRecibo?: (quita: boolean) => string | null;
  /** A seção Anexos (os anexos da conta), quando há */
  anexos?: ReactNode;
  /**
   * PR C: os campos de encargo que aparecem, na ordem. Sem ele: Juros, Multa, Desconto e Tarifa na receita; Juros,
   * Multa e Desconto na despesa. O que não aparece vai como 0.
   */
  encargos?: readonly (keyof Encargos)[];
  /** PR C: o título da seção de anexos ("Anexos"; no pagar, "Comprovante") */
  rotuloAnexos?: string;
  /** Cobrança C1: o vencimento ("AAAA-MM-DD") e a multa e os juros padrão de cada meio (Multa e juros). Com os
   * dois, a receita paga depois do vencimento por boleto ou Pix mostra o que o padrão cobra e o botão de aplicar */
  vencimento?: string | null;
  encargosPadrao?: (EncargosPorMeio & { feriados?: FeriadosJson }) | null;
  /** Desconto (R$) combinado para quem paga até o vencimento: já vem no campo e sai se a data passar dele */
  descontoAteVencer?: number | null;
  /** A conta tem boleto valendo no banco: avisa e oferece cancelar antes de lançar o recebimento */
  boletoValendo?: boolean;
  onCancelar: () => void;
  /** Grava. `emitirRecibo`: o "Confirmar e emitir recibo". Devolve o erro, ou null quando deu certo */
  onConfirmar: (dados: DadosInformar, opcoes: { emitirRecibo: boolean }) => Promise<string | null>;
  /** O lançamento e a parcela, antes do recebimento; o rateio, no fim */
  antes?: ReactNode; depois?: ReactNode;
  /** De quem é a conta e o que é: no celular, onde `antes` vai para baixo do dinheiro */
  resumo?: string;
  /** Algo fora destes campos mudou (o comprovante escolhido) */
  alterado?: boolean;
}

/** Monta só aberto: cada vez que abre (ou o saldo muda, depois de um Editar), começa do zero */
export function PainelInformar(p: PropsInformar) {
  return p.aberto ? <Informar key={`${p.numero}|${p.saldo}`} {...p} /> : null;
}

function Informar({ tipo, numero, valorParcela, saldo, inicial, motivoValor, motivoRecibo, anexos, encargos, rotuloAnexos = "Anexos", vencimento = null, encargosPadrao = null, descontoAteVencer = null, boletoValendo = false, onCancelar, onConfirmar, antes, depois, resumo, alterado = false }: PropsInformar) {
  const R = ROTULOS[tipo];
  const [valor, setValor] = useState<number | null>(saldo);
  // Como no Conta Azul, a data já vem com o vencimento; a baixa não tem data futura, então a conta a vencer vem com hoje
  const [dataInicial] = useState(() => (vencimento && !baixaFutura(vencimento) ? vencimento : chaveHojeBR()));
  const [data, setData] = useState(dataInicial);
  const [forma, setForma] = useState(inicial.formaPagamento ?? "");
  const [contaId, setContaId] = useState(inicial.contaBancariaId);
  const descontoNaData = (d: string) => (descontoAteVencer && vencimento && d <= vencimento ? descontoAteVencer : 0);
  const [enc, setEnc] = useState<Encargos>(() => ({ juros: 0, multa: 0, desconto: descontoNaData(dataInicial), tarifa: 0 }));
  const [comentario, setComentario] = useState("");
  const [cancelarBoleto, setCancelarBoleto] = useState(true);
  const [obsAberta, setObsAberta] = useState(false);
  const [anexosAbertos, setAnexosAbertos] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  // O desconto combinado acompanha a data do recebimento, enquanto a pessoa não escreveu outro
  const mudarData = (d: string) => {
    setEnc((x) => (x.desconto === descontoNaData(data) ? { ...x, desconto: descontoNaData(d) } : x));
    setData(d);
  };
  const [de] = useState(inicial);
  const mudou = alterado || valor !== saldo || data !== dataInicial || forma !== (de.formaPagamento ?? "") || contaId !== de.contaBancariaId
    || enc.juros !== 0 || enc.multa !== 0 || enc.tarifa !== 0 || enc.desconto !== descontoNaData(data) || !!comentario.trim();
  const corpoRef = useRef<HTMLDivElement>(null);
  const sair = useDescartarEdicoes(corpoRef, onCancelar, mudou && !salvando);

  const v = valor ?? 0;
  const total = totalDoRecebimento(v, enc);
  const quita = Math.round(v * 100) >= Math.round(saldo * 100);
  const motivo = valor == null || v <= 0 ? `Informe o ${R.valor.toLowerCase()}.` : motivoValor(v, enc) ?? motivoEncargosRecebimento(v, enc);
  // D-14: a baixa não tem data futura (a mesma mensagem da importação; o servidor confere igual)
  const dataFutura = baixaFutura(data) ? msgBaixaFutura(R.data) : null;
  const campos = encargos ?? ENCARGOS_PADRAO[tipo];
  const naoRecibo = motivoRecibo ? motivoRecibo(quita) : null;
  const feriados = useMemo(() => lerFeriados(encargosPadrao?.feriados), [encargosPadrao]);
  const sugestao = tipo === "receita" && campos.includes("multa") && campos.includes("juros")
    ? sugestaoEncargos({ valor: v, vencimento, dataRecebimento: data, forma: forma || null, padrao: encargosPadrao, feriados })
    : null;
  // O boleto que venceu em fim de semana ou feriado, pago até o dia útil seguinte: sem multa nem juros
  const semEncargos = tipo === "receita" && forma === "BOLETO" && vencimento && data > vencimento && !passouDoPrazo(vencimento, data, true, feriados) ? ultimoDiaSemJuros(vencimento, true, feriados) : null;
  const aplicada = !!sugestao && Math.round(enc.multa * 100) === Math.round(sugestao.multa * 100) && Math.round(enc.juros * 100) === Math.round(sugestao.juros * 100);

  async function confirmar(emitirRecibo: boolean) {
    if (!data) { setErro(`Informe a ${R.data.toLowerCase()}.`); return; }
    if (dataFutura) return;
    if (motivo) { setErro(motivo); return; }
    const semConta = motivoSemConta(tipo === "receita" ? "receber" : "pagar", contaId);
    if (semConta) { setErro(semConta); return; }
    setErro(""); setSalvando(true);
    const e = await onConfirmar({ valor: v, data, formaPagamento: forma || null, contaBancariaId: contaId, comentario: comentario.trim() || null, ...enc, ...(boletoValendo && { cancelarBoleto }) }, { emitirRecibo });
    setSalvando(false);
    if (e) setErro(e);
  }

  const encargo = (k: keyof Encargos, rotulo: string) => (
    <FormField label={rotulo} required>
      <InputDinheiro valor={enc[k]} onChange={(n) => setEnc((x) => ({ ...x, [k]: n ?? 0 }))} aria-label={rotulo} data-encargo={k} />
    </FormField>
  );

  return (
    <PainelDetalhe aberto onFechar={sair} titulo={R.titulo} dados={{ "data-painel-informar": tipo }}
      rodape={(
        <>
          <Button variant="secondary" onClick={sair} disabled={salvando} data-cancelar-informar>Cancelar</Button>
          {/* No celular os três cabem numa linha: "Mais ▾" e "Confirmar" (o nome inteiro no aria-label e a partir de sm) */}
          <div className="flex items-center justify-end gap-2 min-w-0">
            {motivoRecibo && (
              <MenuAcoes rotulo="Outras ações" semIcones largura="min-w-64" classeGatilho={GATILHO_RODAPE} dadosGatilho={{ "data-outras-acoes-informar": "" }}
                gatilho={<><span className="sm:hidden">Mais</span><span className="hidden sm:inline">Outras ações</span> <ChevronDown className="w-4 h-4" /></>}>
                {(f) => (
                  <ItemMenu icone={Receipt} onClick={() => { f(); void confirmar(true); }} desabilitado={!!naoRecibo || !!motivo || !!dataFutura || salvando} motivo={naoRecibo ?? motivo ?? dataFutura} id="confirmar-recibo">
                    Confirmar e emitir recibo
                  </ItemMenu>
                )}
              </MenuAcoes>
            )}
            <Button loading={salvando} onClick={() => void confirmar(false)} disabled={!!motivo || !!dataFutura} aria-label={R.confirmar} data-confirmar-informar>
              <CheckCircle2 className="w-4 h-4" /> <span className="sm:hidden">Confirmar</span><span className="hidden sm:inline">{R.confirmar}</span>
            </Button>
          </div>
        </>
      )}>
      {/* No celular o dinheiro vem primeiro, e o lançamento, a parcela e o rateio ficam embaixo */}
      <div ref={corpoRef} className="flex flex-col gap-4">
      {resumo && <p className="px-1 text-sm font-medium text-ink md:hidden" data-resumo-informar>{resumo}</p>}
      {antes && <div className="max-md:order-1">{antes}</div>}
      <Bloco titulo={R.secao} dados={{ "data-bloco": "informar" }}>
        <p className="text-sm text-ink-muted -mt-1">O {R.movimento} pode ser total ou parcial. O restante fica em aberto.</p>
        {erro && <p ref={aVista} role="alert" className="text-sm text-atrasado-texto" data-erro-informar>{erro}</p>}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-3 max-sm:items-end">
          <FormField label="Valor da parcela">
            <InputDinheiro valor={valorParcela} onChange={() => {}} disabled aria-label="Valor da parcela" data-valor-parcela />
          </FormField>
          <FormField label={R.data} required error={dataFutura ?? undefined}><InputData value={data} onChange={mudarData} aria-label={R.data} /></FormField>
          <FormField label={R.forma} className="max-sm:col-span-2">
            <Select value={forma} onChange={(e) => setForma(e.target.value)} aria-label={R.forma} data-forma-informar>
              <option value="">Não informada</option>
              {Object.entries(LABELS_FORMA_PAGAMENTO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </FormField>
          <div className="max-sm:col-span-2"><CampoContaBancaria lado={tipo === "receita" ? "receber" : "pagar"} valor={contaId} onChange={setContaId} rotulo="Conta" destacarVazia /></div>
          <FormField label={R.valor} required className="max-sm:col-span-2" dica={`Menos que o saldo (${formatarMoeda(saldo)}) é ${R.movimento} parcial: o restante continua em aberto, no mesmo vencimento.`}>
            <InputDinheiro valor={valor} onChange={setValor} aria-label={R.valor} data-valor-informar />
          </FormField>
          {campos.map((k) => <Fragment key={k}>{encargo(k, ROTULO_ENCARGO[k])}</Fragment>)}
        </div>
        {semEncargos && <p className="text-sm text-ink-muted" data-sem-encargos>Vencimento em dia sem banco: boleto sem multa nem juros até {formatarData(semEncargos)}.</p>}
        {sugestao && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 rounded-lg bg-surface-alt border border-surface-border px-3 py-2.5" data-sugestao-encargos>
            <p className="flex items-start gap-2 text-sm text-ink min-w-0 flex-1">
              <Percent className="w-4 h-4 mt-0.5 shrink-0 text-ink-muted" />
              <span>
                {sugestao.dias === 1 ? "1 dia" : `${sugestao.dias} dias`} depois do vencimento. Pelo padrão do {ROTULO_MEIO_COBRANCA[sugestao.meio]}:
                {" "}multa <strong className="tabular-nums">{formatarMoeda(sugestao.multa)}</strong> e juros <strong className="tabular-nums">{formatarMoeda(sugestao.juros)}</strong>.
              </span>
            </p>
            {aplicada
              ? <span className="text-sm font-semibold text-ok-texto whitespace-nowrap" data-encargos-aplicados>Aplicados</span>
              : (
                <Button type="button" variant="secondary" size="sm" className="self-start sm:self-auto whitespace-nowrap" data-aplicar-encargos
                  onClick={() => setEnc((x) => ({ ...x, multa: sugestao.multa, juros: sugestao.juros }))}>
                  Aplicar multa e juros
                </Button>
              )}
          </div>
        )}
        {valor != null && v > 0 && !quita && !motivo && (
          <p className="text-sm text-atencao-texto" data-aviso-parcial>{tipo === "receita" ? "Recebimento" : "Pagamento"} parcial: continuam em aberto <strong>{formatarMoeda(Math.round((saldo - v) * 100) / 100)}</strong>.</p>
        )}
        {boletoValendo && !motivo && <BoletoAoReceber quantos={1} cancelar={cancelarBoleto} onCancelar={setCancelarBoleto} desabilitado={salvando} />}
        {motivo && valor != null && v > 0 && <p role="alert" className="text-sm text-atrasado-texto" data-motivo-informar>{motivo}</p>}
        <div className="text-right" data-total-informar>
          <p className="text-xs font-semibold text-ink">{R.total}</p>
          <p className="font-display text-2xl sm:text-3xl font-semibold text-ink tabular-nums">{formatarMoeda(total)}</p>
        </div>
      </Bloco>

      <Recolhivel titulo="Observações" aberto={obsAberta} onAlternar={() => setObsAberta((x) => !x)} dados={{ "data-secao": "observacoes-informar" }}
        acao={!obsAberta ? <button type="button" onClick={() => setObsAberta(true)} className={BOTAO_SECAO} data-inserir-observacao-informar>Inserir observação</button> : undefined}>
        <FormField label="Observação" dica={`Fica no ${R.movimento} e na linha do tempo da conta.`}>
          <Textarea value={comentario} onChange={(e) => setComentario(e.target.value)} rows={3} maxLength={500} aria-label="Observação" data-observacao-informar />
        </FormField>
      </Recolhivel>
      {anexos && (
        <Recolhivel titulo={rotuloAnexos} aberto={anexosAbertos} onAlternar={() => setAnexosAbertos((x) => !x)} dados={{ "data-secao": "anexos-informar" }}
          acao={!anexosAbertos ? <button type="button" onClick={() => setAnexosAbertos(true)} className={BOTAO_SECAO} data-inserir-anexos-informar>Inserir anexos</button> : undefined}>
          {/* Os anexos da conta gravam na hora: não contam como alteração (o comprovante, sim: vem em `alterado`) */}
          <div data-sem-aviso>{anexos}</div>
        </Recolhivel>
      )}
      {depois && <div className="max-md:order-2">{depois}</div>}
      </div>
    </PainelDetalhe>
  );
}
