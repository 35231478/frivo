import { linkMapaDoLocal } from "@/lib/clientes/local";
import type { Metadata } from "next";
import { categoriaPadraoDoContrato } from "@/lib/financeiro/plano-categorias-server";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { rotuloDaJornada } from "@/lib/atendimento/prazo";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { INCLUIR_CONTRATO, planosDoContrato } from "@/lib/contratos/ficha-server";
import { textoEndereco } from "@/lib/contratos/local-padrao";
import { licitacaoDoContrato } from "@/lib/licitacoes/contrato-server";
import { veFinanceiroDoCliente } from "@/lib/clientes/cabecalho";
import { empenhosParaVer } from "@/lib/contratos/empenhos-server";
import { execucaoParaVer } from "@/lib/contratos/execucao-server";
import { cobrancasDoContrato } from "@/lib/financeiro/conta-receber-server";
import { osDoContrato } from "@/lib/contratos/acompanhamento-server";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { configArt } from "@/lib/arts/art-server";
import { artsDoContrato, artsSugeridas } from "@/lib/arts/do-contrato";
import { ROTULO_SITUACAO_ART, ROTULO_TIPO_ART, situacaoDoTermino, textoDias, type SituacaoArt, type TipoArt } from "@/lib/arts/art";
import { rotuloDoEquipamento } from "@/lib/pmoc-ocorrencias";
import { descricaoEquipamento } from "@/lib/equipamento-descricao";
import { setorESala } from "@/lib/equipamento/rotulo-sala";
import { formatarData } from "@/lib/utils";
import { visitasParadas } from "@/lib/contratos/locais";
import { chaveDiaCivil, diasAteDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { fimSugerido, indiceNaRenovacao, podeRenovar, reajusteNaRenovacao, recusaDaVigencia, situacaoDaVigencia } from "@/lib/contratos/renovacao";
import { valorTotalDoContrato } from "@/lib/contratos/total-vigencia-server";
import { acaoDaFicha } from "@/lib/contratos/acoes-linha";
import { avisoDoAditivo, equipamentosNosPlanos } from "@/lib/contratos/valor-e-equipamentos-server";
import { aditivosParaVer } from "@/lib/contratos/aditivos-server";
import { proximaParcelaPrevista } from "@/lib/contratos/valor-contrato-server";
import { diasAvisoContratoDaEmpresa } from "@/lib/contratos/renovacao-server";
import {
  alcanceNaJanela, percentualDe, proximoAniversario, reajusteSugerivel, sugestaoReajuste, textoCompetencia, textoPercentual, valorNovoDe,
} from "@/lib/contratos/reajuste";
import { diasDoAteste } from "@/lib/contratos/publico";
import { contratoPublico, nomeComMatricula } from "@/lib/contratos/publico-server";
import { acrescimosParaVer } from "@/lib/contratos/acrescimos-server";
import { contratoDaRegra, hojeReajuste, reajusteDesfazivel } from "@/lib/contratos/reajuste-server";
import type { DadosRenovacao } from "@/components/contratos/renovar-contrato";
import { VendedorTravado } from "@/components/comissoes/vendedor-travado";
import { PlanosManutencaoDoContrato } from "@/components/pmoc/pmoc-do-contrato";
import { ContratoVisualizacao, type ArtDoContrato, type LocalDoContrato } from "@/components/contratos/contrato-visualizacao";
import type { TomStatus } from "@/components/ui/status-pill";
import { vencimentosDosContratos } from "@/lib/contratos/proximo-vencimento-server";

export const metadata: Metadata = { title: "Contrato" };

/** Equipamentos listados por local (o resto: "Ver os N equipamentos deste local", na lista de equipamentos filtrada) */
const LIMITE_EQUIPAMENTOS = 30;
const TOM_ART: Record<SituacaoArt, TomStatus> = { VIGENTE: "ok", VENCENDO: "atencao", VENCIDA: "atrasado", ENCERRADA: "previsto", SEM_TERMINO: "previsto" };

/**
 * Anotações 02/12 — a VISUALIZAÇÃO do contrato (clique = ver, botão = editar). É para onde a lista, a busca, a ficha
 * do cliente, o orçamento e o financeiro levam. Quem vê é quem tem Contratos › visualizar (ou editar); o contrato de
 * outra empresa não existe (404). "Editar" só com Contratos › editar. As cobranças (valores do financeiro) só saem do
 * servidor para quem vê o financeiro (contas a receber ou medições — a regra da ficha do cliente).
 */
export default async function ContratoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; acao?: string }> }) {
  const { id } = await params;
  const { aba, acao } = await searchParams;
  const session = await exigirModuloNaPagina("contratos"); // Loja de Módulos: desligado, redireciona e explica
  const u = session.user;
  const p = (m: string, a: Parameters<typeof pode>[2]) => pode(u.permissoes, m, a, u.role);
  const podeEditar = p("contratos", "editar");
  if (!podeEditar && !p("contratos", "visualizar")) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  // As relações do contrato saem juntas, em leituras menores (lib/ler-por-partes)
  const contrato = await lerPorPartes({
    where: { id, empresaId },
    include: {
      ...INCLUIR_CONTRATO,
      reajustesPreparo: true,
      cliente: { select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true, orgaoPublico: true } },
      servico: { select: { id: true, nome: true, codigo: true } },
      origemOrcamento: { select: { id: true, codigo: true, tipo: true } },
    },
  } satisfies Prisma.ContratoFindFirstArgs, (a) => prisma.contrato.findFirst(a));
  if (!contrato) notFound();

  const veEquipamentos = p("equipamentos", "visualizar");
  const veFinanceiro = veFinanceiroDoCliente((m, a) => p(m, a));
  const unidadeIds = contrato.unidades.map((x) => x.unidadeId);
  // Item 5: as OS do contrato (Acompanhamento e OS do contrato) só para quem vê OS, com o "Ver só os próprios" dele
  const veOs = p("ordens", "visualizar");
  // COM-1.2: o vendedor do contrato, travado; "Trocar" só com Orçamentos › "Trocar vendedor"
  const podeTrocarVendedor = p("orcamentos", "trocarVendedor");
  const lerCobrancas = veFinanceiro ? cobrancasDoContrato(empresaId, contrato.id) : Promise.resolve(null);
  const [
    licitacao, jornada, planos, cobrancas, vencimentos, cfgArt, contagens, equipamentos, os, pessoas, diasAviso, desfazivel, proximaParcela, categoriaPadrao, execucao, acrescimos, valorTotal, empenhos, publico, aditivos, arts, mudouSo, noPlano,
  ] = await Promise.all([
    licitacaoDoContrato(u, contrato.id),
    jornadaDaEmpresa(prisma, empresaId),
    planosDoContrato(u, contrato),
    lerCobrancas,
    veFinanceiro ? vencimentosDosContratos(empresaId, [contrato.id]) : Promise.resolve(null),
    contrato.artItens.length ? configArt(empresaId) : Promise.resolve(null),
    unidadeIds.length
      ? prisma.equipamento.groupBy({ by: ["unidadeId"], where: { empresaId, ativo: true, unidadeId: { in: unidadeIds } }, _count: { _all: true } })
      : Promise.resolve([]),
    veEquipamentos && unidadeIds.length
      ? prisma.equipamento.findMany({
          where: { empresaId, ativo: true, unidadeId: { in: unidadeIds } },
          select: { id: true, unidadeId: true, nome: true, patrimonio: true, marca: true, modelo: true, tipo: true, capacidade: true, setor: true, localizacao: true, tipoEquipamento: { select: { nome: true } } },
          orderBy: [{ setor: "asc" }, { localizacao: "asc" }, { nome: "asc" }],
        })
      : Promise.resolve([]),
    veOs ? osDoContrato(empresaId, contrato.id, filtroOrdens(u)) : Promise.resolve(null),
    podeTrocarVendedor ? prisma.usuario.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }) : [],
    // Proposta 5.4: os dias de aviso da empresa (pílula e faixa) e, para quem pode editar, o Renovar já com o reajuste
    diasAvisoContratoDaEmpresa(empresaId),
    podeEditar ? reajusteDesfazivel(empresaId, contrato.id) : null,
    podeEditar && contrato.status === "ATIVO" ? proximaParcelaPrevista(prisma, contrato) : null,
    // D1: sem categoria no contrato, a linha diz qual padrão vale (ou que não há nenhuma)
    contrato.categoriaFinanceira ? null : categoriaPadraoDoContrato(empresaId),
    // Órgão público e Sistema S: quanto do contrato já foi faturado e o saldo. Só para quem vê os valores
    lerCobrancas.then((c) => (c ? execucaoParaVer(empresaId, contrato, c.porAno) : null)),
    acrescimosParaVer(empresaId, contrato),
    valorTotalDoContrato(prisma, contrato),
    empenhosParaVer(empresaId, contrato),
    contratoPublico(empresaId, contrato.id, contrato.cliente),
    aditivosParaVer(empresaId, contrato),
    artsDoContrato(empresaId, [contrato]),
    avisoDoAditivo(empresaId, contrato.id),
    equipamentosNosPlanos(empresaId, contrato.id),
  ]);

  const total = new Map(contagens.map((g) => [g.unidadeId, g._count._all]));
  const locais: LocalDoContrato[] = contrato.unidades.map(({ unidade: un }) => ({
    id: un.id, nome: un.nome, endereco: textoEndereco(un), mapa: linkMapaDoLocal(un), total: total.get(un.id) ?? 0,
    equipamentos: veEquipamentos
      ? equipamentos.filter((e) => e.unidadeId === un.id).slice(0, LIMITE_EQUIPAMENTOS).map((e) => ({
          id: e.id, rotulo: rotuloDoEquipamento(e), descricao: descricaoEquipamento(e),
          ambiente: setorESala(e),
        }))
      : null,
  }));

  // A ART atual do cadastro (a encerrada fica como a anterior): na múltipla, quem vence é o item
  const { atual, digitada, anterior } = arts.get(contrato.id)!;
  const sugeridas = await artsSugeridas(empresaId, contrato, arts.get(contrato.id)!);
  let art: ArtDoContrato | null = null;
  if (atual) {
    const { termino } = atual, s = situacaoDoTermino(termino, false, cfgArt?.avisoDias ?? 30);
    art = {
      id: atual.id, numero: atual.numero, tipo: atual.tipo, situacao: ROTULO_SITUACAO_ART[s.situacao], tom: TOM_ART[s.situacao],
      detalhe: [ROTULO_TIPO_ART[atual.tipo as TipoArt] ?? atual.tipo, termino ? `término ${formatarData(termino)} (${textoDias(s.dias)})` : "sem término"].join(" · "),
    };
  }

  const vendedor = (contrato.vendedor || podeTrocarVendedor) ? (
    <VendedorTravado semRotulo url={`/api/contratos/${contrato.id}/vendedor`} vendedor={contrato.vendedor} podeTrocar={podeTrocarVendedor} opcoes={pessoas} dica="Fica no histórico do contrato." />
  ) : null;

  const renovacao = podeEditar ? dadosDaRenovacao(contrato, diasAviso) : null;

  // Contrato público: o número e o processo no órgão, o fiscal e o gestor
  const orgao = publico ? {
    numero: contrato.numeroOrgao, processo: contrato.processoOrgao, valorGlobal: contrato.valorGlobal == null ? null : Number(contrato.valorGlobal), limite: contrato.limiteAcrescimo == null ? null : Number(contrato.limiteAcrescimo),
    fiscal: nomeComMatricula(contrato.fiscal), gestor: nomeComMatricula(contrato.gestor),
    dataBase: contrato.reajusteDataBase?.toISOString() ?? null, diasDoAteste: contrato.vencimentoDoAteste ? diasDoAteste(contrato.diasAposVencimento) : null,
  } : null;

  const num = (v: unknown) => (v == null ? null : Number(v));
  // O preparo do reajuste (Decimal) só serve à conta da renovação, no servidor
  const { reajustesPreparo: _preparo, valorGlobal: _global, limiteAcrescimo: _limite, ...paraVer } = contrato;
  return (
    <ContratoVisualizacao
      contrato={{
        ...paraVer,
        valorMensal: num(contrato.valorMensal), 
        // A soma das cobranças reais, e não o gravado nem os meses pelo valor novo
        valorTotal,
        reajustePercentual: num(contrato.reajustePercentual),
        desconto: num(contrato.desconto), multaRescisao: num(contrato.multaRescisao),
        itens: contrato.itens.map((i) => ({ id: i.id, descricao: i.descricao, quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario), servico: i.servico })),
        reajusteAtivo: !!contrato.reajusteAtivo,
        materiaisCampo: contrato.materiaisCampo ?? null,
        reajustes: contrato.reajustes.map((r) => ({ ...r, percentual: Number(r.percentual), valorAnterior: Number(r.valorAnterior), valorNovo: Number(r.valorNovo) })),
      }}
      categoriaPadrao={categoriaPadrao} licitacao={licitacao}
      podeEditar={podeEditar} proximaParcela={proximaParcela} podeCancelar={p("contratos", "excluir")} veClientes={p("clientes", "visualizar")}
      art={art} artDigitada={digitada} artAnterior={anterior} artsSugeridas={sugeridas} locais={locais} limiteEquipamentos={LIMITE_EQUIPAMENTOS}
      cobrancas={cobrancas} vencimentos={vencimentos?.get(contrato.id) ?? null} execucao={execucao} empenhos={empenhos} podeAbrirConta={p("financeiro", "contasReceber")} veFaturamento={p("financeiro", "medicoes")}
      planos={planos ? <PlanosManutencaoDoContrato {...planos} incluirEm={contrato.id} /> : null}
      vendedor={vendedor} horarioComercial={rotuloDaJornada(jornada)} abaInicial={aba ?? null} acaoInicial={acaoDaFicha(acao)}
      diasAviso={diasAviso} renovacao={renovacao} reajusteDesfazivel={desfazivel} acrescimos={acrescimos}
      os={os} orgao={orgao}
      cronogramas={planos ? planos.planos.map((x) => ({ id: x.id, nome: x.nome, dataExpiracao: chaveDiaCivil(x.dataExpiracao) })) : null}
      locaisFora={planos?.locaisFora ?? []}
      visitasParadas={planos ? visitasParadas(planos.planos.map((x) => ({ unidadeId: x.unidadeId ?? null, dataExpiracao: chaveDiaCivil(x.dataExpiracao) })),
        { status: contrato.status, dataFim: contrato.dataFim ? chaveDiaCivil(contrato.dataFim) : null, locais: planos.locaisIds }, chaveDiaCivil(hojeDiaCivil())) : null}
      aditivos={aditivos} noPlano={planos ? noPlano : null} mudouSo={planos ? mudouSo : null}
      duplicarHref={p("contratos", "criar") ? `/contratos/novo?duplicar=${contrato.id}` : null}
    />
  );
}

