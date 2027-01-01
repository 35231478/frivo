import type { Metadata } from "next";
import { podeLancarNotaDeCompra } from "@/lib/compras/lancar-acesso";
import { ChaveCopiavel } from "@/components/compras/chave-copiavel";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertTriangle, Barcode, CheckCircle2, Package, Tag, Undo2, Wallet } from "lucide-react";
import { RodapeAcoes } from "@/components/ui/rodape-acoes";
import { RodapeTelaCheia, TelaCheia } from "@/components/ui/tela-cheia";
import { Bloco, Campo, ValorGrande } from "@/components/financeiro/detalhe/painel-detalhe";
import { DevolverNota } from "@/components/compras/devolver-nota";
import { devolucoesDasNotas } from "@/lib/compras/devolucao-nota-server";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode, podeVerNotasRecebidas } from "@/lib/permissoes";
import { MENSAGEM_SOMENTE_LEITURA } from "@/lib/acesso/somente-leitura";
import { prisma } from "@/lib/prisma";
import { LABELS_FORMA_PAGAMENTO, cn, formatarCpfCnpj, formatarData, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { formatarQtd } from "@/lib/estoque/regras";
import { carregarNota, ErroNota, parcelasDoRascunho } from "@/lib/compras/notas";
import { chaveDePara, custosUnitariosDaNota, diaNoBrasil, fatoresDoXml, lerNfe, type DuplicataNfe } from "@/lib/compras/nfe";
import { parcelasDaNf } from "@/lib/compras/parcelas";
import { custosMedios } from "@/lib/estoque/custo";
import { avisoCusto, formatarFator, formatarPct, mesmaUnidade } from "@/lib/estoque/preco";
import { COR_STATUS_NOTA, LABEL_STATUS_NOTA } from "@/lib/compras/rotulos";
import { ConciliacaoNota, type ItemConciliacao } from "@/components/compras/conciliacao-nota";
import type { FinanceiroNota } from "@/components/compras/financeiro-nota";
import { PedidoDaNota } from "@/components/compras/pedido-da-nota";
import { DescartarNota } from "@/components/compras/descartar-nota";
import { sugestoesDaNota, vinculosDaNota } from "@/lib/compras/conciliacao-server";
import { PEDIDO_ABERTO_PARA_NF, sugestoesParaTela } from "@/lib/compras/conciliacao";
import { comprasRecebidasSemNota } from "@/lib/compras/nota-na-compra-lancada-server";
import { produtosParecidos } from "@/lib/compras/produtos-da-nota-server";
import { temModulo } from "@/lib/modulos/servidor";
import { conversoesDe, SELECT_CONVERSOES } from "@/lib/produtos/conversao-compra-server";
import { obraDosItensDaNota, obrasParaLigar } from "@/lib/projetos/materiais-server";
import { ObraDaNota } from "@/components/projetos/obra-da-nota";
import { NotaCanceladaADesfazer } from "@/components/compras/nota-cancelada-a-desfazer";
import { aDesfazerDaNota } from "@/lib/compras/nota-cancelada-server";
import { FornecedorParecido } from "@/components/compras/fornecedor-parecido";
import { fornecedorParecido } from "@/lib/compras/fornecedor-parecido-server";
import { podePerfilFornecedor, podeVerFornecedores } from "@/lib/clientes/perfis";
import { LinkSePode } from "@/components/ui/link-se-pode";

export const metadata: Metadata = { title: "Nota de compra" };

const AJUDA = "Ligue cada item a um produto e lance: a nota vira entrada no estoque e conta a pagar. Nota lançada não pode ser excluída: use Devolver ao fornecedor.";

const diaBr = (d: Date) => formatarData(d); // dia de Brasília
/** "19/10/2026 às 22:15" no horário de Brasília (o mesmo do aviso de nota repetida) */
const dataHoraBr = (d: Date) => formatarDataHora(d);
const moeda4 = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 4 });

