import { Fragment } from "react";
import { linhaLonga, quebraDaLinha, TextoCorrido } from "@/components/documento/texto-corrido";
import { semCepSolto } from "@/components/documento/timbre-empresa";
import { CorpoTabela, DOC } from "@/components/documento/estilo-documento";
import {
  Assinatura, CondicoesEAssinatura, FolhaOrcamento, ListaDeGrupos, QuadroDoCliente, TabelaDeEquipamentos, type Condicao, type EmpresaDoOrcamento,
} from "@/components/orcamento/folha-orcamento";
import { EditarLinhaOrcamento } from "@/components/orcamento/editar-linha-orcamento";
import { formatarCpfCnpj, formatarData, formatarMoeda, formatarTelefone, cn, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { descontosGravados, descontosNoDocumento, partesDosServicos } from "@/lib/orcamentos/desconto-pavimento";
import { mesmoNome, emOrdem, linhasComFaixas, temGrupos, type Faixa } from "@/lib/orcamentos/grupos";
import { calcularOrcamento, round2, versaoCliente, type EntradaCalculo, type TipoDesconto } from "@/lib/orcamentos/calculo";
import { lerPlano, planoQueOClienteLe } from "@/lib/orcamentos/venda";
import { CLASSE_ETAPA, LABELS_ETAPA, etapaCiclo } from "@/lib/orcamentos/ciclo";
import { linhasDadosBancarios } from "@/lib/orcamentos/dados-bancarios";
import {
  quantidadesAlinhadas, valorSemMoeda,
  destinatarioOrcamento, linhasNaoIncluso, normasDoDocumento, numeroFormalOrcamento, partesItemDocumento, textoArt,
  type ContatoPara, type UnidadePara,
} from "@/lib/orcamentos/proposta";
import {
  materiaisNoDocumento, opcoesDoDocumento, osDoDocumento,
  type MaterialDocumento, type MaterialOrcamentoEntrada, type OpcoesDocumentoOrcamento, type OsVinculadaComLink,
} from "@/lib/orcamentos/documento-opcoes";
import { formatarQtd } from "@/lib/estoque/regras";
import { registroCompletoRt } from "@/lib/rt/registro";
import { formaPagamentoDoDocumento } from "@/lib/orcamentos/condicao-pagamento";
import { emVirgulas, comPonto, nomeDaParcela, textoDaGarantia, textoDoNaoIncluso, textosDoBanco, unidadeNoDocumento } from "@/lib/orcamentos/condicoes-do-documento";
import { gruposDasLinhas, letrasDaLinha, MAX_GRUPOS_NO_QUADRO, type EquipamentoDoDocumento, type GrupoDeEquipamentos } from "@/lib/orcamentos/equipamentos-do-documento";
import { valorPorExtenso } from "@/lib/valor-por-extenso";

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
  servico?: { nome: string; unidade?: string | null } | null;
  produto?: { nome: string; unidade?: string | null } | null;
  /** Os equipamentos da linha (lib/orcamentos/equipamentos-do-item); o documento mostra a letra de cada grupo */
  equipamentoIds?: string[] | null;
  metrosLinha?: unknown;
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
  /** O equipamento da foto que veio da OS: a letra dele sai na legenda */
  equipamentoId?: string | null;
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
    /** Quem vende assina à esquerda; sem vendedor escolhido, quem fez o orçamento */
    vendedor?: { nome: string } | null;
    criadoPor?: { nome: string } | null;
  };
  empresa: EmpresaDoOrcamento & {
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
  /** Os equipamentos das linhas que ainda existem; sem eles, nem a linha do quadro nem a coluna aparecem */
  equipamentos?: readonly EquipamentoDoDocumento[];
  /** A página do cliente com os botões de resposta: as linhas de assinar só saem impressas */
  respondeNaTela?: boolean;
}

function n(v: unknown): number {
  return typeof v === "number" ? v : Number(v ?? 0);
}

