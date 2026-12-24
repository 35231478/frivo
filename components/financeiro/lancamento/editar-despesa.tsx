"use client";

import { useEffect, useState } from "react";
import { Lock, Repeat } from "lucide-react";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { FormField } from "@/components/ui/form-field";
import { Dica } from "@/components/ui/dica";
import { CampoBoleto } from "@/components/financeiro/campo-boleto";
import { CampoChavePix } from "@/components/financeiro/campo-chave-pix";
import { lerChavePix } from "@/lib/financeiro/chave-pix";
import { CampoObra } from "@/components/financeiro/lancamento/nova-despesa";
import { FormLancamento, type CamposDaConta, type EdicaoLancamento } from "@/components/financeiro/lancamento/form-lancamento";
import { contraparteDaDespesa } from "@/lib/financeiro/lancamento";
import {
  AJUDA_ESCOPO, ESCOPOS, MAX_OCORRENCIAS, MSG_TERMINO_INVALIDO, ROTULO_ESCOPO, ocorrenciasValidas, type EscopoEdicao,
} from "@/lib/financeiro/conta-pagar-recorrencia";
import { CAMPOS_LIVRES_PAGA, MSG_PAGA_SO_CLASSIFICACAO } from "@/lib/cadastros/regras-arquivar";
import { lerBoleto } from "@/lib/financeiro/boleto";
import { AvisoMesFechado } from "@/components/financeiro/detalhe/aviso-mes-fechado";
import type { LinhaRateio } from "@/lib/financeiro/rateio";

const AJUDA_PREVISAO = "A data em que a empresa pretende pagar. Não muda o vencimento nem a situação.";

/** A conta a pagar que o Editar abre (a página monta; datas em AAAA-MM-DD) */
export interface ContaDoEditar {
  id: string;
  numero: string;
  contraparteId: string;
  /** O fornecedor em texto, da conta antiga que não casou com um cadastro */
  fornecedorTexto: string | null;
  fornecedorCnpj: string | null;
  colaborador: { id: string; nome: string } | null;
  descricao: string;
  valorTotal: number;
  valorPago: number;
  dataVencimento: string | null;
  dataCompetencia: string | null;
  previsaoPagamento: string | null;
  formaPagamento: string | null;
  contaBancariaId: string | null;
  categoriaId: string | null;
  centroCustoId: string | null;
  /** Os nomes, para o Editar mostrar como texto (com o lápis) */
  categoriaNome?: string | null;
  centroCustoNome?: string | null;
  codigoReferencia: string | null;
  observacao: string | null;
  linhaDigitavel: string | null;
  /** A chave Pix de quem recebe; ausente = a conta não aceita aqui (reembolso: a chave é a do cadastro do colaborador) */
  chavePix?: string | null;
  projetoId: string | null;
  rateio: LinhaRateio[];
  recorrenciaId: string | null;
  /** A regra antiga sem fim: o "esta e as próximas" pede o término (P4, sempre com fim) */
  recorrenciaSemFim: boolean;
  /** A conta da nota, do reembolso ou da comissão não troca a contraparte */
  contraparteTravada: string | null;
  /** A conta da despesa de campo não troca o valor (muda na OS) */
  valorTravado?: string | null;
  /** Obra: com o módulo e a permissão, e só na conta lançada à mão (a da nota, do reembolso e do colaborador não leva) */
  aceitaObra: boolean;
  /** Paga por inteiro: só a categoria, a competência e o centro de custo mudam */
  paga?: boolean;
  /** "AAAA-MM": o mês fechado em que a conta conta na competência (avisa antes de preencher) */
  mesFechado?: string | null;
}

/** "Conta CP-1 atualizada." ou, no "esta e as próximas", quantas ocorrências foram junto */
export function avisoDoEditar(r: Record<string, unknown> | null, numero: string): string {
  const outras = Math.max(0, Number(r?.alcancadas ?? 0) - 1);
  const n = String(r?.numero ?? numero);
  const ocorrencias = outras === 1 ? "ocorrência" : "ocorrências";
  if (outras > 0) return `Conta ${n} atualizada. A regra e ${outras} ${ocorrencias} em aberto acompanharam.`;
  return `Conta ${n} atualizada.`;
}