/**
 * Nota de compra: antes de lançar = central de lançamento (rascunho: de-para, preço na linha e o
 * financeiro); depois = resultado (estoque + contas a pagar). `?de=contas-pagar`: veio do atalho
 * "Lançar a partir de NF" do Financeiro (o "voltar" leva para lá).
 */
export default async function NotaCompraPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<{ de?: string; devolver?: string }> }) {
  const [{ id }, session, sp] = await Promise.all([params, exigirModuloNaPagina("estoque"), searchParams ?? Promise.resolve({} as { de?: string; devolver?: string })]);
  const doFinanceiro = sp.de === "contas-pagar";
  const u = session.user;
  // Estoque › Visualizar OU Financeiro › Fiscal (o contador): o portão do middleware deixa a página conferir
  if (!podeVerNotasRecebidas(u.permissoes, u.role)) redirect("/sem-permissao");
  const nota = await carregarNota(u.empresaId, id);
  if (!nota) notFound();
  const gerencia = pode(u.permissoes, "estoque", "gerenciar", u.role);
  // Lançar gera conta a pagar: pede Fluxo de caixa ou Compras › Lançar notas de compra — só com o módulo Financeiro ligado
  // (desligado, a nota entra no estoque sem conta, e quem gerencia o estoque lança)
  const financeiroLigado = await temModulo(u.empresaId, "financeiro");
  // O perfil somente leitura (Contador) vê a nota, o XML e o DANFE, mas não lança
  const financeiro = !u.somenteLeitura && (!financeiroLigado || pode(u.permissoes, "financeiro", "fluxoCaixa", u.role));
  // Lançar: também quem tem "Compras › Lançar notas de compra", sem o resto do financeiro. Devolver segue no fluxo de caixa
  const lanca = !u.somenteLeitura && (!financeiroLigado || podeLancarNotaDeCompra(u.permissoes, u.role));
  // A conta a pagar da nota lançada vira link só para quem abre o Contas a pagar (módulo ligado e Financeiro ›
  // Visualizar, a mesma barreira da lista); os outros veem o número em texto (varredura 16/12, ES-06)
  const veContasPagar = financeiroLigado && pode(u.permissoes, "financeiro", "visualizar", u.role);
  const lancada = nota.status === "LANCADA";
  const cancelada = nota.notasRecebidas.some((r) => r.situacaoFiscal === "CANCELADA");
  const contaVinculada = nota.notasRecebidas.map((r) => r.contaPagar).find((c) => c && c.status !== "CANCELADO");
  // Conciliação com o pedido de compra: quem vê a nota vê a sugestão; confirmar/desvincular = Compras › gerenciar
  const compras = pode(u.permissoes, "compras", "gerenciar", u.role);
  const conc = await sugestoesDaNota(u.empresaId, nota.id);
  // Projetos O-3: a obra da nota (inteira ou por item), para quem vê as obras, com o módulo Projetos ligado
  const verObras = pode(u.permissoes, "projetos", "visualizar", u.role) && (await temModulo(u.empresaId, "projetos"));
  const ligaObra = verObras && (gerencia || compras);
  // Os pedidos ligados item a item (o cartão Pedido de compra da nota lançada)
  const vinculos = lancada ? await vinculosDaNota(u.empresaId, nota.id) : [];
  const aDesfazer = lancada && cancelada ? await aDesfazerDaNota(u.empresaId, nota.id) : null;
  // O mesmo fornecedor com outro nome no cadastro: só sugere. Juntar pede o mesmo que a janela (Clientes › Editar e Excluir)
  const p = (m: string, a: Parameters<typeof pode>[2]) => pode(u.permissoes, m, a, u.role);
  const parecido = podeVerFornecedores(p) ? await fornecedorParecido(u.empresaId, nota.fornecedor.id) : null;
  const podeJuntar = !u.somenteLeitura && p("clientes", "editar") && p("clientes", "excluir") && podePerfilFornecedor(p);
  const devolucao = lancada ? (await devolucoesDasNotas(u.empresaId, [nota])).get(nota.id) : undefined;

  return (
    <TelaCheia titulo={`NF ${nota.numero}/${nota.serie}`} dica={AJUDA} lista={doFinanceiro ? "/financeiro/contas-pagar" : "/estoque/notas"} dados={{ "data-tela-nota": nota.id, "data-voltar": doFinanceiro ? "contas-pagar" : "notas" }}>
    <div className="space-y-4">
      <Bloco titulo="Informações da nota" dados={{ "data-cabecalho-nota": "" }}>
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4">
          <Campo rotulo="Fornecedor" className="max-sm:col-span-2">{nota.fornecedor.nome}<span className="block text-xs text-ink-muted">CNPJ {formatarCpfCnpj(nota.emitenteCnpj)}</span></Campo>
          <Campo rotulo="Emissão">{diaBr(nota.dataEmissao)}</Campo>
          <Campo rotulo="Situação"><span className={cn("text-[11px] font-semibold px-2.5 py-1 rounded-full", COR_STATUS_NOTA[nota.status])} data-status-nota={nota.status}>{LABEL_STATUS_NOTA[nota.status]}</span></Campo>
          <div className="max-lg:col-span-2"><ValorGrande rotulo="Valor da nota" valor={Number(nota.valorTotal)} /></div>
          <Campo rotulo="Chave de acesso" className="col-span-2"><ChaveCopiavel chave={nota.chaveAcesso} /></Campo>
          <Campo rotulo="Importada em">{dataHoraBr(nota.criadoEm)}{nota.usuario && ` por ${nota.usuario.nome}`}</Campo>
          {nota.lancadaEm && <Campo rotulo="Lançada em">{dataHoraBr(nota.lancadaEm)}</Campo>}
        </dl>
      </Bloco>

      {!!devolucao?.devolvido && (
        <p className="flex items-center gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2" data-devolvido-nota={devolucao.devolvido}>
          <Undo2 className="w-4 h-4 shrink-0" aria-hidden /> Devolvido ao fornecedor: {formatarMoeda(devolucao.devolvido)}
        </p>
      )}

      {parecido && <FornecedorParecido sugestao={parecido} podeJuntar={podeJuntar} />}

      {aDesfazer ? (
        <NotaCanceladaADesfazer aDesfazer={aDesfazer} veContasPagar={veContasPagar} podeDevolver={!!devolucao && gerencia && financeiro} />
      ) : (cancelada || contaVinculada) && (
        <div className="flex items-start gap-2 rounded-lg border border-atencao/20 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" role="status" data-aviso-nota={cancelada ? "cancelada" : "vinculada"}>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
          {cancelada ? <span>O emitente cancelou esta NF. Ela não pode ser lançada: descarte a nota.</span>
            : <span>Esta NF já está ligada à conta {veContasPagar ? <Link href={`/financeiro/contas-pagar/${contaVinculada!.id}`} className="font-semibold underline">{contaVinculada!.numero}</Link> : contaVinculada!.numero}.{!lancada && " Com Gerar financeiro ligado, a conta se repete."}</span>}
        </div>
      )}

      {lancada ? (
        <Resultado nota={nota} financeiroLigado={financeiroLigado} veContasPagar={veContasPagar} movs={await entradasDaNota(u.empresaId, nota.id)} avisos={await avisosDeCusto(u.empresaId, nota)}
          vinculos={vinculos} pedido={<PedidoDaNota notaId={nota.id} vinculos={vinculos} sugestoes={sugestoesParaTela(conc?.sugestoes ?? [])} podeGerenciar={compras} />} />
      ) : gerencia ? (
        <ConciliacaoNota
          notaId={nota.id} fornecedorId={nota.fornecedorId}
          itens={await itensParaConciliar(u.empresaId, nota)}
          pedidos={lanca && compras ? await pedidosAbertos(u.empresaId) : []}
          sugestoes={sugestoesParaTela(conc?.sugestoes ?? [])}
          automaticoId={conc?.automatico?.pedidoId ?? null}
          recebidas={await comprasRecebidasSemNota(u.empresaId, nota.id)} podeVincular={compras}
          podeLancar={lanca && !cancelada}
          cancelada={lanca && cancelada}
          motivoSemLancar={lanca ? (cancelada ? "A NF foi cancelada pelo emitente." : null) : u.somenteLeitura ? MENSAGEM_SOMENTE_LEITURA : "Lançar requer a permissão Compras › Lançar notas de compra."}
          financeiro={financeiroDaNota(nota)}
          podePrecificar={pode(u.permissoes, "configuracoes", "gerenciar", u.role)}
          outrasAcoes={<DescartarNota id={nota.id} numero={nota.numero} serie={nota.serie} voltarPara={doFinanceiro ? "/estoque/notas?de=contas-pagar" : "/estoque/notas"} />}
        />
      ) : (
        <ItensSomenteLeitura nota={nota} />
      )}

      {verObras && <ObraDaNota notaId={nota.id} itens={await obraDosItensDaNota(u.empresaId, nota.id)} obras={await obrasDaTela(u.empresaId, nota.id, ligaObra)} podeEditar={ligaObra} />}
    </div>
    {/* A nota a lançar tem o rodapé da conciliação (Descartar, Salvar rascunho e Confirmar e lançar) */}
    {(lancada || !gerencia) && (
      <RodapeTelaCheia>
        <RodapeAcoes>
          {devolucao && gerencia && financeiro && !u.somenteLeitura && <DevolverNota notaId={nota.id} devolucao={devolucao} contas={nota.contasPagar.map((c) => ({ status: c.status, saldoRestante: Number(c.saldoRestante) }))} jaAberto={sp.devolver === "1"} />}
        </RodapeAcoes>
      </RodapeTelaCheia>
    )}
    </TelaCheia>
  );
}

