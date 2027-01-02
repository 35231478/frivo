import { textoCpfDeQuemAssinou } from "@/lib/publico/cpf-de-quem-assinou";
import { linhaLonga, quebraDaLinha, TextoCorrido } from "@/components/documento/texto-corrido";
import {
  formatarCpfCnpj, formatarData, formatarMoeda, formatarTelefone,
  LABELS_STATUS_MEDICAO, CLASSE_STATUS_MEDICAO, LABELS_TIPO_MEDICAO, nomeMes, cn,
} from "@/lib/utils";
import { numeroFatura, rotuloStatusMedicao } from "@/lib/faturamento/fatura";
import { faturaSemAprovacao } from "@/lib/faturamento/fatura-detalhe";
import { CabecalhoDocumento, EmPartes, RodapeDocumento, semCepSolto } from "@/components/documento/timbre-empresa";
import { CorpoTabela, DOC, LinhaTotal, ValorTotal } from "@/components/documento/estilo-documento";
import { rotuloDocumento } from "@/lib/documento";
import { enderecoEmLinha, quantidadesAlinhadas, valorSemMoeda } from "@/lib/orcamentos/proposta";
import { aPagarDaFatura, textoAliquota, type CampoRetencao } from "@/lib/financeiro/retencoes";
import { detalharRetencoes, type ItemComRetencao } from "@/lib/financeiro/retencao-por-servico";
import type { OrgaoNoDocumento } from "@/lib/contratos/publico";
import type { ParcelaDaFatura } from "@/lib/faturamento/parcelas-da-fatura";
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
    /** Contrato público: por que o órgão descontou (a glosa) */
    glosaMotivo?: string | null;
    /** O valor da nota (bruto − desconto), antes das retenções na fonte */
    valorLiquido: unknown;
    /** Impostos retidos na fonte: com eles, o destaque é o Valor a pagar, igual ao boleto */
    valorRetencoes?: unknown;
    assinadoPor?: string | null;
    assinadoCpf?: string | null;
    assinaturaUrl?: string | null;
    dataAprovacao?: Date | string | null;
    nfNumero?: string | null;
    itens: (ItemDoc & ItemComRetencao)[];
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
  /** Contrato com órgão público: o número e o processo de lá e o fiscal que confere. null/ausente = particular */
  orgao?: OrgaoNoDocumento | null;
  /** Fatura parcelada: cada vencimento e valor (parcelasDaFatura). Vazio = um vencimento só */
  parcelas?: readonly ParcelaDaFatura[];
}

/** Só o que o documento mostra da empresa e do cliente (a ficha não lê a linha inteira) */
const ENDERECO = { endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true } as const;
export const SELECT_EMPRESA_DOCUMENTO = { nome: true, nomeFantasia: true, cnpj: true, email: true, telefone: true, logo: true, ...ENDERECO } as const;
export const SELECT_CLIENTE_DOCUMENTO = { nome: true, nomeFantasia: true, cpfCnpj: true, email: true, telefone: true, ...ENDERECO } as const;

function n(v: unknown): number {
  return typeof v === "number" ? v : Number(v ?? 0);
}

