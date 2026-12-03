import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { rotuloDaJornada } from "@/lib/atendimento/prazo";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { INCLUIR_CONTRATO, planosDoContrato } from "@/lib/contratos/ficha-server";
import { textoEndereco } from "@/lib/contratos/local-padrao";
import { veFinanceiroDoCliente } from "@/lib/clientes/cabecalho";
import { cobrancasDoContrato } from "@/lib/financeiro/conta-receber-server";
import { configArt } from "@/lib/arts/art-server";
import { ROTULO_SITUACAO_ART, ROTULO_TIPO_ART, situacaoDoTermino, textoDias, type SituacaoArt, type TipoArt } from "@/lib/arts/art";
import { rotuloDoEquipamento } from "@/lib/pmoc-ocorrencias";
import { descricaoEquipamento } from "@/lib/equipamento-descricao";
import { formatarData } from "@/lib/utils";
import { VendedorTravado } from "@/components/comissoes/vendedor-travado";
import { PlanosManutencaoDoContrato } from "@/components/pmoc/pmoc-do-contrato";
import { ContratoVisualizacao, type ArtDoContrato, type LocalDoContrato } from "@/components/contratos/contrato-visualizacao";
import type { TomStatus } from "@/components/ui/status-pill";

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
export default async function ContratoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string }> }) {
  const { id } = await params;
  const { aba } = await searchParams;
  const session = await exigirModuloNaPagina("contratos"); // Loja de Módulos: desligado, redireciona e explica
  const u = session!.user!;
  const p = (m: string, a: Parameters<typeof pode>[2]) => pode(u.permissoes, m, a, u.role);
  const podeEditar = p("contratos", "editar");
  if (!podeEditar && !p("contratos", "visualizar")) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const contrato = await prisma.contrato.findFirst({
    where: { id, empresaId },
    include: {
      ...INCLUIR_CONTRATO,
      cliente: { select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true } },
      servico: { select: { id: true, nome: true, codigo: true } },
      origemOrcamento: { select: { id: true, codigo: true } },
      artItens: { where: { encerradoEm: null }, select: { artId: true, termino: true, art: { select: { id: true, numero: true, tipo: true, termino: true, encerradaEm: true } } }, take: 1 },
    },
  });
  if (!contrato) notFound();

  const veEquipamentos = p("equipamentos", "visualizar");
  const veFinanceiro = veFinanceiroDoCliente((m, a) => p(m, a));
  const unidadeIds = contrato.unidades.map((x) => x.unidadeId);
  const [jornada, planos, cobrancas, cfgArt, contagens, equipamentos] = await Promise.all([
    jornadaDaEmpresa(prisma, empresaId),
    planosDoContrato(u, contrato),
    veFinanceiro ? cobrancasDoContrato(empresaId, contrato.id) : Promise.resolve(null),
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
  ]);

  const total = new Map(contagens.map((g) => [g.unidadeId, g._count._all]));
  const locais: LocalDoContrato[] = contrato.unidades.map(({ unidade: un }) => ({
    id: un.id, nome: un.nome, endereco: textoEndereco(un), total: total.get(un.id) ?? 0,
    equipamentos: veEquipamentos
      ? equipamentos.filter((e) => e.unidadeId === un.id).slice(0, LIMITE_EQUIPAMENTOS).map((e) => ({
          id: e.id, rotulo: rotuloDoEquipamento(e), descricao: descricaoEquipamento(e),
          ambiente: [e.setor, e.localizacao].map((v) => v?.trim()).filter(Boolean).join(" · ") || null,
        }))
      : null,
  }));

  // A ART do cadastro: na múltipla, quem vence é o item (sem término no item, vale o da ART)
  const item = contrato.artItens[0];
  let art: ArtDoContrato | null = null;
  if (item?.art) {
    const termino = item.art.tipo === "MULTIPLA" ? (item.termino ?? item.art.termino) : item.art.termino;
    const s = situacaoDoTermino(termino, !!item.art.encerradaEm, cfgArt?.avisoDias ?? 30);
    art = {
      id: item.art.id, numero: item.art.numero, tipo: item.art.tipo, situacao: ROTULO_SITUACAO_ART[s.situacao], tom: TOM_ART[s.situacao],
      detalhe: [ROTULO_TIPO_ART[item.art.tipo as TipoArt] ?? item.art.tipo, termino ? `término ${formatarData(termino)} (${textoDias(s.dias)})` : "sem término"].join(" · "),
    };
  }

  // COM-1.2: o vendedor do contrato, travado; "Trocar" só com Orçamentos › "Trocar vendedor"
  const podeTrocarVendedor = p("orcamentos", "trocarVendedor");
  const pessoas = podeTrocarVendedor ? await prisma.usuario.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }) : [];
  const vendedor = (contrato.vendedor || podeTrocarVendedor) ? (
    <VendedorTravado url={`/api/contratos/${contrato.id}/vendedor`} vendedor={contrato.vendedor} podeTrocar={podeTrocarVendedor} opcoes={pessoas} dica="Fica no histórico do contrato." />
  ) : null;

  const num = (v: unknown) => (v == null ? null : Number(v));
  return (
    <ContratoVisualizacao
      contrato={{
        ...contrato,
        valorMensal: num(contrato.valorMensal), valorTotal: num(contrato.valorTotal), reajustePercentual: num(contrato.reajustePercentual),
        reajusteAtivo: !!contrato.reajusteAtivo,
        materiaisCampo: contrato.materiaisCampo ?? null,
        reajustes: contrato.reajustes.map((r) => ({ ...r, percentual: Number(r.percentual), valorAnterior: Number(r.valorAnterior), valorNovo: Number(r.valorNovo) })),
      }}
      podeEditar={podeEditar} podeCancelar={p("contratos", "excluir")} veClientes={p("clientes", "visualizar")}
      art={art} locais={locais} limiteEquipamentos={LIMITE_EQUIPAMENTOS}
      cobrancas={cobrancas} podeAbrirConta={p("financeiro", "contasReceber")} veFaturamento={p("financeiro", "medicoes")}
      planos={planos ? <PlanosManutencaoDoContrato {...planos} /> : null}
      vendedor={vendedor} horarioComercial={rotuloDaJornada(jornada)} abaInicial={aba ?? null}
    />
  );
}
