"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { TabelaParcelas, mudarParcela } from "@/components/financeiro/editor-parcelas";
import { somaParcelas, type ParcelaPlano } from "@/lib/financeiro/parcelas";
import {
  MAX_OBSERVACAO_NOTA, MAX_OBSERVACAO_PAGAMENTO, motivoPlanoDaVenda, planoDaVenda, planoNoTotal, vencimentoSugerido,
  type ModoVenda, type SituacaoVenda,
} from "@/lib/orcamentos/venda";
import { naturezaDoPerfil, type PerfilNfe } from "@/lib/nfe/natureza-sugerida";
import { chaveHojeBR } from "@/lib/fuso";
import { LABELS_FORMA_PAGAMENTO, formatarData, formatarMoeda } from "@/lib/utils";

/**
 * NOVA VENDA (23/12, comparada com o Conta Azul): os campos que o formulário do orçamento ganha quando o tipo é Venda
 * avulsa (e a classificação e o pagamento, também na recorrente). As regras puras estão em lib/orcamentos/venda.ts.
 */
export interface VendaInicial {
  dataVenda?: string | null;
  /** A data do orçamento (a da lista); na venda, é a dataVenda */
  dataOrcamento?: string | null;
  naturezaId?: string | null;
  categoriaId?: string | null;
  centroCustoId?: string | null;
  contaBancariaId?: string | null;
  parcelasPlano?: ParcelaPlano[] | null;
  observacaoPagamento?: string | null;
  observacaoNota?: string | null;
}

/** O número (automático) e o vendedor: vêm do servidor (lib/orcamentos/venda-server › vendaParaOFormulario) */
export interface DadosDaVenda {
  codigo: string;
  vendedorId: string | null;
  vendedores: { id: string; nome: string }[];
  podeTrocar: boolean;
  /** As naturezas de operação da NF-e de produto (vazio = o campo não aparece) */
  naturezas?: { id: string; nome: string; tipo: string; destinatario: string | null }[];
}

export function useVenda({ inicial, dados, podeAprovar, retomar, aprovada = false, criarVenda = false, total, parcelas, diaFaturamento }: {
  inicial?: VendaInicial;
  dados?: DadosDaVenda;
  podeAprovar: boolean;
  /** Registro que já existe (ou cópia): abre Em andamento, abrir nunca aprova nada sozinho */
  retomar: boolean;
  /** Editando a venda já aprovada: a situação não muda aqui */
  aprovada?: boolean;
  /** "Criar venda" a partir do orçamento: a data da venda é a de hoje, não a do orçamento */
  criarVenda?: boolean;
  total: number;
  parcelas: number;
  diaFaturamento?: number | null;
}) {
  const [situacao, setSituacao] = useState<SituacaoVenda>(aprovada || (podeAprovar && !retomar) ? "APROVADA" : "EM_ANDAMENTO");
  const [dataVenda, setDataVenda] = useState(inicial?.dataVenda || (!criarVenda && inicial?.dataOrcamento) || chaveHojeBR());
  const [naturezaId, setNaturezaId] = useState(inicial?.naturezaId ?? "");
  const [categoriaId, setCategoriaId] = useState(inicial?.categoriaId ?? "");
  const [centroCustoId, setCentroCustoId] = useState(inicial?.centroCustoId ?? "");
  const [contaBancariaId, setContaBancariaId] = useState(inicial?.contaBancariaId ?? "");
  const [observacaoPagamento, setObservacaoPagamento] = useState(inicial?.observacaoPagamento ?? "");
  const [observacaoNota, setObservacaoNota] = useState(inicial?.observacaoNota ?? "");
  const [vendedorId, setVendedorId] = useState(dados?.vendedorId ?? "");
  // O vencimento sugerido acompanha a data, a condição e o cliente até a pessoa escolher outro
  const [vencimentoEscolhido, setVencimentoEscolhido] = useState<string | null>(inicial?.parcelasPlano?.[0]?.vencimento ?? null);
  const vencimento = vencimentoEscolhido ?? vencimentoSugerido(dataVenda, parcelas, diaFaturamento);
  // Parcelas mexidas uma a uma: valem como estão; se o total da venda muda depois, seguem na proporção
  const [edicao, setEdicao] = useState<{ plano: ParcelaPlano[]; total: number } | null>(
    inicial?.parcelasPlano && inicial.parcelasPlano.length > 1 ? { plano: inicial.parcelasPlano, total: somaParcelas(inicial.parcelasPlano) } : null,
  );
  const plano = useMemo(() => {
    if (edicao && edicao.plano.length === parcelas) return Math.abs(edicao.total - total) < 0.005 ? edicao.plano : planoNoTotal(edicao.plano, total);
    return planoDaVenda(total, parcelas, vencimento);
  }, [edicao, total, parcelas, vencimento]);
  return {
    aprovada, naturezaId, setNaturezaId,
    situacao, setSituacao, dataVenda, setDataVenda, categoriaId, setCategoriaId, centroCustoId, setCentroCustoId, contaBancariaId, setContaBancariaId,
    observacaoPagamento, setObservacaoPagamento, observacaoNota, setObservacaoNota, vendedorId, setVendedorId,
    vencimento, plano, motivoPlano: motivoPlanoDaVenda(total, plano),
    // As datas e os valores voltam a ser os do plano; a forma escolhida em cada parcela continua
    mudarVencimento: (v: string) => {
      setVencimentoEscolhido(v);
      setEdicao(plano.some((p) => p.forma) ? { plano: planoDaVenda(total, parcelas, v).map((p, i) => ({ ...p, forma: plano[i]?.forma ?? null })), total } : null);
    },
    mudarParcela: (i: number, campo: keyof ParcelaPlano, v: string) => setEdicao({ plano: mudarParcela(plano, i, campo, v), total }),
    /** A quantidade mudou: as parcelas voltam a ser iguais */
    refazerParcelas: () => setEdicao(null),
  };
}
export type VendaNaTela = ReturnType<typeof useVenda>;