export function MedicaoDocumento({ medicao, empresa, cliente, fatura = false, orgao, parcelas = [] }: MedicaoDocumentoProps) {
  // PC2-12: aberta pelo portal, a medição é a fatura do cliente ("Fatura 9001", sem o prefixo do escritório)
  const comoFatura = !!medicao.avulsa || fatura;
  // O que o total tem a menos que a soma dos itens (o desconto em % já arredondado no centavo)
  const desconto = Math.max(0, Math.round((n(medicao.valorTotal) - n(medicao.valorLiquido)) * 100) / 100);

  // As retenções na fonte saem no documento: o boleto e a conta a receber vêm pelo valor já descontado delas
  const ret = detalharRetencoes(medicao);
  const liquido = n(medicao.valorLiquido);
  const pagar = aPagarDaFatura({ valorLiquido: liquido, valorRetencoes: n(medicao.valorRetencoes) || ret.total });
  const qtds = quantidadesAlinhadas(medicao.itens.map((it) => n(it.quantidade)));
  const enderecoCliente = enderecoEmLinha(cliente);
  const contatoCliente = [cliente.telefone && formatarTelefone(cliente.telefone), cliente.email].filter(Boolean).join(" · ");

  const totais = (
    <section className={cn("mt-4 print:mt-3 py-4 print:py-3 border-t-2 border-primary-500 flex justify-end")}>
      <div className="w-full md:w-96 space-y-1" data-totais-medicao>
        {/* DOC-55: sem desconto, uma linha só ("Total"); bruto e líquido só quando há o que descontar */}
        {desconto > 0 && (
          <>
            <LinhaTotal rotulo="Valor bruto" valor={formatarMoeda(n(medicao.valorTotal))} />
            <LinhaTotal rotulo="Desconto" valor={`− ${formatarMoeda(desconto)}`} desconto />
            {medicao.glosaMotivo && <p className="pl-3 text-xs text-ink-muted [overflow-wrap:anywhere]" data-glosa-documento>Motivo da glosa: {medicao.glosaMotivo}</p>}
          </>
        )}
        {pagar && (
          <>
            <LinhaTotal rotulo="Valor da fatura" valor={formatarMoeda(pagar.fatura)} data-valor-fatura="" />
            <LinhaTotal rotulo="Impostos retidos" valor={`- ${formatarMoeda(pagar.retido)}`} desconto data-impostos-retidos="" />
            {/* Cada imposto, quando a soma deles é o retido gravado (o que gerou a conta) */}
            {ret.total === pagar.retido && (
              <div className="pl-3" data-retencoes-documento>
                {ret.linhas.map((l) => (
                  <LinhaTotal key={l.chave} valor={formatarMoeda(l.valor)}
                    rotulo={`${l.chave === "iss" ? l.rotulo : `${l.rotulo} retido`} (${textoAliquota(l)})`} />
                ))}
              </div>
            )}
          </>
        )}
        <ValorTotal rotulo={pagar ? "Valor a pagar" : desconto > 0 ? "Valor líquido" : "Total"} valor={formatarMoeda(pagar ? pagar.aPagar : liquido)}
          atributos={{ "data-valor-destaque": "", "data-valor-a-pagar": pagar ? "" : undefined }} />
      </div>
    </section>
  );

  return (
    <div className="bg-white">
      {/* Cabeçalho — DOC-09: o único dos documentos. Sem logo, só o nome: nada de quadrado com as iniciais */}
      <div data-cabecalho-medicao>
        <CabecalhoDocumento empresa={empresa} semIniciais rotulo="Fatura" numero={numeroFatura(medicao.numero)}
          titulo="Fatura" emitidoEm={medicao.criadoEm} atributosNumero={{ "data-numero-medicao": true }}>
          {/* "A emitir" é a nota, assunto do escritório: no documento que o cliente recebe, a avulsa sai sem a situação */}
          {!(medicao.avulsa && medicao.status === "PC_RECEBIDO") && <span className={cn("mt-2 inline-flex", CLASSE_STATUS_MEDICAO[medicao.status])}>
            {rotuloStatusMedicao({ ...medicao, semAprovacao: faturaSemAprovacao({ ...medicao, tipoFaturamento: cliente.tipoFaturamento }) }, LABELS_STATUS_MEDICAO)}
          </span>}
        </CabecalhoDocumento>
      </div>

      {/* Referência */}
      <section className={cn("grid grid-cols-1 md:grid-cols-3 gap-4 border-b border-surface-border break-inside-avoid", DOC.secao)}>
        <div className="md:col-span-2 min-w-0">
          <p className={DOC.titulo}>Tipo</p>
          <p className={DOC.destaque}>{medicao.avulsa ? "Faturamento avulso" : LABELS_TIPO_MEDICAO[medicao.tipo] ?? medicao.tipo}</p>
          {medicao.descricao && <p className="text-sm print:text-xs text-ink-muted mt-0.5">{medicao.descricao}</p>}
        </div>
        <dl className="text-sm print:text-xs space-y-1 md:border-l md:border-surface-border md:pl-5">
          {([
            ["Referência", medicao.mes ? `${nomeMes(medicao.mes)}/${medicao.ano}` : null],
            [parcelas.length ? "1º vencimento" : "Vencimento", parcelas.length ? parcelas[0].vencimento : medicao.dataVencimento ? formatarData(medicao.dataVencimento) : null],
            ["Nota fiscal", medicao.nfNumero],
            ["Contrato", orgao?.numero],
            ["Processo", orgao?.processo],
            ["Fiscal", orgao?.fiscal],
          ] as [string, string | null | undefined][]).filter((l) => l[1]).map(([rotulo, valor]) => (
            <div key={rotulo} className="flex justify-between gap-3">
              <dt className="text-ink-muted">{rotulo}</dt>
              <dd className="min-w-0 font-medium text-ink text-right [overflow-wrap:anywhere]">{valor}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Cliente */}
      <section className={cn("border-b border-surface-border break-inside-avoid", DOC.secao)}>
        <p className={DOC.titulo}>Cliente</p>
        <p className={DOC.destaque}>{nomeExibido(cliente)}</p>
        {cliente.nomeFantasia?.trim() && cliente.nomeFantasia.trim() !== cliente.nome.trim() && <p className="text-xs text-ink-muted">{cliente.nome}</p>}
        {cliente.cpfCnpj?.trim() && <p className="text-sm print:text-xs text-ink-muted" data-documento-cliente>{rotuloDocumento(cliente.cpfCnpj)} {formatarCpfCnpj(cliente.cpfCnpj)}</p>}
        {enderecoCliente && <p className="text-sm print:text-xs text-ink-muted">{semCepSolto(enderecoCliente)}</p>}
        {contatoCliente && <p className="text-sm print:text-xs text-ink-muted [overflow-wrap:anywhere]" data-contato-cliente><EmPartes texto={contatoCliente} /></p>}
      </section>

      {/* Itens */}
      <section className="pt-5 print:pt-3.5">
        <p className={DOC.titulo}>Itens</p>
        {/* Celular: a quantidade e o valor unitário vão para baixo da descrição e o total fica à vista (antes a tabela rolava e o escondia) */}
        <div className="overflow-x-auto print:overflow-visible" data-itens-rolagem>
        <table className={DOC.tabela}>
          <thead className="[display:table-header-group]">
            <tr className={DOC.cabecalho}>
              <th scope="col" className={cn(DOC.th, "text-right w-8 print:w-7")}>#</th>
              <th scope="col" className={cn(DOC.th, "text-left")}>Descrição</th>
              <th scope="col" className={cn(DOC.th, "hidden sm:table-cell text-right w-24 print:w-20")}>Quantidade</th>
              <th scope="col" className={cn(DOC.th, "hidden sm:table-cell text-right w-36 print:w-[7.25rem] whitespace-nowrap")}>Valor unitário (R$)</th>
              <th scope="col" className={cn(DOC.th, "text-right w-28 sm:w-32 print:w-[6.25rem]")}>Valor total (R$)</th>
            </tr>
          </thead>
          <CorpoTabela colunas={5} fecho={medicao.itens.length > 0 && totais} partir={linhaLonga(medicao.itens.at(-1)?.descricao, medicao.itens.at(-1)?.observacao)} linhas={medicao.itens.map((it, i) => (
              <tr key={i} className={cn(DOC.linha, DOC.zebra(i), quebraDaLinha(it.descricao, it.observacao))} data-linha-item>
                <td className={cn(DOC.td, DOC.numero, "text-ink-subtle")}>{i + 1}</td>
                <td className={cn(DOC.td, "text-ink [overflow-wrap:anywhere]")}>
                  {it.descricao}
                  <p className="sm:hidden text-xs text-ink-muted tabular-nums" data-qtd-unitario-celular>{qtds[i]} × {formatarMoeda(n(it.valorUnitario))}</p>
                  {it.observacao && <p className="text-[11px] print:text-[10px] leading-snug text-ink-muted italic whitespace-pre-line">{it.observacao}</p>}
                </td>
                <td className={cn(DOC.td, DOC.numero, "hidden sm:table-cell text-ink-muted")} data-qtd>{qtds[i]}</td>
                <td className={cn(DOC.td, DOC.numero, "hidden sm:table-cell text-ink-muted")}>{valorSemMoeda(n(it.valorUnitario))}</td>
                <td className={cn(DOC.td, DOC.numero, "font-medium text-ink")}>{valorSemMoeda(n(it.valorTotal))}</td>
              </tr>
            ))} />
        </table>
        </div>
        {/* Sem item nenhum, o total sai do mesmo jeito */}
        {medicao.itens.length === 0 && totais}
      </section>

      {/* Com a data e o valor de cada uma: só com o 1º vencimento, o total inteiro parecia vencer naquele dia */}
      {parcelas.length > 0 && (
        <section className={cn("border-t border-surface-border break-inside-avoid", DOC.secao)} data-parcelas-fatura>
          <p className={DOC.titulo}>Parcelas</p>
          <table className={DOC.tabela}>
            <thead>
              <tr className={DOC.cabecalho}>
                <th scope="col" className={cn(DOC.th, "text-left")}>Parcela</th>
                <th scope="col" className={cn(DOC.th, "text-left")}>Vencimento</th>
                <th scope="col" className={cn(DOC.th, "text-right")}>Valor (R$)</th>
              </tr>
            </thead>
            <tbody>
              {parcelas.map((p, i) => (
                <tr key={p.numero} className={cn(DOC.linha, DOC.zebra(i))} data-parcela-fatura>
                  <td className={cn(DOC.td, "text-ink tabular-nums")}>{p.numero}/{p.total}</td>
                  <td className={cn(DOC.td, "text-ink tabular-nums")}>{p.vencimento}</td>
                  <td className={cn(DOC.td, DOC.numero, "font-medium text-ink")}>{valorSemMoeda(p.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* Observações */}
      {medicao.observacao && (
        <section className={cn("border-t border-surface-border", DOC.secao)}>
          <p className={DOC.titulo}>Observações</p>
          <TextoCorrido texto={medicao.observacao} className="text-sm print:text-xs text-ink" />
        </section>
      )}

      {/* Aprovação digital */}
      {medicao.assinaturaUrl && (
        <div className="py-5 print:py-3.5 border-t-2 border-success-500 break-inside-avoid">
          <p className={cn(DOC.titulo, "text-success-700")}>Aprovação digital</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1 text-sm print:text-xs">
              <div><span className="text-ink-muted">Aprovado por:</span> <span className="font-semibold text-ink">{medicao.assinadoPor}</span></div>
              {medicao.assinadoCpf && <div><span className="text-ink-muted">CPF:</span> <span className="text-ink">{textoCpfDeQuemAssinou(medicao.assinadoCpf)}</span></div>}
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
      <RodapeDocumento empresa={empresa} documento={`Fatura Nº ${numeroFatura(medicao.numero)}`} />
    </div>
  );
}