type Nota = NonNullable<Awaited<ReturnType<typeof carregarNota>>>;

/** As obras do campo: as ativas (quem liga) e as já ligadas aos itens (a encerrada continua aparecendo) */
async function obrasDaTela(empresaId: string, notaId: string, ligaObra: boolean) {
  const ligadas = await obrasDaNota(empresaId, notaId);
  if (!ligaObra) return ligadas;
  const ativas = await obrasParaLigar(empresaId);
  return [...ativas, ...ligadas.filter((l) => !ativas.some((a) => a.id === l.id))];
}

/** Só as obras já ligadas aos itens (para quem só lê) */
async function obrasDaNota(empresaId: string, notaId: string) {
  const l = await prisma.projeto.findMany({ where: { empresaId, notaItens: { some: { notaId } } }, select: { id: true, numero: true, titulo: true } });
  return l.map((p) => ({ id: p.id, rotulo: `${p.numero} — ${p.titulo}` }));
}

/** Rascunho financeiro para a central: o salvo (ou o que veio na NF) + o que o XML informa. */
function financeiroDaNota(nota: Nota): FinanceiroNota {
  const parcelasNf = parcelasDaNf({ duplicatas: nota.duplicatas as unknown as DuplicataNfe[], valorTotal: Number(nota.valorTotal), dataEmissao: nota.dataEmissao });
  let parcelas = parcelasNf;
  try { parcelas = parcelasDoRascunho(nota.parcelas) ?? parcelasNf; } catch (e) { if (!(e instanceof ErroNota)) throw e; }
  let pagamentosNf: FinanceiroNota["pagamentosNf"] = [];
  try { pagamentosNf = lerNfe(nota.xml).pagamentos; } catch { /* XML já foi lido na importação; sem pag = sem forma */ }
  return {
    categoriaId: nota.categoriaId, centroCustoId: nota.centroCustoId, formaPagamento: nota.formaPagamento, gerarFinanceiro: nota.gerarFinanceiro !== false,
    parcelas, parcelasNf, valorNota: Number(nota.valorTotal), pagamentosNf,
    padrao: { categoriaId: nota.fornecedor.categoriaPadraoId, centroCustoId: nota.fornecedor.centroCustoPadraoId },
    hoje: diaNoBrasil(new Date()),
  };
}