const FORMATOS = { doc: formatarCpfCnpj, tel: formatarTelefone };

/** Título de seção da aba Itens: não fica sozinho no pé da página (vai junto com o conteúdo) */
function Rotulo({ children }: { children: React.ReactNode }) {
  return <p className={DOC.titulo}>{children}</p>;
}

function tamanhoLegivel(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** "− 135,00": o desconto como linha de conta, sem o R$ */
const comSinal = (v: number) => `${v < 0 ? "−" : ""}${valorSemMoeda(Math.abs(v))}`;

/** O nome do item e, embaixo, o que o explica: descrição, observação, metros de linha e materiais (nunca o valor deles) */
export function ItemNoDocumento({ item, materiais }: { item: ItemDoc; materiais: MaterialDocumento[] }) {
  const { nome, detalhe } = partesItemDocumento(item.descricao, {
    vinculado: !!(item.servicoId || item.produtoId), nome: item.servico?.nome ?? item.produto?.nome,
  });
  const obs = (item.observacao ?? "").trim(), metros = n(item.metrosLinha);
  const partes: [string, React.ReactNode, boolean][] = [];
  if (detalhe) partes.push(["data-descricao-item", comPonto(detalhe), detalhe.includes("\n")]);
  if (obs) partes.push(["data-observacao-item", comPonto(obs), obs.includes("\n")]);
  if (metros > 0) partes.push(["data-metros-item", `${formatarQtd(metros)} m de linha frigorígena.`, false]);
  if (materiais.length) partes.push(["data-materiais-servico", <>Materiais inclusos: {materiais.map((m, i) => (
    <Fragment key={i}>{i > 0 && ", "}<span data-material-documento>{m.descricao} ({formatarQtd(m.quantidade)} {unidadeNoDocumento(m.unidade)})</span></Fragment>
  ))}.</>, false]);
  return (
    <>
      <b data-nome-item>{nome}</b>
      {partes.length > 0 && (
        <div className="orc-apoio">
          {partes.map(([atributo, texto, linhas], i) => <Fragment key={atributo}>{i > 0 && " "}<span className={linhas ? "block whitespace-pre-line" : undefined} {...{ [atributo]: "" }}>{texto}</span></Fragment>)}
        </div>
      )}
    </>
  );
}

/** O subtotal vai na faixa do grupo: à esquerda o nome, à direita o valor */
export const FaixaDaTabela = ({ nome, valor, colunas, ambiente, ...atributos }: { nome: string; valor?: number; colunas: number; ambiente?: boolean } & Record<`data-${string}`, string>) => (
  <tr className={ambiente ? "orc-ambiente" : "orc-faixa"} {...atributos}>
    <td colSpan={colunas}><div className="orc-par"><span>{nome}</span>{valor !== undefined && <span data-subtotal-faixa>{valorSemMoeda(valor)}</span>}</div></td>
  </tr>
);

/** A barra do total e, embaixo, o valor por extenso */
export function LinhasDoTotal({ rotulo, valor, colunas, comImpostos, atributos, children }: { rotulo: string; valor: number; colunas: number; comImpostos?: boolean; atributos: Record<string, string>; children?: React.ReactNode }) {
  return (
    <>
      <tr className="orc-total"><td colSpan={colunas}><div className="orc-par"><span>{rotulo}</span><span {...atributos}>{formatarMoeda(valor)}</span></div></td></tr>
      <tr className="orc-extenso"><td colSpan={colunas}>
        <p className="orc-apoio"><span data-valor-por-extenso>{valorPorExtenso(valor)}</span>{comImpostos && <> <span data-impostos-inclusos>Valores com impostos inclusos.</span></>}</p>
        {children}
      </td></tr>
    </>
  );
}

interface LinhaDoDocumento { tipo: "servico" | "produto" | "despesa"; item: ItemDoc; valores: GrupoDoc["itens"][number]; faixas: React.ReactNode[] }

export function OrcamentoDocumento({ orcamento, empresa, cliente, anexos = [], variante = "completa", versao = "cliente", equipamentos = [], respondeNaTela = false }: OrcamentoDocumentoProps) {
  // Mesmo cálculo da tela e do servidor (lib/orcamentos/calculo.ts), a partir do que está gravado
  const entrada: EntradaCalculo = {
    servicos: orcamento.servicos, produtos: orcamento.produtos,
    descontoServicos: orcamento.descontoServicos, tipoDescontoServicos: (orcamento.tipoDescontoServicos ?? "VALOR") as TipoDesconto,
    descontoProdutos: orcamento.descontoProdutos, tipoDescontoProdutos: (orcamento.tipoDescontoProdutos ?? "VALOR") as TipoDesconto,
    issAliquota: orcamento.issAliquota,
    despesas: orcamento.despesas ?? [],
  };
  const { servicos, produtos } = orcamento, despesas = orcamento.despesas ?? [];
  const t = calcularOrcamento(entrada);
  const doPavimento = descontosGravados(orcamento.descontosPavimento, servicos, produtos);
  const vc = versao === "cliente" ? versaoCliente(entrada, doPavimento ? partesDosServicos(doPavimento, servicos, produtos) : undefined) : null;
  const comoGravado = (l: ItemDoc[]) => l.map((i) => ({ quantidade: n(i.quantidade), valorUnitario: n(i.valorUnitario), valorTotal: n(i.valorTotal) }));
  const grupoServicos: GrupoDoc = vc
    ? { itens: vc.servicos, subtotal: vc.subtotalServicos, desconto: vc.descontoServicos, arredondamento: vc.arredondamentoServicos, total: vc.totalServicos, partesDoDesconto: vc.partesDoDesconto }
    : { itens: comoGravado(servicos), subtotal: t.subtotalServicos, desconto: t.descontoServicos, total: t.totalServicos, issAliquota: t.issAliquota, valorIss: t.valorIss };
  const grupoProdutos: GrupoDoc = vc
    ? { itens: vc.produtos, subtotal: vc.subtotalProdutos, desconto: vc.descontoProdutos, total: vc.totalProdutos }
    : { itens: comoGravado(produtos), subtotal: t.subtotalProdutos, desconto: t.descontoProdutos, total: t.totalProdutos };
  const itensDespesas = vc ? vc.despesas : comoGravado(despesas), totalDespesas = vc ? vc.totalDespesas : t.totalDespesas;

  const grupos = gruposDasLinhas([...servicos, ...produtos], equipamentos);
  const colunas = grupos.length ? 7 : 6;
  const agrupado = temGrupos([...servicos, ...produtos]);
  const qtdGrupos = [servicos, produtos, despesas].filter((l) => l.length > 0).length;
  const arredondamento = grupoServicos.arredondamento ?? 0;

  // As contas entre o último item e o total: cada desconto na sua linha
  const contas: { nome: string; valor: number; atributos?: Record<string, string> }[] = [];
  const conta = (nome: string, valor: number, atributo?: string) => { if (valor) contas.push({ nome, valor, atributos: atributo ? { [atributo]: "" } : undefined }); };
  const porPavimento = agrupado ? juntarPorPavimento(servicos, produtos, grupoServicos, grupoProdutos, orcamento.descontosPavimento) : null;
  for (const [nome, valor] of porPavimento?.partes ?? []) conta(nome, valor, "data-parte-do-subtotal");
  if (porPavimento?.grupo.descontos) {
    for (const f of porPavimento.faixas.flat()) if (f.desconto) conta(`Desconto, ${f.nome}`, -f.desconto, "data-desconto-documento");
    conta("Desconto da venda", -porPavimento.grupo.descontos.geral, "data-desconto-documento");
  } else {
    conta("Desconto nos serviços", -grupoServicos.desconto, "data-desconto-documento");
    conta("Desconto nos produtos", -grupoProdutos.desconto, "data-desconto-documento");
  }
  conta("Arredondamento", arredondamento, "data-arredondamento");
  if (versao === "interna") conta(`ISS (${String(t.issAliquota).replace(".", ",")}%)`, t.valorIss, "data-linha-iss-documento");

  // Um grupo só, sem nenhuma conta: o subtotal seria o próprio total
  const comSubtotal = qtdGrupos > 1 || contas.length > 0;
  const grupoComFaixa = (tipo: LinhaDoDocumento["tipo"], nome: string, itens: ItemDoc[], valores: GrupoDoc["itens"], subtotal: number): LinhaDoDocumento[] => itens.map((item, i) => ({
    tipo, item, valores: valores[i], faixas: i === 0 && comSubtotal ? [<FaixaDaTabela key="g" nome={nome} valor={subtotal} colunas={colunas} data-faixa-grupo="tipo" />] : [],
  }));
  const linhas: LinhaDoDocumento[] = [
    ...(porPavimento
      ? porPavimento.itens.map((item, i) => ({
          tipo: servicos.includes(item) ? "servico" as const : "produto" as const, item, valores: porPavimento.grupo.itens[i],
          faixas: porPavimento.faixas[i].map((f) => <FaixaDaTabela key={f.nivel} nome={f.nome} valor={f.subtotal} colunas={colunas} ambiente={f.nivel === "ambiente"} data-faixa-grupo={f.nivel} />),
        }))
      : [...grupoComFaixa("servico", "Serviços", servicos, grupoServicos.itens, grupoServicos.subtotal), ...grupoComFaixa("produto", "Produtos", produtos, grupoProdutos.itens, grupoProdutos.subtotal)]),
    ...grupoComFaixa("despesa", "Despesas", despesas, itensDespesas, totalDespesas),
  ];
  const opcoes = opcoesDoDocumento(orcamento);

  const para = destinatarioOrcamento(cliente, orcamento.unidade, orcamento.contatoCliente, FORMATOS);
  const numero = numeroFormalOrcamento(orcamento.codigo);
  const osDoc = osDoDocumento(orcamento.ordensServico, orcamento.empresaId);
  const pessoaJuridica = (cliente.cpfCnpj ?? "").replace(/\D/g, "").length > 11;
  const contato = [para.aosCuidados, emVirgulas(para.contato)].filter(Boolean).join(", ");

  const aprovacao = orcamento.status === "APROVADO" && (orcamento.assinadoPor || orcamento.assinaturaUrl)
    ? { nome: orcamento.assinadoPor, cpf: orcamento.assinadoCpf, quando: orcamento.assinadoEm, assinatura: orcamento.assinaturaUrl, atributos: orcamento.assinaturaUrl ? undefined : { "data-aprovacao-equipe": "" } }
    : null;
  const assinatura = (
    <Assinatura vendedor={orcamento.vendedor?.nome ?? orcamento.criadoPor?.nome} empresa={empresa.nomeFantasia?.trim() || empresa.nome} cliente={para.razaoSocial} aprovacao={aprovacao} soNoPapel={respondeNaTela} />
  );
  const condicoes = condicoesDoOrcamento(orcamento, empresa);
  const fotos = anexos.filter((a) => a.tipo === "FOTO"), arquivos = anexos.filter((a) => a.tipo === "ARQUIVO");
  const ultimo = linhas.at(-1)?.item;

  const listaDeArquivos = arquivos.length > 0 && (
    <section className="orc-junto" data-arquivos-documento>
      <h2>Anexos</h2>
      <ul>
        {arquivos.map((a) => (
          <li key={a.id}>
            <a href={a.url} className="[overflow-wrap:anywhere]" data-arquivo-documento={a.id}>{a.nome}</a>{" "}
            <span className="orc-apoio">{tamanhoLegivel(a.tamanho)}{a.legenda ? `, ${a.legenda}` : ""}</span>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <FolhaOrcamento empresa={empresa} tipo={orcamento.dataVenda ? "Venda" : "Orçamento"} numero={numero} emitidoEm={orcamento.criadoEm} cliente={para.razaoSocial} status={orcamento.status}
      atributos={{ "data-documento-orcamento": versao }} atributosNumero={{ "data-numero-orcamento": "" }}>
      {versao === "interna" && <span className={cn("mt-2 inline-flex", CLASSE_ETAPA[etapaCiclo(orcamento)])} data-etapa-documento>{LABELS_ETAPA[etapaCiclo(orcamento)]}</span>}
      <QuadroDoCliente campos={[
        { rotulo: "Cliente", valor: <><b data-para-razao>{para.razaoSocial}</b>{para.nomeFantasia && <span className="orc-apoio block">{para.nomeFantasia}</span>}</>, atributos: { "data-para": "" } },
        !!para.documentos && { rotulo: pessoaJuridica ? "CNPJ" : "CPF", valor: emVirgulas(para.documentos.replace(/^(CNPJ|CPF) /, "")), atributos: { "data-para-documentos": "" } },
        !!(para.unidade || para.endereco) && { rotulo: "Local", valor: <>{para.unidade}{para.unidade && para.endereco && ", "}{para.endereco && semCepSolto(emVirgulas(para.endereco))}</>, atributos: { "data-para-endereco": "" } },
        !!contato && { rotulo: "Contato", valor: contato, atributos: { "data-para-contato": "" } },
        osDoc.length > 0 && {
          rotulo: "Origem", atributos: { "data-os-documento": "" },
          // Com a versão do cliente da OS, o número é link; no PDF também, porque o navegador grava o endereço completo
          valor: osDoc.map((os, i) => <Fragment key={os.numero}>{i > 0 && ", "}{os.href ? <a href={os.href} target="_blank" rel="noopener" data-link-os title="Abrir a OS (versão do cliente)">{os.numero}</a> : os.numero}</Fragment>),
        },
        !!orcamento.dataVenda && { rotulo: "Data da venda", valor: formatarData(orcamento.dataVenda), atributos: { "data-data-venda-documento": "" } },
        !!orcamento.validadeEm && { rotulo: "Válido até", valor: <b>{formatarData(orcamento.validadeEm)}</b>, atributos: { "data-validade-documento": "" } },
        grupos.length > 0 && grupos.length <= MAX_GRUPOS_NO_QUADRO && { rotulo: "Equipamentos", valor: <ListaDeGrupos grupos={grupos} />, inteiro: true, atributos: { "data-equipamentos-documento": "" } },
      ]} />

      <section data-objeto-documento>
        <h2>{orcamento.nome}</h2>
        {/* DOC-50: a descrição igual ao nome não sai duas vezes */}
        {orcamento.descricao && orcamento.descricao.trim().toLocaleLowerCase("pt-BR") !== orcamento.nome.trim().toLocaleLowerCase("pt-BR") && (
          <div data-descricao-objeto><TextoCorrido texto={orcamento.descricao} /></div>
        )}
      </section>

      <table className="orc-tabela" data-itens-documento>
        {linhas.length > 0 && (
          <thead>
            <tr>
              <th scope="col" className="orc-c">Item</th><th scope="col" className="orc-larga">Descrição</th>
              {grupos.length > 0 && <th scope="col" className="orc-c orc-grande">Equip.</th>}
              <th scope="col" className="orc-c orc-grande">Un.</th><th scope="col" className="orc-n orc-grande">Qtd.</th>
              <th scope="col" className="orc-n orc-grande">Unitário (R$)</th><th scope="col" className="orc-n">Total (R$)</th>
            </tr>
          </thead>
        )}
        {/* As contas e o total ficam no mesmo bloco do último item: o total nunca vai para uma folha sem item */}
        <CorpoTabela colunas={colunas} partir={linhaLonga(ultimo?.descricao, ultimo?.observacao)} fecho={!condicoes.length && assinatura}
          linhas={linhas.map((l, i) => {
            const letras = letrasDaLinha(l.item.equipamentoIds, grupos), un = unidadeNoDocumento(l.item.servico?.unidade ?? l.item.produto?.unidade), qtd = formatarQtd(l.valores.quantidade);
            return (
              <Fragment key={i}>
                {l.faixas}
                <tr className={linhaLonga(l.item.descricao, l.item.observacao) ? "orc-longa" : undefined} data-linha-item={l.tipo}>
                  <td className="orc-c">{i + 1}</td>
                  <td>
                    <ItemNoDocumento item={l.item} materiais={l.tipo === "servico" ? materiaisNoDocumento(l.item.materiais, opcoes, orcamento.cobrancaMateriais) : []} />
                    <p className="orc-apoio orc-celular" data-qtd-unitario-celular>{qtd} {un} × {formatarMoeda(l.valores.valorUnitario)}{letras && <>, equip. <span className="orc-letra">{letras}</span></>}</p>
                  </td>
                  {grupos.length > 0 && <td className="orc-c orc-grande" data-equipamento-item><span className="orc-letra">{letras}</span></td>}
                  <td className="orc-c orc-grande" data-unidade-item>{un}</td>
                  <td className="orc-n orc-grande" data-qtd>{qtd}</td>
                  <td className="orc-n orc-grande" data-unitario>{valorSemMoeda(l.valores.valorUnitario)}</td>
                  <td className="orc-n" data-total-item>{valorSemMoeda(l.valores.valorTotal)}</td>
                </tr>
              </Fragment>
            );
          })}
          linhaTotal={<>
            {contas.map((c) => (
              <tr key={c.nome} className="orc-conta" {...c.atributos}><td colSpan={colunas}><div className="orc-par"><span>{c.nome}</span><span>{comSinal(c.valor)}</span></div></td></tr>
            ))}
            <LinhasDoTotal rotulo="Valor total" valor={t.totalGeral} colunas={colunas} comImpostos={!!vc?.impostosInclusos} atributos={{ "data-total-geral": "" }}>
              {versao === "interna" && t.valorIss > 0 && <p className="orc-apoio print:hidden">Versão interna: no documento do cliente, o ISS já vem nos preços dos serviços.</p>}
            </LinhasDoTotal>
          </>} />
      </table>

      {grupos.length > MAX_GRUPOS_NO_QUADRO && <TabelaDeEquipamentos titulo="Equipamentos" grupos={grupos} comLetra atributos={{ "data-equipamentos-documento": "" }} />}

      {condicoes.length > 0 && <CondicoesEAssinatura condicoes={condicoes} assinatura={assinatura} atributos={{ "data-condicoes-documento": "" }} />}

      {/* Só na tela do escritório: nunca no documento do cliente */}
      {orcamento.observacao && variante === "completa" && versao === "interna" && (
        <section data-observacoes-internas><h2>Observações internas</h2><p className="whitespace-pre-wrap">{orcamento.observacao}</p></section>
      )}

      {fotos.length > 0 ? (
        <div className="orc-folha-nova" data-fora-da-medida>
          <FotosDoDocumento fotos={fotos} grupos={grupos} />
          {listaDeArquivos}
        </div>
      ) : listaDeArquivos}
    </FolhaOrcamento>
  );
}

function FotosDoDocumento({ fotos, grupos }: { fotos: AnexoDocumento[]; grupos: readonly GrupoDeEquipamentos[] }) {
  return (
    <section data-fotos-documento>
      <h2>Registro fotográfico</h2>
      <div className="orc-fotos">
        {fotos.map((f) => {
          const letra = f.equipamentoId ? letrasDaLinha([f.equipamentoId], grupos) : "";
          return (
            <figure key={f.id} data-foto-documento={f.id}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${f.url}?inline=1`} alt={f.legenda ?? f.nome} />
              <figcaption>{letra && <><span className="orc-letra">{letra}</span> </>}{f.legenda ?? f.nome}{f.origem && <span className="orc-apoio">, {f.origem}</span>}</figcaption>
            </figure>
          );
        })}
      </div>
    </section>
  );
}

/** Uma linha por campo preenchido. Com entrada ou venda parcelada, as parcelas saem como a cobrança vai sair */
function condicoesDoOrcamento(o: OrcamentoDocumentoProps["orcamento"], empresa: OrcamentoDocumentoProps["empresa"]): Condicao[] {
  const linhas: Condicao[] = [];
  const juntar = (rotulo: string, texto: string, valor?: React.ReactNode, atributos?: Record<string, string | boolean>) => { if (texto.trim()) linhas.push({ rotulo, texto, valor: valor ?? texto, atributos }); };
  // Com entrada, o cliente lê as datas e os valores como a cobrança vai sair (a mesma conta do Faturar)
  const comEntrada = planoQueOClienteLe(o);
  const vencimentos = comEntrada ?? (o.dataVenda ? lerPlano(o.parcelasPlano) ?? [] : []);
  // Com entrada, a tabela das parcelas já diz tudo
  const forma = comEntrada ? "" : formaPagamentoDoDocumento(o.formaPagamento, o.parcelas) ?? "";
  juntar("Pagamento", forma || (vencimentos.length ? "parcelas" : ""), <>
    {forma && <p data-forma-pagamento>{forma}</p>}
    {vencimentos.length > 0 && (
      <table className="orc-parcelas" data-vencimentos-documento={vencimentos.length}>
        <tbody>{vencimentos.map((p, i) => (
          <tr key={i}><td>{nomeDaParcela(i, vencimentos.length, !!comEntrada)}</td><td>{formatarData(p.vencimento)}</td><td>{formatarMoeda(p.valor)}</td><td>{comEntrada && p.forma ? LABELS_FORMA_PAGAMENTO[p.forma] : ""}</td></tr>
        ))}</tbody>
      </table>
    )}
  </>);
  const texto = (v: string) => <span className="whitespace-pre-line">{v}</span>;
  juntar("Prazo", o.prazoExecucao ?? "", undefined, { "data-prazo-execucao": "" });
  juntar("Garantia", textoDaGarantia(o.garantiaServico, o.garantiaPecas), undefined, { "data-garantia-documento": "" });
  juntar("Não incluso", textoDoNaoIncluso(linhasNaoIncluso(o.naoIncluso)), undefined, { "data-nao-incluso-documento": "" });
  const normas = normasDoDocumento(o.normas);
  juntar("Normas", normas.map((nm) => `${nm.titulo}, ${nm.descricao}`).join("\n"), normas.map((nm) => <p key={nm.codigo} data-norma-documento={nm.codigo}>{emVirgulas(nm.titulo)}: {emVirgulas(nm.descricao)}</p>), { "data-normas-documento": "" });
  const rt = o.responsavelTecnico;
  if (rt) {
    const registro = emVirgulas(registroCompletoRt(rt, { ufUmaVez: true }) ?? "");
    juntar("Resp. técnico", rt.nome, <>
      <p>{rt.nome}{rt.formacao && <>, <span data-rt-formacao>{rt.formacao}</span></>}{registro && <>, <span data-rt-registro>{registro}</span></>}</p>
      <p data-art>{textoArt(o.artNumero)}</p>
    </>, { "data-rt-documento": "" });
  }
  const banco = textosDoBanco(linhasDadosBancarios(empresa, formatarCpfCnpj));
  juntar("Dados bancários", banco.join("\n"), banco.map((l) => <p key={l}>{l}</p>), { "data-dados-bancarios": "" });
  if (o.dataVenda) juntar("Observações", o.observacaoPagamento ?? "", texto((o.observacaoPagamento ?? "").trim()), { "data-observacao-pagamento-documento": "" });
  return linhas;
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