/**
 * O que o Renovar mostra: o fim atual e o sugerido, a faixa (vencido ou vencendo nos dias da empresa) e o reajuste. O
 * reajuste é calculado como se o contrato já estivesse Ativo (a renovação o deixa Ativo antes de aplicar): o aniversário
 * que já chegou pode ir junto; o próximo aparece só como informação.
 */
function dadosDaRenovacao(
  c: Parameters<typeof contratoDaRegra>[0] & { dataFim: Date | null; periodicidade: string | null; intervaloMeses: number | null; reajustes: { anoReferencia: number | null }[]; historicoStatus: { motivo: string | null; createdAt: Date }[] },
  diasAviso: number,
): DadosRenovacao | null {
  if (!podeRenovar(c) || !c.dataFim) return null;
  const fimAtual = chaveDiaCivil(c.dataFim);
  const hoje = hojeReajuste();
  // Renovado, o contrato segue: o fim atual não segura o reajuste
  const base = contratoDaRegra({ ...c, status: "ATIVO", dataFim: null });
  const decididos = c.reajustes.map((r) => r.anoReferencia).filter((a): a is number => typeof a === "number");
  const sugestao = sugestaoReajuste(base, decididos, hoje);
  const junto = reajusteNaRenovacao(sugestao);
  const pct = reajusteSugerivel(base) ? percentualDe(base) : null;
  const valor = Number(c.valorMensal);
  let reajuste: DadosRenovacao["reajuste"] = null;
  if (junto) {
    const s = junto.sugestao;
    reajuste = {
      aplicavel: junto.aplicavel, ano: s.aniversario.ano, competencia: textoCompetencia(s.aniversario),
      percentual: textoPercentual(s.percentual), valorAtual: s.valorAtual, valorNovo: s.valorNovo, indice: s.indice, pct: s.percentual,
    };
  } else if (pct != null) {
    const prox = proximoAniversario(base, hoje);
    reajuste = { aplicavel: false, ano: prox.ano, competencia: textoCompetencia(prox), percentual: textoPercentual(pct), valorAtual: valor, valorNovo: valorNovoDe(base, pct), indice: base.reajusteIndice, pct };
  }
  return {
    contratoId: c.id, numero: c.numero, fimAtual, fimSugerido: fimSugerido(fimAtual),
    recusa: recusaDaVigencia(c.historicoStatus, fimAtual),
    // D3: a prévia da numeração das parcelas (o início e a periodicidade do contrato)
    inicio: chaveDiaCivil(c.dataInicio), periodicidade: c.periodicidade, intervaloMeses: c.intervaloMeses,
    situacao: situacaoDaVigencia(fimAtual, diasAviso, chaveDiaCivil(hojeDiaCivil())), dias: diasAteDiaCivil(c.dataFim) ?? 0, reajuste,
    ...indiceNaRenovacao(base, sugestao),
    valor: valor > 0 ? { mensal: valor, itens: base.itens ?? [], desconto: base.desconto ?? { tipo: null, valor: null } } : null, exigeAceite: !!base.reajusteExigeAceite,
    alcance: { renovando: alcanceNaJanela(base, decididos, hoje), semRenovar: alcanceNaJanela({ ...base, dataFim: c.dataFim }, decididos, hoje) },
  };
}