/** Preço de venda já definido na linha (rascunho salvo): por margem ou fixo. */
const precoRascunho = (i: { precoVenda: unknown; margemVenda: unknown }) =>
  i.margemVenda != null ? { modo: "margem" as const, margem: Number(i.margemVenda) }
    : i.precoVenda != null ? { modo: "preco" as const, preco: Number(i.precoVenda) } : null;

async function itensParaConciliar(empresaId: string, nota: Nota): Promise<ItemConciliacao[]> {
  const deParas = await prisma.deParaProdutoFornecedor.findMany({
    where: { empresaId, fornecedorId: nota.fornecedorId, codigoFornecedor: { in: nota.itens.map((i) => chaveDePara(i.codigoFornecedor)) } },
    select: { codigoFornecedor: true, produtoId: true, unidadeOrigem: true, fatorConversao: true },
  });
  const aprendido = new Map(deParas.map((d) => [d.codigoFornecedor, d]));
  // custo médio de cada produto (fora desta nota): base do aviso "o custo mudou"
  const custos = await custosMedios(empresaId, nota.itens.flatMap((i) => (i.produtoId ? [i.produtoId] : [])), prisma, { excetoNotaId: nota.id });
  const comConversao = await prisma.produto.findMany({ where: { empresaId, id: { in: [...new Set(nota.itens.flatMap((i) => (i.produtoId ? [i.produtoId] : [])))] } }, select: { id: true, conversoesCompra: SELECT_CONVERSOES } });
  const conversoes = new Map(comConversao.map((p) => [p.id, conversoesDe(p)]));
  const custosNota = custosUnitariosDaNota(nota.xml), doXml = fatoresDoXml(nota.xml);
  const parecidos = await produtosParecidos(empresaId, nota.itens.filter((i) => !i.produtoId).map((i) => ({ id: i.id, descricao: i.descricaoFornecedor, gtin: i.gtin })));
  return nota.itens.map((i) => {
    const dp = aprendido.get(chaveDePara(i.codigoFornecedor));
    const p = i.produto;
    return {
      id: i.id, numeroItem: i.numeroItem, codigoFornecedor: i.codigoFornecedor, descricaoFornecedor: i.descricaoFornecedor,
      unidade: i.unidade, quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario), valorTotal: Number(i.valorTotal),
      custoUnitario: custosNota.get(i.numeroItem) ?? Number(i.valorUnitario),
      fiscal: { ncm: i.ncm, cest: i.cest, gtin: i.gtin, origemMercadoria: i.origem, unidadeTributavel: i.unidadeTributavel },
      fator: Number(i.fatorConversao),
      fatorAprendido: dp && dp.produtoId === i.produtoId ? { unidade: dp.unidadeOrigem, fator: Number(dp.fatorConversao) } : null,
      fatorDoXml: doXml.get(i.numeroItem) ?? null,
      produto: p ? {
        id: p.id, nome: p.nome, unidade: p.unidade, preco: p.valorPadrao == null ? null : Number(p.valorPadrao),
        margemVenda: p.margemVenda == null ? null : Number(p.margemVenda), custo: custos.get(p.id) ?? null, conversoes: conversoes.get(p.id),
        fiscal: { ncm: p.ncm, cest: p.cest, gtin: p.gtin, origemMercadoria: p.origemMercadoria, unidadeTributavel: p.unidadeTributavel },
      } : null,
      parecido: parecidos.get(i.id) ?? null,
      aprendido: !!i.produtoId && dp?.produtoId === i.produtoId,
      precoRascunho: precoRascunho(i),
    };
  });
}