/** O que vai no corpo do salvar. Orçamento: tudo vazio (a troca de tipo não deixa dado escondido) */
export function corpoDaVenda(v: VendaNaTela, modo: ModoVenda) {
  const venda = modo !== "ORCAMENTO";
  return {
    dataVenda: modo === "AVULSA" ? v.dataVenda || null : null,
    // Orçamento e recorrente: a data do registro (a lista filtra e ordena por ela)
    ...(modo !== "AVULSA" && v.dataVenda && { dataOrcamento: v.dataVenda }),
    naturezaId: (venda && v.naturezaId) || null,
    parcelasPlano: modo === "AVULSA" && v.plano.length ? v.plano : null,
    categoriaId: (venda && v.categoriaId) || null,
    centroCustoId: (venda && v.centroCustoId) || null,
    contaBancariaId: (venda && v.contaBancariaId) || null,
    observacaoPagamento: (venda && v.observacaoPagamento.trim()) || null,
    observacaoNota: (venda && v.observacaoNota.trim()) || null,
  };
}

/** Situação da negociação, Número da venda e Data da venda: a primeira linha das Informações */
export function VendaInformacoes({ venda: v, codigo, podeAprovar }: { venda: VendaNaTela; codigo?: string | null; podeAprovar: boolean }) {
  return (
    <FormGrid cols={3}>
      <FormField label="Situação da negociação" required name="situacaoVenda" valor={v.situacao}
        dica="Aprovada: ao salvar, gera a OS e a cobrança. Em andamento: só grava a venda, sem OS e sem cobrança, até a aprovação.">
        <Select value={v.situacao} onChange={(e) => v.setSituacao(e.target.value as SituacaoVenda)} disabled={v.aprovada} data-situacao-venda>
          <option value="APROVADA" disabled={!podeAprovar}>Aprovada</option>
          <option value="EM_ANDAMENTO">Em andamento</option>
        </Select>
      </FormField>
      <FormField label="Número da venda" dica="Automático, na mesma sequência dos orçamentos. Confirmado ao salvar.">
        <div className="flex h-10 items-center rounded-lg border border-surface-border bg-surface-alt/60 px-3 text-sm font-mono font-medium text-ink" data-numero-venda>
          {codigo || "Automático"}
        </div>
      </FormField>
      <FormField label="Data da venda" required name="dataVenda" valor={v.dataVenda} dica="Vira a competência da conta a receber.">
        <InputData value={v.dataVenda} onChange={v.setDataVenda} aria-label="Data da venda" />
      </FormField>
    </FormGrid>
  );
}

