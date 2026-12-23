import { quebraDaLinha } from "@/components/documento/texto-corrido";
import {
  formatarCpfCnpj, formatarData, formatarMoeda, formatarTelefone,
  LABELS_STATUS_MEDICAO, CLASSE_STATUS_MEDICAO, LABELS_TIPO_MEDICAO, nomeMes, cn,
} from "@/lib/utils";
import { numeroFatura, rotuloStatusMedicao } from "@/lib/faturamento/fatura";
import { faturaSemAprovacao } from "@/lib/faturamento/fatura-detalhe";
import { CabecalhoDocumento, RodapeDocumento } from "@/components/documento/timbre-empresa";
import { rotuloDocumento } from "@/lib/documento";
import { enderecoEmLinha, quantidadesAlinhadas } from "@/lib/orcamentos/proposta";
import { aPagarDaFatura, baseRetencoes, calcularRetencoes, retencoesDaMedicao, type CampoRetencao } from "@/lib/financeiro/retencoes";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

interface ItemDoc {
  descricao: string;
  quantidade: unknown;
  valorUnitario: unknown;
  valorTotal: unknown;
  observacao?: string | null;
  /** Produto não entra na base das retenções (baseRetencoes) */
  tipo?: string | null;
}

export interface MedicaoDocumentoProps {
  medicao: {
    numero: string;
    tipo: string;
    status: string;
    /** Fatura avulsa ("Faturar"): aparece como "Fatura AAAA-NNNN" */
    avulsa?: boolean | null;
    mes?: number | null;
    ano?: number | null;
    descricao?: string | null;
    observacao?: string | null;
    criadoEm: Date | string;
    dataVencimento?: Date | string | null;
    /** Para a situação "Liberada" do cliente sem aprovação (faturaSemAprovacao) */
    dataEnvio?: Date | string | null;
    valorTotal: unknown;
    descontoValor: unknown;
    descontoPercent: unknown;
    /** O valor da nota (bruto − desconto), antes das retenções na fonte */
    valorLiquido: unknown;
    /** Impostos retidos na fonte: com eles, o destaque é o Valor a pagar, igual ao boleto */
    valorRetencoes?: unknown;
    assinadoPor?: string | null;
    assinadoCpf?: string | null;
    assinaturaUrl?: string | null;
    dataAprovacao?: Date | string | null;
    nfNumero?: string | null;
    itens: ItemDoc[];
  } & Partial<Record<CampoRetencao, unknown>>;
  empresa: {
    nome: string;
    nomeFantasia?: string | null;
    cnpj: string;
    email?: string | null;
    telefone?: string | null;
    endereco?: string | null;
    numero?: string | null;
    complemento?: string | null;
    bairro?: string | null;
    cidade?: string | null;
    estado?: string | null;
    cep?: string | null;
    logo?: string | null;
  };
  cliente: {
    /** "Com aprovação" ou não: a situação "Liberada" (faturaSemAprovacao) */
    tipoFaturamento?: string | null;
    nome: string;
    nomeFantasia?: string | null;
    cpfCnpj: string | null;
    email?: string | null;
    telefone?: string | null;
    endereco?: string | null;
    numero?: string | null;
    complemento?: string | null;
    bairro?: string | null;
    cidade?: string | null;
    estado?: string | null;
    cep?: string | null;
  };
  /** PC2-12: aberta pelo portal, o cabeçalho diz Fatura com o número sem o prefixo do escritório */
  fatura?: boolean;
}

/** Só o que o documento mostra da empresa e do cliente (a ficha não lê a linha inteira) */
const ENDERECO = { endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true } as const;
export const SELECT_EMPRESA_DOCUMENTO = { nome: true, nomeFantasia: true, cnpj: true, email: true, telefone: true, logo: true, ...ENDERECO } as const;
export const SELECT_CLIENTE_DOCUMENTO = { nome: true, nomeFantasia: true, cpfCnpj: true, email: true, telefone: true, ...ENDERECO } as const;

function n(v: unknown): number {
  return typeof v === "number" ? v : Number(v ?? 0);
}