/** Pedidos que ainda podem receber NF: Solicitado, Em cotação ou Parcial (entrega parcial recebe a próxima NF) */
async function pedidosAbertos(empresaId: string) {
  return prisma.pedidoCompraInterno.findMany({
    where: { empresaId, status: { in: [...PEDIDO_ABERTO_PARA_NF] } },
    select: { id: true, numero: true }, orderBy: { criadoEm: "desc" },
  });
}

function ItensSomenteLeitura({ nota }: { nota: Nota }) {
  return (
    <div className="card overflow-hidden">
      <ul className="divide-y divide-surface-border">
        {nota.itens.map((i) => (
          <li key={i.id} className="px-4 py-3 text-sm flex flex-wrap justify-between gap-2" data-item={i.numeroItem}>
            <span>{i.numeroItem}. {i.descricaoFornecedor} <span className="text-ink-muted">· {formatarQtd(Number(i.quantidade))} {i.unidade}</span></span>
            <span className="text-ink-muted">{i.produto ? `→ ${i.produto.nome}` : "sem produto"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Entradas no estoque geradas por esta nota (origem COMPRA, refId = nota) */
async function entradasDaNota(empresaId: string, notaId: string) {
  return prisma.movimentacaoEstoque.findMany({
    where: { empresaId, origem: "COMPRA", refId: notaId },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: { id: true, quantidade: true, custoUnitario: true, saldoApos: true, produto: { select: { id: true, nome: true, unidade: true } } },
  });
}

/** Custo da nota ≠ custo médio de antes dela: só aviso (o preço não muda sozinho). Preço definido nesta nota: sem aviso. */
async function avisosDeCusto(empresaId: string, nota: Nota) {
  // O custo que entrou no estoque com esta nota, como foi gravado em cada item
  const entradas = await prisma.movimentacaoEstoque.findMany({
    where: { empresaId, origem: "COMPRA", refId: nota.id }, select: { observacao: true, custoUnitario: true },
  });
  const gravado = new Map(entradas.map((e) => [Number(/· item (\d+)/.exec(e.observacao ?? "")?.[1]), Number(e.custoUnitario)]));
  const comProduto = nota.itens.filter((i) => i.produto && !precoRascunho(i));
  const antes = await custosMedios(empresaId, comProduto.map((i) => i.produtoId!), prisma, { excetoNotaId: nota.id, antesDe: nota.lancadaEm });
  return comProduto.flatMap((i) => {
    const p = i.produto!;
    const a = avisoCusto({
      produtoId: p.id, produto: p.nome, unidade: p.unidade, custoAnterior: antes.get(p.id),
      custoNovo: gravado.get(i.numeroItem) ?? Math.round((Number(i.valorUnitario) / Number(i.fatorConversao)) * 1e4) / 1e4,
      preco: p.valorPadrao == null ? null : Number(p.valorPadrao), margemAlvo: p.margemVenda == null ? null : Number(p.margemVenda),
    });
    return a ? [a] : [];
  });
}

/**
 * Com o Financeiro desligado a nota entra sem conta a pagar: nem a frase nem o cartão de contas aparecem.
 * O pedido da nota só ganha a linha no cartão quando NÃO está no cartão Pedido de compra (o vinculado item a item já
 * aparece lá, com o link): sobra o pedido escolhido que não casou com nenhum item.
 */
function Resultado({ nota, financeiroLigado, veContasPagar, movs, avisos, vinculos, pedido }: { nota: Nota; financeiroLigado: boolean; veContasPagar: boolean; movs: Awaited<ReturnType<typeof entradasDaNota>>; avisos: Awaited<ReturnType<typeof avisosDeCusto>>; vinculos: { pedidoId: string }[]; pedido: React.ReactNode }) {
  const convertidos = nota.itens.filter((i) => i.produto && (Number(i.fatorConversao) !== 1 || !mesmaUnidade(i.unidade, i.produto.unidade)));
  // fiscal da nota ≠ cadastro (o vazio já foi preenchido no lançamento; o que sobra é diferença — ficou o do cadastro)
  const divergenciasFiscais = nota.itens.flatMap((i) => {
    const p = i.produto;
    if (!p) return [];
    const pares = [["NCM", i.ncm, p.ncm], ["CEST", i.cest, p.cest], ["GTIN", i.gtin, p.gtin], ["origem", i.origem, p.origemMercadoria], ["unidade tributável", i.unidadeTributavel, p.unidadeTributavel]] as const;
    return pares.flatMap(([rotulo, daNota, doCadastro]) => (daNota && doCadastro && daNota.trim() !== doCadastro.trim()
      ? [`${p.nome}: ${rotulo} do cadastro (${doCadastro}) é diferente da nota (${daNota}). Fica o do cadastro.`] : []));
  });
  const totalContas = nota.contasPagar.reduce((t, c) => t + (c.status === "CANCELADO" ? 0 : Number(c.valorTotal)), 0);
  const entradas = movs.filter((m) => Number(m.quantidade) > 0).length;
  const comPreco = nota.itens.filter((i) => i.produto && precoRascunho(i));
  const pedidoNoCartao = !!nota.pedidoCompra && vinculos.some((v) => v.pedidoId === nota.pedidoCompra!.id);
  const pedidoDaConta = nota.pedidoCompra && !pedidoNoCartao && <p className="px-4 py-2.5 border-t border-surface-border text-xs text-ink-muted" data-pedido-da-conta>Pedido de compra <LinkSePode href={`/compras/pedidos/${nota.pedidoCompra.id}`} className="font-semibold text-primary-600 hover:underline">{nota.pedidoCompra.numero}</LinkSePode>.</p>;
  return (
    <div className="space-y-4" data-resultado>
      <p className="flex items-center gap-2 text-sm font-semibold text-success-700 bg-success-50 border border-success-200 rounded-lg px-3 py-2">
        <CheckCircle2 className="w-4 h-4" /> {nota.lancadaPelaCompra ? "Vinculada à compra já lançada: o estoque e as contas a pagar são os da compra." : <>Nota lançada: {entradas === 1 ? "1 entrada" : `${entradas} entradas`} no estoque{financeiroLigado && (nota.contasPagar.length ? <> e {nota.contasPagar.length === 1 ? "1 conta" : `${nota.contasPagar.length} contas`} a pagar</> : ", sem conta a pagar")}.</>}
      </p>
      {convertidos.length > 0 && (
        <div className="text-xs text-primary-800 bg-primary-50 border border-primary-200 rounded-lg px-3 py-2 space-y-0.5" data-conversoes>
          {convertidos.map((i) => (
            <p key={i.id}>{i.produto!.nome}: 1 {i.unidade} = {formatarFator(Number(i.fatorConversao))} {i.produto!.unidade} — {formatarQtd(Number(i.quantidade))} {i.unidade} entraram como {formatarQtd(Number(i.quantidade) * Number(i.fatorConversao))} {i.produto!.unidade}.</p>
          ))}
        </div>
      )}
      {divergenciasFiscais.length > 0 && (
        <div className="text-xs text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2 space-y-0.5" data-divergencias-fiscais>
          {divergenciasFiscais.map((t) => <p key={t} className="flex items-start gap-1"><AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0" /> {t}</p>)}
        </div>
      )}
      {avisos.length > 0 && (
        <div className="text-xs text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2 space-y-1" data-avisos-custo>
          {avisos.map((a) => (
            <p key={a.produtoId} className="flex items-start gap-1"><AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0" /> <span><strong>{a.produto}</strong> — {a.texto} <Link href={`/estoque/${a.produtoId}`} className="font-semibold text-primary-700 hover:underline">Ver preço</Link></span></p>
          ))}
        </div>
      )}
      {comPreco.length > 0 && (
        <div className="text-xs text-primary-800 bg-primary-50 border border-primary-200 rounded-lg px-3 py-2 space-y-0.5" data-precos-definidos>
          {comPreco.map((i) => {
            const pr = precoRascunho(i)!;
            return (
              <p key={i.id} className="flex items-start gap-1"><Tag className="w-3.5 h-3.5 mt-px shrink-0" />
                <span><strong>{i.produto!.nome}</strong>: preço de venda definido nesta nota: {formatarMoeda(Number(i.precoVenda ?? i.produto!.valorPadrao))}
                  {pr.modo === "margem" ? ` (margem de ${formatarPct(pr.margem)} sobre a venda)` : " (preço fixo)"}.</span>
              </p>
            );
          })}
        </div>
      )}
      <div className={cn("grid grid-cols-1 gap-4", financeiroLigado && "lg:grid-cols-2")}>
        <div className="card overflow-hidden">
          <p className="px-4 py-3 border-b border-surface-border text-sm font-semibold flex items-center gap-2"><Package className="w-4 h-4 text-primary-600" /> Entradas no estoque (custo da NF)</p>
          <ul className="divide-y divide-surface-border text-sm">
            {movs.map((m) => (
              <li key={m.id} className="px-4 py-2.5 flex justify-between gap-3" data-entrada={m.produto.id}>
                <div className="min-w-0">
                  <Link href={`/estoque/${m.produto.id}`} className="font-medium text-ink hover:text-primary-600 truncate block">{m.produto.nome}</Link>
                  <p className="text-xs text-ink-muted tabular-nums">{Number(m.quantidade) < 0 ? `Devolução: −${formatarQtd(-Number(m.quantidade))}` : `+${formatarQtd(Number(m.quantidade))}`} {m.produto.unidade} × {m.custoUnitario != null ? moeda4(Number(m.custoUnitario)) : "—"}</p>
                </div>
                <p className="text-xs text-ink-muted text-right shrink-0">saldo<br /><span className="font-semibold text-ink tabular-nums">{formatarQtd(Number(m.saldoApos))}</span></p>
              </li>
            ))}
          </ul>
          {!financeiroLigado && pedidoDaConta}
        </div>
        {financeiroLigado && <div className="card overflow-hidden" data-contas-da-nota>
          <p className="px-4 py-3 border-b border-surface-border text-sm font-semibold flex items-center gap-2"><Wallet className="w-4 h-4 text-primary-600" /> Contas a pagar · {formatarMoeda(totalContas)}</p>
          <p className="px-4 py-2 border-b border-surface-border text-xs text-ink-muted flex flex-wrap gap-x-3 gap-y-0.5" data-classificacao>
            <span>Categoria: <strong className="text-ink">{nota.categoria?.nome ?? "—"}</strong></span>
            <span>Centro de custo: <strong className="text-ink">{nota.centroCusto?.nome ?? "—"}</strong></span>
            <span>Forma: <strong className="text-ink">{nota.formaPagamento ? LABELS_FORMA_PAGAMENTO[nota.formaPagamento] : "—"}</strong></span>
          </p>
          <ul className="divide-y divide-surface-border text-sm">
            {nota.contasPagar.map((c) => (
              <li key={c.id} className="px-4 py-2.5 flex justify-between gap-3" data-conta={c.numero}>
                <div>
                  {veContasPagar
                    ? <Link href={`/financeiro/contas-pagar/${c.id}`} className="font-medium text-ink hover:text-primary-600" data-link-conta-pagar>{c.numero}</Link>
                    : <span className="font-medium text-ink">{c.numero}</span>}
                  <p className="text-xs text-ink-muted">{c.descricao} · vence {c.dataVencimento ? diaBr(c.dataVencimento) : "—"}
                    {c.linhaDigitavel && <span className="ml-1 inline-flex items-center gap-0.5 text-primary-700" data-conta-boleto><Barcode className="w-3 h-3" /> boleto</span>}</p>
                </div>
                <p className="font-semibold tabular-nums">{c.status === "CANCELADO" ? <span className="text-ink-subtle font-normal">Cancelada</span> : formatarMoeda(Number(c.valorTotal))}</p>
              </li>
            ))}
          </ul>
          {pedidoDaConta}
        </div>}
      </div>
      {pedido}
    </div>
  );
}