/**
 * EDITAR DESPESA no formulário comum (o da Nova despesa), como no Conta Azul: a mesma tela, aberta com a conta. O que só
 * o Editar da despesa tem entra pelos encaixes: o alcance do ajuste na conta de uma repetição (no alto), o aviso do
 * fornecedor antigo sem cadastro (ao lado do fornecedor), a obra, a previsão de pagamento e a linha digitável.
 */
export function EditarDespesa({ conta, noPainel, focoBoleto = false }: {
  conta: ContaDoEditar;
  /** PR E: empilhado por cima do detalhe (Voltar volta um nível; salvar volta ao detalhe). Sem ele, a página */
  noPainel?: EdicaoLancamento["noPainel"];
  /** "Adicionar boleto": abre com a linha digitável à vista */
  focoBoleto?: boolean;
}) {
  useEffect(() => {
    if (!focoBoleto) return;
    const t = setTimeout(() => {
      document.getElementById("boleto")?.scrollIntoView({ block: "center" });
      document.querySelector<HTMLInputElement>("#boleto input")?.focus({ preventScroll: true });
    }, 300);
    return () => clearTimeout(t);
  }, [focoBoleto]);
  const [projetoId, setProjetoId] = useState(conta.projetoId ?? "");
  const [boleto, setBoleto] = useState(conta.linhaDigitavel ?? "");
  const [chavePix, setChavePix] = useState(conta.chavePix ?? "");
  const comPix = (e: { forma: string }) => conta.chavePix !== undefined && (e.forma === "PIX" || !!conta.chavePix);
  const [previsao, setPrevisao] = useState(conta.previsaoPagamento ?? "");
  // A conta de uma repetição: o alcance do ajuste é escolha, não suposição. A paga em parte muda só ela.
  const daRecorrencia = !!conta.recorrenciaId;
  const jaPagaEmParte = conta.valorPago > 0;
  const [escopo, setEscopo] = useState<EscopoEdicao>("ESTA");
  const pedeTermino = daRecorrencia && conta.recorrenciaSemFim && escopo === "ESTA_E_PROXIMAS" && !jaPagaEmParte;
  const [ocorrenciasFim, setOcorrenciasFim] = useState("12");

  const campos: CamposDaConta = {
    contraparteId: conta.contraparteId, competencia: conta.dataCompetencia, descricao: conta.descricao, valor: conta.valorTotal,
    categoriaId: conta.categoriaId, centroCustoId: conta.centroCustoId, codigoReferencia: conta.codigoReferencia,
    vencimento: conta.dataVencimento, forma: conta.formaPagamento, contaBancariaId: conta.contaBancariaId,
    observacao: conta.observacao, rateio: conta.rateio,
  };

  return (
    <FormLancamento tipo="despesa"
      edicao={{
        id: conta.id, conta: campos, semRateio: daRecorrencia, recorrente: daRecorrencia, contraparteTravada: conta.contraparteTravada, valorTravado: conta.valorTravado, soClassificacao: conta.paga ? CAMPOS_LIVRES_PAGA : null,
        categoriaNome: conta.categoriaNome, centroCustoNome: conta.centroCustoNome,
        colaborador: conta.colaborador, aviso: (r) => avisoDoEditar(r, conta.numero), noPainel,
      }}
      encaixes={{
        antesDasInformacoes: daRecorrencia || conta.mesFechado || conta.paga ? (<div className="space-y-4">
          {conta.paga && <p className="flex items-start gap-2 rounded-lg border border-surface-border bg-surface-alt px-3 py-2 text-sm text-ink" data-aviso-paga><Lock className="w-4 h-4 mt-0.5 shrink-0 text-ink-muted" aria-hidden /><span className="min-w-0">{MSG_PAGA_SO_CLASSIFICACAO}</span></p>}
          <AvisoMesFechado mes={conta.mesFechado} />
          {daRecorrencia && <div className="rounded-card border border-surface-border bg-surface-alt/50 p-4 space-y-2" data-alcance-edicao>
            <p className="text-sm font-semibold text-ink flex items-center gap-1.5">
              <Repeat className="w-4 h-4 text-primary-600" /> Esta conta é de uma despesa recorrente
            </p>
            {jaPagaEmParte ? (
              <p className="text-sm text-ink-muted" data-alcance-travado>
                Já tem pagamento registrado: o ajuste vale só para este mês. A regra e as outras ocorrências não mudam.
              </p>
            ) : (
              <>
                <p className="text-sm text-ink-muted">Alcance deste ajuste:</p>
                {ESCOPOS.map((e) => (
                  <label key={e} className="flex items-start gap-2 text-sm cursor-pointer" data-escopo={e}>
                    <input type="radio" name="escopo-edicao" className="mt-1" checked={escopo === e} onChange={() => setEscopo(e)} />
                    <span className="min-w-0">
                      <span className="font-medium text-ink">{ROTULO_ESCOPO[e]}</span>
                      <span className="block text-xs text-ink-muted">{AJUDA_ESCOPO[e]}</span>
                    </span>
                  </label>
                ))}
                {pedeTermino && (
                  <label className="flex flex-wrap items-center gap-2 text-sm text-ink pt-1" data-pede-termino>
                    Termina após
                    <Input type="number" min={1} max={MAX_OCORRENCIAS} className="w-24 text-right tabular-nums" value={ocorrenciasFim}
                      onChange={(e) => setOcorrenciasFim(e.target.value)} data-ocorrencias-fim aria-label="Quantas ocorrências, contando esta" />
                    ocorrências, contando esta
                  </label>
                )}
              </>
            )}
          </div>}
        </div>) : null,
        // FIN-38: a conta antiga cujo fornecedor (texto) não casou com um cadastro: o aviso curto, o nome na ⓘ
        aoLadoDaContraparte: (e) => conta.fornecedorTexto && !e.contraparteId && !conta.paga ? (
          <p className="text-xs text-atencao-texto lg:pt-8 inline-flex items-center gap-1" data-fornecedor-antigo>
            Sem cadastro: escolha o fornecedor
            <Dica rotulo="Fornecedor da conta antiga" texto={`A conta veio com “${conta.fornecedorTexto}”${conta.fornecedorCnpj ? ` (${conta.fornecedorCnpj})` : ""}, que não está nos fornecedores cadastrados.`} />
          </p>
        ) : null,
        fimDasInformacoes: conta.aceitaObra ? <CampoObra valor={projetoId} onChange={setProjetoId} incluir={conta.projetoId} /> : null,
        aoLadoDoVencimento: (
          <FormField label="Previsão de pagamento" name="previsaoPagamento" dica={AJUDA_PREVISAO}>
            <InputData value={previsao} onChange={setPrevisao} aria-label="Previsão de pagamento" />
          </FormField>
        ),
        // id: o "Adicionar boleto" do detalhe abre a edição aqui (#boleto)
        abaixoDaForma: (e) => (
          <div className="space-y-4">
            {comPix(e) && <div className="max-w-xl"><CampoChavePix valor={chavePix} onChange={setChavePix} fornecedorId={contraparteDaDespesa(e.contraparteId).fornecedorId ?? null} /></div>}
            <div id="boleto" className="max-w-xl scroll-mt-20">
              <CampoBoleto valor={boleto} onChange={setBoleto} name="boleto" rotulo="Linha digitável" valorParcela={e.valor} vencimentoParcela={e.vencimento} />
            </div>
          </div>
        ),
      }}
      validarEncaixes={(e) => {
        const c: Record<string, string> = {};
        if (conta.paga) return c;
        // O boleto é conferido aqui também (o dígito errado não chega ao servidor)
        if (boleto.replace(/\D/g, "")) { const b = lerBoleto(boleto); if (!b.ok) c.boleto = `Boleto: ${b.erro}`; }
        if (comPix(e) && chavePix.trim()) { const k = lerChavePix(chavePix); if (!k.ok) c.chavePix = k.erro; }
        if (pedeTermino && !ocorrenciasValidas(Number(ocorrenciasFim))) c.ocorrencias = MSG_TERMINO_INVALIDO;
        return c;
      }}
      extras={(e) => ({
        // A contraparte travada, e a da conta antiga ainda sem escolha, não vão no corpo: a conta segue com a dela
        ...((conta.contraparteTravada || (conta.fornecedorTexto && !e.contraparteId)) && { fornecedorId: undefined, tecnicoId: undefined }),
        ...(conta.aceitaObra && { projetoId: projetoId || null }),
        boleto: boleto.trim() || null,
        ...(comPix(e) && { chavePix: chavePix.trim() || null }),
        previsaoPagamento: previsao || null,
        ...(daRecorrencia && !jaPagaEmParte && { escopo }),
        ...(pedeTermino && { ocorrencias: Number(ocorrenciasFim) }),
      })}
    />
  );
}