export function MedicaoDocumento({ medicao, empresa, cliente, fatura = false }: MedicaoDocumentoProps) {
  // PC2-12: aberta pelo portal, a medição é a fatura do cliente ("Fatura 9001", sem o prefixo do escritório)
  const comoFatura = !!medicao.avulsa || fatura;
  // O que o total tem a menos que a soma dos itens (o desconto em % já arredondado no centavo)
  const desconto = Math.max(0, Math.round((n(medicao.valorTotal) - n(medicao.valorLiquido)) * 100) / 100);

  // As retenções na fonte saem no documento: o boleto e a conta a receber vêm pelo valor já descontado delas
  const ret = calcularRetencoes(baseRetencoes(medicao), retencoesDaMedicao(medicao));
  const liquido = n(medicao.valorLiquido);
  const pagar = aPagarDaFatura({ valorLiquido: liquido, valorRetencoes: n(medicao.valorRetencoes) || ret.total });
  const qtds = quantidadesAlinhadas(medicao.itens.map((it) => n(it.quantidade)));
  const enderecoCliente = enderecoEmLinha(cliente);
  const contatoCliente = [cliente.telefone && formatarTelefone(cliente.telefone), cliente.email].filter(Boolean).join(" · ");

  return (
    <div className="bg-white">
      {/* Cabeçalho — DOC-09: o único dos documentos. Sem logo, só o nome: nada de quadrado com as iniciais */}
      <div data-cabecalho-medicao>
        <CabecalhoDocumento empresa={empresa} semIniciais rotulo={comoFatura ? "Fatura" : "Medição"} numero={comoFatura ? numeroFatura(medicao.numero) : medicao.numero}
          titulo={comoFatura ? "Fatura" : "Medição de serviços"} emitidoEm={medicao.criadoEm} atributosNumero={{ "data-numero-medicao": true }}>
          <span className={cn("mt-2 inline-flex", CLASSE_STATUS_MEDICAO[medicao.status])}>
            {rotuloStatusMedicao({ ...medicao, semAprovacao: faturaSemAprovacao({ ...medicao, tipoFaturamento: cliente.tipoFaturamento }) }, LABELS_STATUS_MEDICAO)}
          </span>
        </CabecalhoDocumento>
      </div>

      {/* Referência */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 py-5 border-b border-surface-border">
        <div className="md:col-span-2">
          <p className="text-xs uppercase tracking-wider text-ink-muted">Tipo</p>
          <p className="text-lg font-semibold text-ink">{medicao.avulsa ? "Faturamento avulso" : LABELS_TIPO_MEDICAO[medicao.tipo] ?? medicao.tipo}</p>
          {medicao.descricao && <p className="text-sm text-ink-muted mt-0.5">{medicao.descricao}</p>}
        </div>
        <div className="text-sm space-y-1">
          {medicao.mes && (
            <div className="flex justify-between gap-3">
              <span className="text-ink-muted">Referência:</span>
              <span className="font-medium text-ink">{nomeMes(medicao.mes)}/{medicao.ano}</span>
            </div>
          )}
          {medicao.dataVencimento && (
            <div className="flex justify-between gap-3">
              <span className="text-ink-muted">Vencimento:</span>
              <span className="font-medium text-ink">{formatarData(medicao.dataVencimento)}</span>
            </div>
          )}
          {medicao.nfNumero && (
            <div className="flex justify-between gap-3">
              <span className="text-ink-muted">NF:</span>
              <span className="font-medium text-ink">{medicao.nfNumero}</span>
            </div>
          )}
        </div>
      </div>

      {/* Cliente */}
      <div className="py-5 border-b border-surface-border break-inside-avoid">
        <p className="text-xs uppercase tracking-wider text-ink-muted mb-2">Cliente</p>
        <p className="font-semibold text-ink">{nomeExibido(cliente)}</p>
        {cliente.nomeFantasia?.trim() && cliente.nomeFantasia.trim() !== cliente.nome.trim() && <p className="text-xs text-ink-muted">{cliente.nome}</p>}
        {cliente.cpfCnpj?.trim() && <p className="text-sm text-ink-muted" data-documento-cliente>{rotuloDocumento(cliente.cpfCnpj)} {formatarCpfCnpj(cliente.cpfCnpj)}</p>}
        {enderecoCliente && <p className="text-sm text-ink-muted mt-1">{enderecoCliente}</p>}
        {contatoCliente && <p className="text-sm text-ink-muted [overflow-wrap:anywhere]" data-contato-cliente>{contatoCliente}</p>}
      </div>

      {/* Itens */}
      <div className="py-5">
        <p className="text-xs uppercase tracking-wider text-ink-muted mb-3 break-after-avoid">Itens</p>
        {/* Celular: Qtd e Unitário vão para baixo da descrição e o Total fica à vista (antes a tabela rolava e o escondia) */}
        <div className="overflow-x-auto print:overflow-visible" data-itens-rolagem>
        <table className="w-full text-sm print:text-[11px]">
          <thead className="[display:table-header-group]">
            <tr className="bg-surface-alt border-b border-surface-border print:[print-color-adjust:exact]">
              <th className="text-left px-3 py-2 font-semibold text-ink-muted text-xs uppercase">Descrição</th>
              <th className="hidden sm:table-cell text-right px-3 py-2 font-semibold text-ink-muted text-xs uppercase w-16">Qtd</th>
              <th className="hidden sm:table-cell text-right px-3 py-2 font-semibold text-ink-muted text-xs uppercase w-28">Unitário</th>
              <th className="text-right px-3 py-2 font-semibold text-ink-muted text-xs uppercase w-24 sm:w-32">Total</th>
            </tr>
          </thead>
          <tbody>
            {medicao.itens.map((it, i) => (
              <tr key={i} className={`border-b border-surface-border ${quebraDaLinha(it.descricao)}`} data-linha-item>
                <td className="px-3 py-2.5 print:py-1.5 text-ink [overflow-wrap:anywhere]">
                  {it.descricao}
                  <p className="sm:hidden text-xs text-ink-muted tabular-nums" data-qtd-unitario-celular>{qtds[i]} × {formatarMoeda(n(it.valorUnitario))}</p>
                  {it.observacao && <p className="text-xs text-ink-muted italic">{it.observacao}</p>}
                </td>
                <td className="hidden sm:table-cell px-3 py-2.5 print:py-1.5 text-right tabular-nums text-ink-muted whitespace-nowrap" data-qtd>{qtds[i]}</td>
                <td className="hidden sm:table-cell px-3 py-2.5 print:py-1.5 text-right tabular-nums text-ink-muted whitespace-nowrap">{formatarMoeda(n(it.valorUnitario))}</td>
                <td className="px-3 py-2.5 print:py-1.5 text-right tabular-nums font-semibold text-ink whitespace-nowrap">{formatarMoeda(n(it.valorTotal))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      {/* Totais */}
      <div className="py-5 border-t-2 border-primary-500 flex justify-end break-inside-avoid">
        <div className="w-full md:w-96 space-y-2" data-totais-medicao>
          {/* DOC-55: sem desconto, uma linha só ("Total"); bruto e líquido só quando há o que descontar */}
          {desconto > 0 && (
            <>
              <div className="flex justify-between text-sm">
                <span className="text-ink-muted">Valor bruto</span>
                <span className="tabular-nums text-ink">{formatarMoeda(n(medicao.valorTotal))}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-ink-muted">Desconto</span>
                <span className="tabular-nums text-atrasado">− {formatarMoeda(desconto)}</span>
              </div>
            </>
          )}
          {pagar && (
            <>
              <div className="flex justify-between text-sm" data-valor-fatura>
                <span className="text-ink-muted">Valor da fatura</span>
                <span className="tabular-nums text-ink">{formatarMoeda(pagar.fatura)}</span>
              </div>
              <div className="flex justify-between text-sm" data-impostos-retidos>
                <span className="text-ink-muted">Impostos retidos</span>
                <span className="tabular-nums text-atrasado">- {formatarMoeda(pagar.retido)}</span>
              </div>
              {/* Cada imposto, quando a soma deles é o retido gravado (o que gerou a conta) */}
              {ret.total === pagar.retido && (
                <div className="space-y-1 pl-3" data-retencoes-documento>
                  {ret.linhas.map((l) => (
                    <div key={l.chave} className="flex justify-between gap-3 text-xs text-ink-muted">
                      <span>{l.chave === "iss" ? l.rotulo : `${l.rotulo} retido`} ({l.aliquota.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%)</span>
                      <span className="tabular-nums whitespace-nowrap">{formatarMoeda(l.valor)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          <div className={desconto > 0 || pagar ? "flex justify-between pt-2 border-t-2 border-success-500/40" : "flex justify-between"}>
            <span className="text-sm font-bold uppercase tracking-wider text-ink-muted">{pagar ? "Valor a pagar" : desconto > 0 ? "Valor líquido" : "Total"}</span>
            <span className="text-2xl font-bold tabular-nums text-success-700" data-valor-destaque data-valor-a-pagar={pagar ? "" : undefined}>{formatarMoeda(pagar ? pagar.aPagar : liquido)}</span>
          </div>
        </div>
      </div>

      {/* Observações */}
      {medicao.observacao && (
        <div className="py-5 border-t border-surface-border">
          <p className="text-xs uppercase tracking-wider text-ink-muted mb-2">Observações</p>
          <p className="text-sm text-ink whitespace-pre-wrap">{medicao.observacao}</p>
        </div>
      )}

      {/* Aprovação digital */}
      {medicao.assinaturaUrl && (
        <div className="py-5 border-t-2 border-success-500 break-inside-avoid">
          <p className="text-xs uppercase tracking-wider text-success-700 mb-2 font-bold">Aprovação digital</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1 text-sm">
              <div><span className="text-ink-muted">Aprovado por:</span> <span className="font-semibold text-ink">{medicao.assinadoPor}</span></div>
              {medicao.assinadoCpf && <div><span className="text-ink-muted">CPF:</span> <span className="text-ink">{formatarCpfCnpj(medicao.assinadoCpf)}</span></div>}
              {medicao.dataAprovacao && <div><span className="text-ink-muted">Data:</span> <span className="text-ink">{formatarData(medicao.dataAprovacao, "dd/MM/yyyy 'às' HH:mm")}</span></div>}
            </div>
            <div className="border-2 border-dashed border-success-500/50 rounded-lg p-2 bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={medicao.assinaturaUrl} alt="Assinatura digital" className="w-full h-24 object-contain" />
              <p className="text-center text-[10px] text-ink-subtle mt-1">Assinatura digital</p>
            </div>
          </div>
        </div>
      )}

      {/* DOC-09: o rodapé único */}
      <RodapeDocumento empresa={empresa}>{comoFatura ? "Fatura" : "Medição"} Nº {comoFatura ? numeroFatura(medicao.numero) : medicao.numero}</RodapeDocumento>
    </div>
  );
}