/** O vendedor: quem cria; outro só com Orçamentos › Trocar vendedor. No registro salvo, troca-se na tela do orçamento */
export function CampoVendedor({ venda: v, dados, novo }: { venda: VendaNaTela; dados: DadosDaVenda; novo: boolean }) {
  const travado = !novo || !dados.podeTrocar;
  return (
    <FormField label="Vendedor responsável" name="vendedorId" valor={v.vendedorId}
      dica={novo ? "Quem recebe a comissão. Escolher outra pessoa pede a permissão Orçamentos › Trocar vendedor." : "A troca é feita no registro salvo, em Trocar vendedor, com o motivo."}>
      <Select value={v.vendedorId} onChange={(e) => v.setVendedorId(e.target.value)} disabled={travado} data-vendedor-venda>
        {!v.vendedorId && <option value="">Sem vendedor</option>}
        {dados.vendedores.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
      </Select>
    </FormField>
  );
}

export function VendaClassificacao({ venda: v, dados, novo }: { venda: VendaNaTela; dados?: DadosDaVenda; novo: boolean }) {
  return (
    <div className="card-padded" data-classificacao-venda>
      <FormSection title="Classificação">
        <FormGrid cols={3}>
          <FormField label="Categoria financeira" name="categoriaId" valor={v.categoriaId} dica="A categoria da conta a receber. Em branco, vale a categoria padrão de Categorias financeiras.">
            <SeletorCategoria tipo="RECEITA" valor={v.categoriaId} onChange={v.setCategoriaId} vazio="Categoria padrão" nome="categoriaId" />
          </FormField>
          {dados && <CampoVendedor venda={v} dados={dados} novo={novo} />}
          <FormField label="Centro de custo" name="centroCustoId" valor={v.centroCustoId}>
            <SeletorCadastro entidade="centros-custo" valor={v.centroCustoId} vazio="Sem centro de custo" onChange={(id) => v.setCentroCustoId(id)} nome="centroCustoId" />
          </FormField>
        </FormGrid>
      </FormSection>
    </div>
  );
}

/** Forma, conta, condição, vencimento e parcelas. Na recorrente, só a forma e a conta: a condição é a do contrato */
export function VendaPagamento({ venda: v, avulsa, forma, onForma, parcelas, onParcelas, opcoesParcelas, total, erroPlano }: {
  venda: VendaNaTela; avulsa: boolean;
  /** O texto gravado (o do documento); fora da lista, continua como opção */
  forma: string; onForma: (texto: string) => void;
  parcelas: number; onParcelas: (n: number) => void; opcoesParcelas: number[];
  total: number;
  /** O erro do salvar (parcelas que não somam o total, sem vencimento) */
  erroPlano?: string | null;
}) {
  const [aberto, setAberto] = useState(false);
  const formas = Object.values(LABELS_FORMA_PAGAMENTO);
  const n = v.plano.length;
  return (
    <div className="card-padded" data-pagamento-venda>
      <FormSection title="Informações de pagamento">
        <FormGrid cols={avulsa ? 2 : 3}>
          <FormField label="Forma de pagamento" name="formaPagamento" valor={forma}>
            <Select value={forma} onChange={(e) => onForma(e.target.value)} data-forma-venda>
              <option value="">Não definida</option>
              {forma && !formas.includes(forma) && <option value={forma}>{forma}</option>}
              {formas.map((f) => <option key={f} value={f}>{f}</option>)}
            </Select>
          </FormField>
          <FormField label="Conta de recebimento" name="contaBancariaId" valor={v.contaBancariaId}>
            <SeletorCadastro entidade="contas-bancarias" valor={v.contaBancariaId} vazio="Não definida" onChange={(id) => v.setContaBancariaId(id)} nome="contaBancariaId" />
          </FormField>
          {avulsa && (
            <FormField label="Condição de pagamento" required name="parcelas" valor={parcelas}>
              <Select value={String(parcelas)} onChange={(e) => { onParcelas(Number(e.target.value)); v.refazerParcelas(); }} data-parcelas-orcamento>
                <option value="1">À vista</option>
                {opcoesParcelas.map((q) => <option key={q} value={q}>{q} parcelas mensais</option>)}
              </Select>
            </FormField>
          )}
          {avulsa && (
            <FormField label={parcelas > 1 ? "Primeiro vencimento" : "Vencimento"} required name="parcelasPlano" valor={v.vencimento} error={erroPlano ?? undefined}
              dica="Sugerido pelo dia de faturamento do cliente. Sem o dia no cadastro: a data da venda à vista, ou 30 dias depois na parcelada.">
              <InputData value={v.vencimento} onChange={v.mudarVencimento} aria-label={parcelas > 1 ? "Primeiro vencimento" : "Vencimento"} />
            </FormField>
          )}
        </FormGrid>
        {avulsa && n > 1 && (
          <div className="space-y-2" data-parcelas-da-venda={n}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-ink-muted" data-resumo-parcelas>
                {n} parcelas, de {formatarData(v.plano[0].vencimento)} a {formatarData(v.plano[n - 1].vencimento)}. Última: {formatarMoeda(v.plano[n - 1].valor)}
              </p>
              <Button type="button" variant="secondary" size="sm" aria-expanded={aberto} onClick={() => setAberto((a) => !a)} data-editar-parcelas>
                {aberto ? "Ocultar parcelas" : "Editar parcelas"}
              </Button>
            </div>
            {(aberto || !!erroPlano) && <div className="max-w-2xl"><TabelaParcelas plano={v.plano} total={total} onMudar={v.mudarParcela} comForma /></div>}
          </div>
        )}
      </FormSection>
    </div>
  );
}

/** Um bloco que abre e fecha (o que se usa pouco fica fechado, como no Conta Azul). Já preenchido, abre aberto */
export function BlocoRecolhido({ titulo, aberto = false, dado, children }: { titulo: string; aberto?: boolean; dado: string; children: ReactNode }) {
  const [abriu, setAbriu] = useState(aberto);
  return (
    <details className="card group" open={abriu} onToggle={(e) => setAbriu(e.currentTarget.open)} data-bloco-recolhido={dado}>
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-ink sm:px-5 [&::-webkit-details-marker]:hidden">
        {titulo}
        <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-6 px-4 pb-4 sm:px-5 sm:pb-5">{children}</div>
    </details>
  );
}

/**
 * Observações de pagamento e informações fiscais da venda. A natureza de operação (só com produto) vem preenchida com a
 * que combina com o cliente, a mesma que a emissão sugere; escolher outra grava na venda.
 */
export function VendaObservacoes({ venda: v, recorrente, naturezas = [], perfilNfe, comProduto = false }: {
  venda: VendaNaTela; recorrente: boolean; naturezas?: DadosDaVenda["naturezas"]; perfilNfe?: PerfilNfe | null; comProduto?: boolean;
}) {
  const sugerida = naturezaDoPerfil(naturezas, perfilNfe ?? "NAO_CONTRIBUINTE");
  const comNatureza = comProduto && !!sugerida;
  return (
    <>
      <BlocoRecolhido titulo="Observações de pagamento" aberto={!!v.observacaoPagamento} dado="observacoes-pagamento">
        <FormField label="Observações de pagamento" dica={recorrente ? "Vai na observação de cada conta a receber do contrato." : "Vai no documento da venda e na observação da conta a receber."}>
          <Textarea value={v.observacaoPagamento} onChange={(e) => v.setObservacaoPagamento(e.target.value)} rows={3} maxLength={MAX_OBSERVACAO_PAGAMENTO} data-observacao-pagamento />
        </FormField>
      </BlocoRecolhido>
      <BlocoRecolhido titulo="Informações fiscais" aberto={!!v.observacaoNota || !!v.naturezaId} dado="informacoes-fiscais">
        {comNatureza && (
          <FormField label="Natureza de operação" name="naturezaId" valor={v.naturezaId || sugerida.id} dica="Da NF-e de produto. Vem do perfil fiscal do cliente e pode ser trocada aqui ou na emissão.">
            <Select value={v.naturezaId || sugerida.id} onChange={(e) => v.setNaturezaId(e.target.value === sugerida.id ? "" : e.target.value)} data-natureza-venda>
              {v.naturezaId && !naturezas.some((n) => n.id === v.naturezaId) && <option value={v.naturezaId}>Natureza atual (inativa)</option>}
              {naturezas.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
            </Select>
          </FormField>
        )}
        <FormField label="Observações complementares da nota fiscal" dica="Vai no fim da discriminação da NFS-e e nas informações complementares da NF-e.">
          <Textarea value={v.observacaoNota} onChange={(e) => v.setObservacaoNota(e.target.value)} rows={3} maxLength={MAX_OBSERVACAO_NOTA} data-observacao-nota />
        </FormField>
      </BlocoRecolhido>
    </>
  );
}
