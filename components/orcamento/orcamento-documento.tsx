import { textoCpfDeQuemAssinou } from "@/lib/publico/cpf-de-quem-assinou";
import { linhaLonga, quebraDaLinha, TextoCorrido } from "@/components/documento/texto-corrido";
import { MarcaCancelado } from "@/components/orcamento/marca-cancelado";
import { CabecalhoDasFolhas, nomeDaFolha, CabecalhoDocumento, EmPartes, RodapeDocumento, semCepSolto } from "@/components/documento/timbre-empresa";
import { CorpoTabela, DOC, ValorTotal } from "@/components/documento/estilo-documento";
import { EditarLinhaOrcamento } from "@/components/orcamento/editar-linha-orcamento";
import { formatarCpfCnpj, formatarData, formatarMoeda, formatarTelefone, cn, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { descontosGravados, descontosNoDocumento, partesDosServicos } from "@/lib/orcamentos/desconto-pavimento";
import { mesmoNome, emOrdem, linhasComFaixas, temGrupos, type Faixa } from "@/lib/orcamentos/grupos";
import { calcularOrcamento, round2, versaoCliente, type EntradaCalculo, type TipoDesconto } from "@/lib/orcamentos/calculo";
import { PLANILHA } from "@/lib/planilha";
import { lerPlano, planoQueOClienteLe } from "@/lib/orcamentos/venda";
import { CLASSE_ETAPA, LABELS_ETAPA, etapaCiclo } from "@/lib/orcamentos/ciclo";
import { linhasDadosBancarios } from "@/lib/orcamentos/dados-bancarios";
import {
  quantidadesAlinhadas, valorSemMoeda,
  destinatarioOrcamento, linhasCondicoes, linhasNaoIncluso, normasDoDocumento, numeroFormalOrcamento, partesItemDocumento, textoArt,
  type ContatoPara, type UnidadePara,
} from "@/lib/orcamentos/proposta";
import {
  materiaisNoDocumento, opcoesDoDocumento, osDoDocumento,
  type MaterialDocumento, type MaterialOrcamentoEntrada, type OpcoesDocumentoOrcamento, type OsVinculadaComLink,
} from "@/lib/orcamentos/documento-opcoes";
import { formatarQtd } from "@/lib/estoque/regras";
import { registroCompletoRt } from "@/lib/rt/registro";
import { formaPagamentoDoDocumento } from "@/lib/orcamentos/condicao-pagamento";

export interface ItemDoc {
  /** Presentes quando o documento vem do banco (a edição da linha no detalhe do orçamento usa) */
  id?: string;
  materialId?: string | null;
  valorBase?: unknown;
  valorManual?: boolean | null;
  descricao: string;
  quantidade: unknown;
  valorUnitario: unknown;
  valorTotal: unknown;
  observacao?: string | null;
  /** Vínculo com o catálogo: separa "Nome — descrição cadastrada" em nome (destaque) + descrição (discreta) */
  servicoId?: string | null;
  produtoId?: string | null;
  servico?: { nome: string } | null;
  produto?: { nome: string } | null;
  /** Pavimento e ambiente, opcionais, e a posição gravada (lib/orcamentos/grupos) */
  pavimento?: string | null;
  ambiente?: string | null;
  ordem?: number | null;
  /** Leva D: materiais do serviço (sem custo — ver SELECT_MATERIAL_DOCUMENTO); só aparecem com a opção ligada */
  materiais?: MaterialOrcamentoEntrada[] | null;
}

/**
 * Texto do item no documento, em hierarquia: nome (destaque, como sempre) → descrição cadastrada (linha
 * de baixo, menor e cinza) → observação do item (menor, cinza, itálico; sem rótulo: o itálico já a distingue). Item digitado à mão
 * fica como estava (tudo é o nome).
 */
export function TextoItemDocumento({ item }: { item: ItemDoc }) {
  const { nome, detalhe } = partesItemDocumento(item.descricao, {
    vinculado: !!(item.servicoId || item.produtoId), nome: item.servico?.nome ?? item.produto?.nome,
  });
  const obs = (item.observacao ?? "").trim();
  return (
    <>
      <span className="text-ink" data-nome-item>{nome}</span>
      {detalhe && <p className="mt-0.5 text-[11px] print:text-[10px] leading-snug text-ink-muted whitespace-pre-line" data-descricao-item>{detalhe}</p>}
      {obs && (
        <p className="mt-0.5 text-[11px] print:text-[10px] leading-snug text-ink-muted italic whitespace-pre-line" data-observacao-item>
          {obs}
        </p>
      )}
    </>
  );
}

/** Anexo da proposta já com o link (público ou interno) — ver lib/orcamentos/documento-server.ts */
export interface AnexoDocumento {
  id: string;
  tipo: "FOTO" | "ARQUIVO";
  nome: string;
  mime: string;
  tamanho: number;
  legenda: string | null;
  origem: string | null;
  url: string;
}

export interface OrcamentoDocumentoProps {
  orcamento: {
    codigo: string;
    nome: string;
    status: string;
    descricao?: string | null;
    observacao?: string | null;
    validadeEm?: Date | string | null;
    /** Nova venda (23/12): com a data, o documento é o da venda, e não o da proposta */
    dataVenda?: Date | string | null;
    observacaoPagamento?: string | null;
    /** Os vencimentos da venda ([{ vencimento, valor }]) */
    parcelasPlano?: unknown;
    /** Prazo de execução dos serviços e forma de pagamento (texto curto); vazios não aparecem */
    prazoExecucao?: string | null;
    formaPagamento?: string | null;
    /** Venda avulsa em parcelas: a forma de pagamento do documento diz as parcelas */
    parcelas?: number | null;
    /** Garantias, "não incluso" e normas (proposta corporativa); vazios = o bloco não aparece */
    garantiaServico?: string | null;
    garantiaPecas?: string | null;
    naoIncluso?: string | null;
    normas?: string[] | null;
    artNumero?: string | null;
    responsavelTecnico?: { nome: string; crea?: string | null; formacao?: string | null; registroUf?: string | null; rnp?: string | null } | null;
    unidade?: UnidadePara | null;
    contatoCliente?: ContatoPara | null;
    criadoEm: Date | string;
    enviadoEm?: Date | string | null;
    visualizadoEm?: Date | string | null;
    assinadoEm?: Date | string | null;
    assinadoPor?: string | null;
    assinadoCpf?: string | null;
    assinaturaUrl?: string | null;
    totalServicos: unknown;
    totalProdutos: unknown;
    descontoServicos?: unknown;
    tipoDescontoServicos?: string | null;
    descontoProdutos?: unknown;
    tipoDescontoProdutos?: string | null;
    /** Desconto por pavimento (lib/orcamentos/desconto-pavimento) */
    descontosPavimento?: unknown;
    issAliquota?: unknown;
    totalGeral: unknown;
    servicos: ItemDoc[];
    produtos: ItemDoc[];
    /** Parte 18c: as despesas (deslocamento, estadia...). Sem desconto e sem ISS */
    despesas?: ItemDoc[] | null;
    /** Para filtrar as OS vinculadas pela mesma empresa */
    empresaId?: string | null;
    /**
     * OS vinculadas ao orçamento: o número aparece no cabeçalho do documento e é link para a "versão do cliente"
     * da OS (relatório GERAL, público com token) quando ela existe — nunca um endereço interno
     */
    ordensServico?: OsVinculadaComLink[] | null;
    /** "Mostrar materiais ao cliente" (Leva D; ligado por padrão desde o "Orçamento E"). Só a lista, nunca valor */
    mostrarMateriais?: boolean | null;
    /** "Orçamento E2": como os materiais entram na cobrança deste orçamento (INCLUSO | A_PARTE) */
    cobrancaMateriais?: string | null;
  };
  empresa: {
    nome: string;
    nomeFantasia?: string | null;
    cnpj: string;
    inscricaoEstadual?: string | null;
    inscricaoMunicipal?: string | null;
    email?: string | null;
    telefone?: string | null;
    celular?: string | null;
    site?: string | null;
    logo?: string | null;
    endereco?: string | null;
    numero?: string | null;
    complemento?: string | null;
    bairro?: string | null;
    cidade?: string | null;
    estado?: string | null;
    cep?: string | null;
    /** Dados bancários do cadastro da empresa (sem conta e sem PIX, o bloco não aparece) */
    bancoNome?: string | null;
    bancoAgencia?: string | null;
    bancoConta?: string | null;
    bancoTipoConta?: string | null;
    bancoTitular?: string | null;
    pixChave?: string | null;
  };
  cliente: {
    nome: string;
    nomeFantasia?: string | null;
    cpfCnpj: string | null;
    inscricaoEstadual?: string | null;
    contato?: string | null;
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
  /** Fotos e arquivos que vão junto com a proposta */
  anexos?: AnexoDocumento[];
  variante?: "completa" | "compacta";
  /**
   * "cliente" (link público/impressão): ISS EMBUTIDO nos preços dos serviços, sem linha própria, com a
   * nota discreta "valores com impostos inclusos". "interna" (tela do escritório): ISS em linha própria,
   * status e observações internas.
   */
  versao?: "cliente" | "interna";
  /**
   * Detalhe do orçamento (tela do escritório): cada linha ganha o lápis de "Editando este item do orçamento"
   * — ou o cadeado com o motivo, quando o orçamento não se edita mais. Some na impressão.
   */
  /** `naTabela`: as chaves do catálogo (lib/precos/trava-tabela › chaveCatalogo) que estão na tabela do cliente */
  edicaoLinhas?: { orcamentoId: string; faturado: boolean; naTabela?: string[] };
}

function n(v: unknown): number {
  return typeof v === "number" ? v : Number(v ?? 0);
}

const FORMATOS = { doc: formatarCpfCnpj, tel: formatarTelefone };

/** Título de seção do documento: não fica sozinho no pé da página (vai junto com o conteúdo) */
function Rotulo({ children }: { children: React.ReactNode }) {
  return <p className={DOC.titulo}>{children}</p>;
}

function tamanhoLegivel(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function OrcamentoDocumento({ orcamento, empresa, cliente, anexos = [], variante = "completa", versao = "cliente", edicaoLinhas }: OrcamentoDocumentoProps) {
  const edicao = edicaoLinhas ? { ...edicaoLinhas, status: orcamento.status } : undefined;
  // Mesmo cálculo da tela e do servidor (lib/orcamentos/calculo.ts), a partir do que está gravado
  const entrada: EntradaCalculo = {
    servicos: orcamento.servicos, produtos: orcamento.produtos,
    descontoServicos: orcamento.descontoServicos, tipoDescontoServicos: (orcamento.tipoDescontoServicos ?? "VALOR") as TipoDesconto,
    descontoProdutos: orcamento.descontoProdutos, tipoDescontoProdutos: (orcamento.tipoDescontoProdutos ?? "VALOR") as TipoDesconto,
    issAliquota: orcamento.issAliquota,
    despesas: orcamento.despesas ?? [],
  };
  const despesas = orcamento.despesas ?? [];
  const t = calcularOrcamento(entrada);
  const banco = linhasDadosBancarios(empresa, formatarCpfCnpj);
  const doPavimento = descontosGravados(orcamento.descontosPavimento, orcamento.servicos, orcamento.produtos);
  const vc = versao === "cliente" ? versaoCliente(entrada, doPavimento ? partesDosServicos(doPavimento, orcamento.servicos, orcamento.produtos) : undefined) : null;
  const grupoServicos: GrupoDoc = vc
    ? { itens: vc.servicos, subtotal: vc.subtotalServicos, desconto: vc.descontoServicos, arredondamento: vc.arredondamentoServicos, total: vc.totalServicos, partesDoDesconto: vc.partesDoDesconto }
    : { itens: orcamento.servicos.map((s) => ({ quantidade: n(s.quantidade), valorUnitario: n(s.valorUnitario), valorTotal: n(s.valorTotal) })), subtotal: t.subtotalServicos, desconto: t.descontoServicos, total: t.totalServicos, issAliquota: t.issAliquota, valorIss: t.valorIss };
  const grupoProdutos: GrupoDoc = vc
    ? { itens: vc.produtos, subtotal: vc.subtotalProdutos, desconto: vc.descontoProdutos, total: vc.totalProdutos }
    : { itens: orcamento.produtos.map((p) => ({ quantidade: n(p.quantidade), valorUnitario: n(p.valorUnitario), valorTotal: n(p.valorTotal) })), subtotal: t.subtotalProdutos, desconto: t.descontoProdutos, total: t.totalProdutos };
  const grupoDespesas: GrupoDoc = vc
    ? { itens: vc.despesas, subtotal: vc.totalDespesas, desconto: 0, total: vc.totalDespesas }
    : { itens: despesas.map((d) => ({ quantidade: n(d.quantidade), valorUnitario: n(d.valorUnitario), valorTotal: n(d.valorTotal) })), subtotal: t.totalDespesas, desconto: 0, total: t.totalDespesas };
  const agrupado = temGrupos([...orcamento.servicos, ...orcamento.produtos]);
  const qtdGrupos = [orcamento.servicos, orcamento.produtos, despesas].filter((l) => l.length > 0).length;

  const para = destinatarioOrcamento(cliente, orcamento.unidade, orcamento.contatoCliente, FORMATOS);
  // Com entrada, o cliente lê as datas e os valores como a cobrança vai sair (a mesma conta do Faturar)
  const comEntrada = planoQueOClienteLe(orcamento);
  const condicoes = linhasCondicoes({
    prazoExecucao: orcamento.prazoExecucao, formaPagamento: formaPagamentoDoDocumento(orcamento.formaPagamento, orcamento.parcelas, comEntrada),
    garantiaServico: orcamento.garantiaServico, garantiaPecas: orcamento.garantiaPecas,
    validadeEm: orcamento.validadeEm ? formatarData(orcamento.validadeEm) : null,
  });
  const vencimentos = comEntrada ?? (orcamento.dataVenda ? lerPlano(orcamento.parcelasPlano) ?? [] : []);
  // "Condições" só aparece com prazo/pagamento/garantia; a validade sozinha já está no cabeçalho
  const temCondicoes = vencimentos.length > 0 || condicoes.some((c) => c.chave !== "validade");
  const naoIncluso = linhasNaoIncluso(orcamento.naoIncluso);
  const normas = normasDoDocumento(orcamento.normas);
  const rt = orcamento.responsavelTecnico;
  const osDoc = osDoDocumento(orcamento.ordensServico, orcamento.empresaId);
  const opcoes = opcoesDoDocumento(orcamento);
  const fotos = anexos.filter((a) => a.tipo === "FOTO");
  const arquivos = anexos.filter((a) => a.tipo === "ARQUIVO");

  // O total geral vai dentro da tabela do último grupo: sai sempre na folha da última linha
  const totalGeral = (
    <section className="mt-4 print:mt-3 py-4 print:py-3 border-t-2 border-primary-500 flex justify-end break-inside-avoid" data-totais-documento>
      <div className="w-full md:w-80 space-y-1.5 text-sm print:text-xs">
        {/* DOC-51: sem "Total serviços / Total produtos" aqui: cada grupo já fecha com o seu subtotal logo acima */}
        {/* Destacado e sóbrio: fundo leve da identidade, valor no tom primário (nada de verde gigante) */}
        <ValorTotal rotulo="Total geral" valor={formatarMoeda(t.totalGeral)} atributos={{ "data-total-geral": "" }} />
        {vc?.impostosInclusos && (
          <p className="text-right text-[11px] text-ink-subtle" data-impostos-inclusos>Valores com impostos inclusos.</p>
        )}
        {versao === "interna" && t.valorIss > 0 && (
          <p className="text-right text-[11px] text-ink-subtle print:hidden">Versão interna: no documento do cliente o ISS vem embutido nos preços dos serviços.</p>
        )}
      </div>
    </section>
  );
  const ultimoGrupo = despesas.length ? "despesas" : orcamento.produtos.length ? "produtos" : "serviços";

  const nomeDocumento = `${orcamento.dataVenda ? "Venda" : "Orçamento"} Nº ${numeroFormalOrcamento(orcamento.codigo)}`;
  const folha = nomeDaFolha(numeroFormalOrcamento(orcamento.codigo));

  return (
    <div className="bg-white text-ink print:text-[12px]" data-documento-orcamento={versao} data-folha={folha}>
      <CabecalhoDasFolhas empresa={empresa} documento={nomeDocumento} cliente={para.razaoSocial} folha={folha} />
      <MarcaCancelado status={orcamento.status} />
      {/* Timbre: logo, razão social, CNPJ/IE/IM, endereço e contatos — do cadastro da empresa */}
      {/* DOC-09: o cabeçalho único dos documentos (rótulo e número, "Emitido em" e o título no centro) */}
      <CabecalhoDocumento empresa={empresa} rotulo={orcamento.dataVenda ? "Venda" : "Orçamento"} numero={numeroFormalOrcamento(orcamento.codigo)} titulo={orcamento.dataVenda ? "Pedido de venda" : "Proposta comercial"}
        emitidoEm={orcamento.criadoEm} atributosNumero={{ "data-numero-orcamento": true }}>
        {versao === "interna" && (
          <span className={cn("mt-2 inline-flex", CLASSE_ETAPA[etapaCiclo(orcamento)])} data-etapa-documento>
            {LABELS_ETAPA[etapaCiclo(orcamento)]}
          </span>
        )}
      </CabecalhoDocumento>

      {/* Para: (cliente destinatário) + datas */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5 py-5 print:py-3.5 border-b border-surface-border break-inside-avoid">
        <div className="md:col-span-2 min-w-0" data-para>
          <Rotulo>Para</Rotulo>
          {/* Hierarquia: razão social em destaque; documentos numa linha; A/C e local alinhados */}
          <p className="text-[15px] print:text-[13px] font-bold text-ink leading-snug" data-para-razao>{para.razaoSocial}</p>
          {para.nomeFantasia && <p className="text-xs text-ink-muted leading-snug">{para.nomeFantasia}</p>}
          {para.documentos && <p className="text-xs text-ink-muted tabular-nums mt-0.5" data-para-documentos>{para.documentos}</p>}
          {(para.aosCuidados || para.contato || para.unidade || para.endereco) && (
            <dl className="mt-2.5 grid grid-cols-[4.25rem_1fr] gap-x-2 gap-y-1.5 text-xs leading-snug">
              {(para.aosCuidados || para.contato) && (
                <>
                  <dt className="text-ink-muted text-xs">{para.aosCuidados ? "A/C" : "Contato"}</dt>
                  <dd className="min-w-0" {...(para.aosCuidados ? { "data-para-ac": "" } : {})}>
                    {para.aosCuidados && <span className="block font-medium text-ink">{para.aosCuidados}</span>}
                    {para.contato && <span className="block text-ink-muted [overflow-wrap:anywhere]"><EmPartes texto={para.contato} /></span>}
                  </dd>
                </>
              )}
              {(para.unidade || para.endereco) && (
                <>
                  <dt className="text-ink-muted text-xs">Local</dt>
                  <dd className="min-w-0" data-para-endereco>
                    {para.unidade && <span className="block font-medium text-ink">{para.unidade}</span>}
                    {para.endereco && <span className="block text-ink-muted">{semCepSolto(para.endereco)}</span>}
                  </dd>
                </>
              )}
            </dl>
          )}
        </div>
        <dl className="text-sm print:text-xs space-y-1 md:border-l md:border-surface-border md:pl-5">
          {orcamento.dataVenda && (
            <div className="flex justify-between gap-3" data-data-venda-documento>
              <dt className="text-ink-muted">Data da venda</dt>
              <dd className="font-medium text-ink">{formatarData(orcamento.dataVenda)}</dd>
            </div>
          )}
          {orcamento.validadeEm && (
            <div className="flex justify-between gap-3" data-validade-documento>
              <dt className="text-ink-muted">Válido até</dt>
              <dd className="font-medium text-ink">{formatarData(orcamento.validadeEm)}</dd>
            </div>
          )}
          {osDoc.length > 0 && (
            <div className="flex justify-between gap-3" data-os-documento>
              {/* DOC-11: o número já começa com "OS-": o rótulo por extenso, sem o "OS OS-1180" */}
              <dt className="text-ink-muted">{osDoc.length > 1 ? "Ordens de serviço" : "Ordem de serviço"}</dt>
              <dd className="font-medium text-ink font-mono text-right [overflow-wrap:anywhere]">
                {/* Com a versão do cliente da OS: o número é link (no PDF também — o navegador grava o endereço completo) */}
                {osDoc.map((os, i) => (
                  <span key={os.numero}>
                    {i > 0 && ", "}
                    {os.href ? (
                      <a href={os.href} target="_blank" rel="noopener" className="text-primary-600 underline decoration-dotted underline-offset-2 hover:decoration-solid" data-link-os title="Abrir a OS (versão do cliente)">{os.numero}</a>
                    ) : os.numero}
                  </span>
                ))}
              </dd>
            </div>
          )}
        </dl>
      </section>

      {/* Objeto */}
      <section className="py-5 print:py-3.5 border-b border-surface-border">
        <Rotulo>{orcamento.dataVenda ? "Descrição da venda" : "Objeto da proposta"}</Rotulo>
        <p className="text-base print:text-[13px] font-semibold text-ink">{orcamento.nome}</p>
        {/* DOC-50: a descrição igual ao nome não sai duas vezes */}
        {orcamento.descricao && orcamento.descricao.trim().toLocaleLowerCase("pt-BR") !== orcamento.nome.trim().toLocaleLowerCase("pt-BR") && (
          <div data-descricao-objeto><TextoCorrido texto={orcamento.descricao} className="text-sm print:text-xs text-ink mt-2" /></div>
        )}
      </section>

      {agrupado && (
        <TabelaGrupo titulo="Itens" rotulo="itens" fecho={!despesas.length && totalGeral} tipoCatalogo="produto" {...juntarPorPavimento(orcamento.servicos, orcamento.produtos, grupoServicos, grupoProdutos, orcamento.descontosPavimento)} opcoes={opcoes} regraMateriais={orcamento.cobrancaMateriais} unico={!despesas.length} />
      )}

      {!agrupado && orcamento.servicos.length > 0 && (
        <TabelaGrupo titulo="Serviços" rotulo="serviços" fecho={ultimoGrupo === "serviços" && totalGeral} tipoCatalogo="servico" itens={orcamento.servicos} grupo={grupoServicos} edicao={edicao} opcoes={opcoes} regraMateriais={orcamento.cobrancaMateriais} unico={qtdGrupos === 1} />
      )}

      {!agrupado && orcamento.produtos.length > 0 && (
        <div className="border-t border-surface-border">
          <TabelaGrupo titulo="Produtos" rotulo="produtos" fecho={ultimoGrupo === "produtos" && totalGeral} tipoCatalogo="produto" itens={orcamento.produtos} grupo={grupoProdutos} edicao={edicao} unico={qtdGrupos === 1} />
        </div>
      )}

      {/* Parte 18c: as despesas (deslocamento, estadia...), como foram lançadas; o lápis delas fica na aba Itens */}
      {despesas.length > 0 && (
        <div className="border-t border-surface-border">
          <TabelaGrupo titulo="Despesas" rotulo="despesas" fecho={ultimoGrupo === "despesas" && totalGeral} tipoCatalogo="despesa" itens={despesas} grupo={grupoDespesas} unico={qtdGrupos === 1} />
        </div>
      )}

      {qtdGrupos === 0 && totalGeral}

      {/* Condições: prazo, pagamento, garantias e validade (só os preenchidos) */}
      {temCondicoes && (
        <section className="py-5 print:py-3.5 border-t border-surface-border break-inside-avoid" data-condicoes-documento>
          <Rotulo>Condições</Rotulo>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm print:text-xs">
            {/* DOC-51: a validade não se repete aqui; ela já está no cabeçalho ("Válido até") */}
            {condicoes.filter((c) => c.chave !== "validade").map((c) => (
              <div key={c.chave} {...{ [`data-${c.chave}`]: "" }}>
                <dt className="text-ink-muted">{c.rotulo}</dt>
                <dd className="font-medium text-ink">{c.valor}</dd>
              </div>
            ))}
            {vencimentos.length > 0 && (
              <div data-vencimentos-documento={vencimentos.length}>
                <dt className="text-ink-muted">{vencimentos.length > 1 ? "Vencimentos" : "Vencimento"}</dt>
                {vencimentos.map((p, i) => <dd key={i} className="font-medium text-ink tabular-nums">{comEntrada && (i === 0 ? "Entrada · " : `${i + 1}/${vencimentos.length} · `)}{formatarData(p.vencimento)} · {formatarMoeda(p.valor)}{comEntrada && p.forma ? ` · ${LABELS_FORMA_PAGAMENTO[p.forma]}` : ""}</dd>)}
              </div>
            )}
          </dl>
        </section>
      )}

      {orcamento.dataVenda && orcamento.observacaoPagamento?.trim() && (
        <section className="py-5 print:py-3.5 border-t border-surface-border break-inside-avoid" data-observacao-pagamento-documento>
          <Rotulo>Observações de pagamento</Rotulo>
          <p className="text-sm print:text-xs text-ink whitespace-pre-line">{orcamento.observacaoPagamento}</p>
        </section>
      )}

      {/* Não incluso (exclusões do escopo) */}
      {naoIncluso.length > 0 && (
        <section className="py-5 print:py-3.5 border-t border-surface-border break-inside-avoid" data-nao-incluso-documento>
          <Rotulo>Não incluso</Rotulo>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm print:text-xs text-ink list-disc pl-5">
            {naoIncluso.map((l) => <li key={l}>{l}</li>)}
          </ul>
        </section>
      )}

      {/* Responsável técnico + ART e normas atendidas */}
      {(rt || normas.length > 0) && (
        <section className="py-5 print:py-3.5 border-t border-surface-border grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 break-inside-avoid">
          {rt && (
            <div data-rt-documento>
              <Rotulo>Responsável técnico</Rotulo>
              <p className="text-sm print:text-xs font-semibold text-ink">{rt.nome}</p>
              {rt.formacao && <p className="text-sm print:text-xs text-ink-muted" data-rt-formacao>{rt.formacao}</p>}
              {registroCompletoRt(rt) && <p className="text-sm print:text-xs text-ink-muted" data-rt-registro>{registroCompletoRt(rt)}</p>}
              <p className="text-sm print:text-xs text-ink-muted" data-art>{textoArt(orcamento.artNumero)}</p>
            </div>
          )}
          {normas.length > 0 && (
            <div data-normas-documento className={cn(!rt && "sm:col-span-2")}>
              <Rotulo>Normas atendidas</Rotulo>
              <ul className="space-y-1.5 text-sm print:text-xs">
                {normas.map((nm) => (
                  <li key={nm.codigo} data-norma-documento={nm.codigo}>
                    <span className="font-semibold text-ink">{nm.titulo}</span>
                    <span className="text-ink-muted"> — {nm.descricao}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Dados bancários (do cadastro da empresa) */}
      {banco && (
        <section className="py-5 print:py-3.5 border-t border-surface-border break-inside-avoid break-before-avoid" data-dados-bancarios>
          <Rotulo>Dados para pagamento</Rotulo>
          {/* Duas colunas alinhadas: conta (banco, agência, conta) | favorecido (titular, CNPJ, PIX) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 rounded-md border border-surface-border px-4 py-3 text-sm print:text-xs">
            {(["conta", "favorecido"] as const).map((col) => {
              const linhas = banco.filter((l) => l.coluna === col);
              return linhas.length ? (
                <dl key={col} className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1" data-coluna-banco={col}>
                  {linhas.map((l) => (
                    <div key={l.rotulo} className="contents">
                      <dt className="text-ink-muted">{l.rotulo}</dt>
                      <dd className="font-medium text-ink tabular-nums [overflow-wrap:anywhere]">{l.valor}</dd>
                    </div>
                  ))}
                </dl>
              ) : null;
            })}
          </div>
        </section>
      )}

      {/* Registro fotográfico (fotos da OS / enviadas para a proposta) */}
      {fotos.length > 0 && (
        <section className="py-5 print:py-3.5 border-t border-surface-border" data-fotos-documento>
          <Rotulo>Registro fotográfico</Rotulo>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {fotos.map((f) => (
              <figure key={f.id} className="break-inside-avoid rounded-lg border border-surface-border overflow-hidden bg-white" data-foto-documento={f.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${f.url}?inline=1`} alt={f.legenda ?? f.nome} className="w-full aspect-[4/3] object-cover bg-surface-alt" />
                <figcaption className="px-2 py-1.5 text-[11px] leading-snug">
                  <span className="block text-ink">{f.legenda ?? f.nome}</span>
                  {f.origem && <span className="block text-ink-subtle">{f.origem}</span>}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* Arquivos anexos (datasheet, catálogo) */}
      {arquivos.length > 0 && (
        <section className="py-5 print:py-3.5 border-t border-surface-border break-inside-avoid" data-arquivos-documento>
          <Rotulo>Anexos</Rotulo>
          <ul className="space-y-1 text-sm">
            {arquivos.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline gap-x-2">
                <a href={a.url} className="font-medium text-primary-600 hover:underline [overflow-wrap:anywhere] print:text-ink print:no-underline" data-arquivo-documento={a.id}>{a.nome}</a>
                <span className="text-xs text-ink-subtle">{tamanhoLegivel(a.tamanho)}{a.legenda ? ` · ${a.legenda}` : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Observações internas: só na tela do escritório (o campo do construtor é "Observações internas") */}
      {orcamento.observacao && variante === "completa" && versao === "interna" && (
        <section className="py-5 print:py-3.5 border-t border-surface-border" data-observacoes-internas>
          <Rotulo>Observações internas</Rotulo>
          <p className="text-sm text-ink whitespace-pre-wrap">{orcamento.observacao}</p>
        </section>
      )}

      {/* Bloco de assinatura */}
      {orcamento.status === "APROVADO" && orcamento.assinaturaUrl && (
        <section className="py-5 print:py-3.5 border-t-2 border-success-500 break-inside-avoid">
          <p className={cn(DOC.titulo, "text-success-700")}>Aprovação digital</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1 text-sm print:text-xs">
              <div>
                <span className="text-ink-muted">Aprovado por:</span>{" "}
                <span className="font-semibold text-ink">{orcamento.assinadoPor}</span>
              </div>
              {orcamento.assinadoCpf && (
                <div>
                  <span className="text-ink-muted">CPF:</span>{" "}
                  <span className="text-ink">{textoCpfDeQuemAssinou(orcamento.assinadoCpf)}</span>
                </div>
              )}
              {orcamento.assinadoEm && (
                <div>
                  <span className="text-ink-muted">Data:</span>{" "}
                  <span className="text-ink">{formatarData(orcamento.assinadoEm, "dd/MM/yyyy 'às' HH:mm")}</span>
                </div>
              )}
            </div>
            <div className="border-2 border-dashed border-success-500/50 rounded-lg p-2 bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={orcamento.assinaturaUrl} alt="Assinatura digital" className="w-full h-24 object-contain" />
              <p className="text-center text-[10px] text-ink-subtle mt-1">Assinatura digital</p>
            </div>
          </div>
        </section>
      )}
      {/* Aprovação registrada pela equipe ("Cliente aprovou" por telefone, WhatsApp...): sem assinatura nem CPF */}
      {orcamento.status === "APROVADO" && !orcamento.assinaturaUrl && orcamento.assinadoPor && (
        <section className="py-5 print:py-3.5 border-t-2 border-success-500 break-inside-avoid" data-aprovacao-equipe>
          {/* DOC-52: "registrada pela equipe" é detalhe interno; ao cliente, só "Aprovação" com quem e quando */}
          <p className={cn(DOC.titulo, "text-success-700")}>Aprovação</p>
          <div className="space-y-1 text-sm">
            <div>
              <span className="text-ink-muted">Aprovado por:</span>{" "}
              <span className="font-semibold text-ink">{orcamento.assinadoPor}</span>
            </div>
            {orcamento.assinadoEm && (
              <div>
                <span className="text-ink-muted">Data:</span>{" "}
                <span className="text-ink">{formatarData(orcamento.assinadoEm, "dd/MM/yyyy 'às' HH:mm")}</span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* DOC-09: o rodapé único */}
      <RodapeDocumento empresa={empresa} documento={nomeDocumento} folha={folha} />
    </div>
  );
}

/**
 * Os materiais INCLUSOS no serviço, recuados dentro da linha dele ("Materiais inclusos"): descrição e quantidade,
 * SEM valor ("Orçamento E": material vai embutido no preço do serviço; o que tem valor é a peça, em linha própria).
 */
function MateriaisDoServico({ materiais }: { materiais: MaterialDocumento[] }) {
  if (!materiais.length) return null;
  return (
    <div className="mt-1.5 print:mt-1 border-l-2 border-surface-linha pl-2.5" data-materiais-servico>
      <p className="text-[10px] print:text-[9px] uppercase tracking-wide font-semibold text-ink-subtle">Materiais inclusos</p>
      <ul className="mt-0.5 space-y-0.5 text-[11px] print:text-[10px] leading-snug text-ink-muted">
        {materiais.map((m, i) => (
          <li key={i} className="min-w-0" data-material-documento>
            {m.descricao} <span className="tabular-nums whitespace-nowrap">· {formatarQtd(m.quantidade)} {m.unidade}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface GrupoDoc {
  itens: { quantidade: number; valorUnitario: number; valorTotal: number }[];
  subtotal: number;
  desconto: number;
  /** O centavo que nenhuma linha pôde levar (lib/orcamentos/calculo › versaoCliente) */
  arredondamento?: number;
  total: number;
  /** Documento do cliente: o desconto dos serviços de cada pavimento e, por último, o da venda (calculo › versaoCliente) */
  partesDoDesconto?: number[];
  /** Com desconto por pavimento: a soma dos pavimentos e o da venda, em linhas separadas */
  descontos?: { pavimentos: number; geral: number };
  /** Só na versão interna: o ISS em linha própria */
  issAliquota?: number;
  valorIss?: number;
}

/** O título do pavimento ou do ambiente, com o subtotal; na impressão não fica sozinho no pé da folha */
export function FaixaDoDocumento({ faixa: f, colunas, semValor = false }: { faixa: Faixa; colunas: number; semValor?: boolean }) {
  const pavimento = f.nivel === "pavimento";
  return (
    <tr className={cn("break-after-avoid break-inside-avoid border-b border-surface-linha print:[print-color-adjust:exact]", pavimento && "bg-surface-alt")} data-faixa-grupo={f.nivel}>
      <td colSpan={colunas} className="px-2 py-1.5 print:py-1">
        <span className={cn("flex items-baseline justify-between gap-3", pavimento ? "font-bold text-ink" : "pl-4 font-semibold text-ink-muted")}>
          <span className="min-w-0 [overflow-wrap:anywhere]">{f.nome}</span>
          {!semValor && <span className="shrink-0 whitespace-nowrap tabular-nums" data-subtotal-faixa>{valorSemMoeda(f.subtotal)}</span>}
        </span>
        {!semValor && !!f.desconto && (
          <span className="flex flex-wrap justify-end gap-x-4 text-[12px] font-normal tabular-nums print:text-[10.5px]" data-desconto-faixa>
            <span className="whitespace-nowrap text-atrasado">Desconto: − {valorSemMoeda(f.desconto)}</span>
            <span className="whitespace-nowrap font-semibold text-ink">Total: {valorSemMoeda(round2(f.subtotal - f.desconto))}</span>
          </span>
        )}
      </td>
    </tr>
  );
}

/** Soma todo valor em dinheiro dos dois grupos (subtotal, desconto, total e o que mais o grupo tiver); a alíquota é a do serviço */
function somarGrupos(gs: GrupoDoc, gp: GrupoDoc): GrupoDoc {
  const a = gs as unknown as Record<string, unknown>, b = gp as unknown as Record<string, unknown>;
  const somas = Object.keys({ ...b, ...a }).filter((k) => typeof (a[k] ?? b[k]) === "number").map((k) => [k, round2(Number(a[k] ?? 0) + Number(b[k] ?? 0))]);
  return { ...gp, ...gs, ...Object.fromEntries(somas), issAliquota: gs.issAliquota };
}

/** Serviços e produtos numa tabela só, na ordem dos pavimentos. Os valores são os mesmos das duas tabelas */
export function juntarPorPavimento(servicos: ItemDoc[], produtos: ItemDoc[], gs: GrupoDoc, gp: GrupoDoc, descontosPavimento?: unknown): { itens: ItemDoc[]; grupo: GrupoDoc; faixas: Faixa[][]; partes: (readonly [string, number])[] } {
  const valores = new Map<ItemDoc, GrupoDoc["itens"][number]>([...servicos.map((s, i) => [s, gs.itens[i]] as const), ...produtos.map((p, i) => [p, gp.itens[i]] as const)]);
  const linhas = linhasComFaixas(emOrdem(servicos, produtos), (l) => valores.get(l)?.valorTotal ?? 0);
  // O desconto de cada pavimento como foi digitado (em %, sobre o que está à vista)
  const gravados = descontosGravados(descontosPavimento, servicos, produtos);
  const d = gravados && descontosNoDocumento(gravados, gs.partesDoDesconto);
  const doPavimento = (f: Faixa) => (f.nivel === "pavimento" && d?.porPavimento.find((p) => mesmoNome(p.pavimento, f.pavimento))?.valor) || undefined;
  return {
    itens: linhas.map((l) => l.item), faixas: linhas.map((l) => (d ? l.faixas.map((f) => ({ ...f, desconto: doPavimento(f) })) : l.faixas)),
    grupo: { ...somarGrupos(gs, gp), itens: linhas.map((l) => valores.get(l.item)!), ...(d && { descontos: { pavimentos: round2(d.porPavimento.reduce((s, p) => s + p.valor, 0)), geral: d.geral } }) },
    partes: servicos.length && produtos.length ? [["Serviços", gs.subtotal], ["Produtos", gp.subtotal]] : [],
  };
}

/**
 * Tabela de um grupo. Na impressão: o cabeçalho se repete em cada página (thead) e nenhuma linha
 * é cortada ao meio; os subtotais (e o total geral, no último grupo) ficam no mesmo grupo da última linha
 * (CorpoTabela) e não num tfoot, que o navegador repetiria em toda página.
 */
export function TabelaGrupo({ titulo, rotulo, tipoCatalogo, itens, grupo, edicao, opcoes, regraMateriais, unico = false, cabecalho, acaoLinha, fecho, faixas, partes = [] }: {
  /** Com pavimento: os títulos que vêm antes de cada linha, com o subtotal */
  faixas?: Faixa[][];
  /** Com pavimento: quanto do subtotal é serviço e quanto é produto */
  partes?: (readonly [string, number])[];
  titulo: string; rotulo: string; tipoCatalogo: "servico" | "produto" | "despesa"; itens: ItemDoc[]; grupo: GrupoDoc; edicao?: { orcamentoId: string; faturado: boolean; status: string; naTabela?: string[] };
  /** Aba Itens (parte 18c): o título com a contagem e o botão do grupo, no lugar do rótulo do documento */
  cabecalho?: React.ReactNode;
  /** O total geral, depois do subtotal do último grupo */
  fecho?: React.ReactNode;
  /** Aba Itens: o lápis próprio da linha (a despesa), no lugar do lápis das linhas de serviço e produto */
  acaoLinha?: (it: ItemDoc) => React.ReactNode;
  /** DOC-51: o único grupo do orçamento, sem desconto nem ISS, não repete o subtotal (é o próprio total geral) */
  unico?: boolean;
  /** Só nos serviços: os materiais de cada um, conforme as opções do documento */
  opcoes?: OpcoesDocumentoOrcamento;
  /** "Orçamento E2": a regra de cobrança dos materiais do orçamento ("A_PARTE" = já são linhas com valor) */
  regraMateriais?: string | null;
}) {
  const comIss = (grupo.valorIss ?? 0) > 0;
  const arredondamento = grupo.arredondamento ?? 0;
  const mostrarTotal = grupo.desconto > 0 || comIss || arredondamento !== 0;
  const qtds = quantidadesAlinhadas(itens.map((it) => n(it.quantidade)));
  // O estilo de planilha da casa (lib/planilha.ts), com o ajuste de impressão
  const th = DOC.th;
  const td = DOC.td;
  const subtotais = !(unico && !mostrarTotal && !partes.length) && (
    <dl className="mt-1 ml-auto w-full sm:w-80 text-[13px] print:text-[11px]" data-subtotais-grupo={rotulo}>
      {partes.map(([nome, valor]) => (
        <div key={nome} className="flex justify-between gap-3 px-2 py-0.5" data-parte-do-subtotal={nome}>
          <dt className="text-ink-muted">{nome}</dt>
          <dd className="text-ink tabular-nums">{formatarMoeda(valor)}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-3 px-2 py-1">
        <dt className="font-semibold text-ink-muted">Subtotal {rotulo}</dt>
        <dd className="font-bold text-ink tabular-nums">{formatarMoeda(grupo.subtotal)}</dd>
      </div>
      {(grupo.descontos ? [["Desconto por pavimento", grupo.descontos.pavimentos], ["Desconto da venda", grupo.descontos.geral]] as const : [[`Desconto ${rotulo}`, grupo.desconto]] as const).map(([nome, valor]) => valor > 0 && (
        <div key={nome} className="flex justify-between gap-3 px-2 py-0.5" data-desconto-documento>
          <dt className="text-ink-muted">{nome}</dt>
          <dd className="text-atrasado tabular-nums">− {formatarMoeda(valor)}</dd>
        </div>
      ))}
      {arredondamento !== 0 && (
        <div className="flex justify-between gap-3 px-2 py-0.5" data-arredondamento>
          <dt className="text-ink-muted">Arredondamento</dt>
          <dd className="text-ink-muted tabular-nums">{arredondamento < 0 ? "−" : "+"} {formatarMoeda(Math.abs(arredondamento))}</dd>
        </div>
      )}
      {comIss && (
        <div className="flex justify-between gap-3 px-2 py-0.5" data-linha-iss-documento>
          <dt className="font-semibold text-primary-700">ISS ({String(grupo.issAliquota).replace(".", ",")}%)</dt>
          <dd className="font-semibold text-primary-700 tabular-nums">+ {formatarMoeda(grupo.valorIss!)}</dd>
        </div>
      )}
      {mostrarTotal && (
        <div className="flex justify-between gap-3 px-2 py-1 border-t border-surface-linha">
          <dt className="font-semibold text-ink">Total {rotulo}{comIss ? " (com ISS)" : ""}</dt>
          <dd className="font-bold text-ink tabular-nums">{formatarMoeda(grupo.total)}</dd>
        </div>
      )}
    </dl>
  );
  const ultimo = itens.at(-1);
  return (
    <section className="py-4 print:py-3" data-grupo-documento={rotulo}>
      {cabecalho ?? <Rotulo>{titulo}</Rotulo>}
      <div className="print:overflow-visible">
        {/* Estilo planilha: linhas baixas, fios finos, zebrado leve; números à direita, alinhados pela vírgula */}
        <table className={DOC.tabela} data-tabela-planilha>
          <thead className="[display:table-header-group]">
            <tr className={DOC.cabecalho}>
              <th scope="col" className={cn(th, "text-right w-8 print:w-7")}>#</th>
              <th scope="col" className={cn(th, "text-left")}>Descrição</th>
              {/* Celular: Qtd e Unitário vão para baixo da descrição (a tabela não rola nem corta) */}
              <th scope="col" className={cn(th, "hidden sm:table-cell text-right w-24 print:w-20")}>Quantidade</th>
              <th scope="col" className={cn(th, "hidden sm:table-cell text-right w-36 print:w-[7.25rem] whitespace-nowrap")}>Valor unitário (R$)</th>
              <th scope="col" className={cn(th, "text-right w-28 sm:w-32 print:w-[6.25rem]")}>Valor total (R$)</th>
              {(edicao || acaoLinha) && <th scope="col" className={cn(th, "w-12 print:hidden")}><span className="sr-only">Editar</span></th>}
            </tr>
          </thead>
          <CorpoTabela colunas={edicao || acaoLinha ? 6 : 5} partir={linhaLonga(ultimo?.descricao, ultimo?.observacao)} fecho={(subtotais || fecho) && <>{subtotais}{fecho}</>} linhas={itens.flatMap((it, i) => [...(faixas?.[i] ?? []).map((f) => <FaixaDoDocumento key={`${f.nivel}-${i}`} faixa={f} colunas={edicao || acaoLinha ? 6 : 5} />), (
              <tr key={i} className={cn(DOC.linha, DOC.zebra(i), quebraDaLinha(it.descricao, it.observacao))} data-linha-item>
                <td className={cn(td, "text-right text-ink-subtle tabular-nums")}>{i + 1}</td>
                <td className={cn(td, "text-ink [overflow-wrap:anywhere]")}>
                  <TextoItemDocumento item={it} />
                  <p className="sm:hidden text-[11px] text-ink-muted tabular-nums" data-qtd-unitario-celular>{qtds[i]} × {formatarMoeda(grupo.itens[i]?.valorUnitario ?? 0)}</p>
                  {/* Os materiais vêm depois da linha do serviço (no celular, depois de "2 × R$ 220,00"): ficam claramente dentro dele */}
                  {opcoes && <MateriaisDoServico materiais={materiaisNoDocumento(it.materiais, opcoes, regraMateriais)} />}
                </td>
                <td className={cn(td, "hidden sm:table-cell text-right text-ink-muted tabular-nums whitespace-nowrap")} data-qtd>{qtds[i]}</td>
                <td className={cn(td, "hidden sm:table-cell text-right text-ink-muted tabular-nums whitespace-nowrap")} data-unitario>{valorSemMoeda(grupo.itens[i]?.valorUnitario ?? 0)}</td>
                <td className={cn(td, "text-right font-medium text-ink tabular-nums whitespace-nowrap")} data-total-item>{valorSemMoeda(grupo.itens[i]?.valorTotal ?? 0)}</td>
                {acaoLinha ? (
                  <td className={cn(td, "print:hidden text-right !py-0")} data-editar-linha>{acaoLinha(it)}</td>
                ) : edicao && (
                  <td className={cn(td, "print:hidden text-right !py-0")} data-editar-linha>
                    {it.id && <EditarLinhaOrcamento orcamentoId={edicao.orcamentoId} status={edicao.status} faturado={edicao.faturado} linha={{
                      id: it.id, descricao: it.descricao, quantidade: n(it.quantidade), observacao: it.observacao ?? null, materialId: it.materialId ?? null,
                      // Serviço com materiais: o preço que se edita é o BASE (antes do ajuste dos inclusos)
                      comMateriais: it.valorBase != null, valorManual: !!it.valorManual,
                      valorUnitario: it.valorBase != null ? n(it.valorBase) / (n(it.quantidade) || 1) : n(it.valorUnitario),
                      naTabela: !!edicao.naTabela?.includes(`${tipoCatalogo}:${(tipoCatalogo === "servico" ? it.servicoId : it.produtoId) ?? ""}`),
                    }} />}
                  </td>
                )}
              </tr>
            )])} />
        </table>
      </div>
    </section>
  );
}
