import { BUSCA_SEM_ACENTO } from "@/lib/busca-sem-acento";
import { SelecaoMassaProvider } from "@/components/acoes-massa/selecao";
import { BarraMassaVeiculos } from "@/components/veiculos/barra-massa-veiculos";
import type { Metadata } from "next";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import {
  TIPOS_VEICULO, datasAviso, lerFiltrosVeiculos, montarOrderByVeiculos, montarWhereVeiculos, whereAviso,
} from "@/lib/veiculo-listagem";
import { diasAvisoVeiculoDaEmpresa, documentosQuitados } from "@/lib/veiculos/despesas-server";
import { avisoDaRevisao } from "@/lib/veiculos/revisao-aviso";
import { veiculosPertoDaRevisao } from "@/lib/veiculos/revisao-aviso-server";
import { avariasEmAberto } from "@/lib/veiculos/avarias-server";
import { VeiculosListaClient, type VeiculoLinha } from "./veiculos-lista-client";

export const metadata: Metadata = { title: "Veículos" };

const selectLinha = {
  id: true, placa: true, marca: true, modelo: true, ano: true, anoModelo: true, combustivel: true, cor: true, renavam: true, criadoEm: true,
  tipo: true, status: true, quilometragemAtual: true, proximaRevisaoKm: true, proximaRevisaoData: true,
  seguroVencimento: true, atualizadoEm: true,
  responsavel: { select: { nome: true } },
  equipe: { select: { nome: true, cor: true } },
} as const;

export default async function VeiculosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Módulo da empresa (entitlement): desligado, a rota redireciona — acima do RBAC do usuário
  const session = await exigirModuloNaPagina("veiculos");
  const empresaId = session.user.empresaId;
  const f = lerFiltrosVeiculos(await searchParams);
  // Os dias de aviso da empresa (Configurações; padrão de fábrica 30): os chips, o filtro e o destaque da linha
  const [dias, quitados, perto, avarias] = await Promise.all([diasAvisoVeiculoDaEmpresa(empresaId), documentosQuitados(empresaId), veiculosPertoDaRevisao(empresaId), avariasEmAberto(empresaId)]);
  const comAvaria = [...new Set(avarias.map((a) => a.veiculoId))];
  const semAcento = f.q ? await BUSCA_SEM_ACENTO.veiculos(empresaId, f.q) : [];
  const where = montarWhereVeiculos(empresaId, f, {}, dias, semAcento, quitados, perto, comAvaria);
  const { inicioHoje, limite } = datasAviso(new Date(), dias);
  const avisoComDias = (a: Parameters<typeof whereAviso>[0]) => whereAviso(a, new Date(), dias, quitados, perto, comAvaria);

  // ── Página atual (paginação no servidor; fotos NÃO vêm aqui — só se existem) ──
  const [linhas, total] = await Promise.all([
    prisma.veiculo.findMany({
      where, select: selectLinha, orderBy: montarOrderByVeiculos(f),
      skip: (f.pagina - 1) * f.porPagina, take: f.porPagina,
    }),
    prisma.veiculo.count({ where }),
  ]);
  const ids = linhas.map((l) => l.id);

  // Para a página: quais têm foto (sem trafegar o base64) e o documento mais próximo de vencer
  const [comFotoRows, docs, templatesAtivos] = await Promise.all([
    ids.length
      ? prisma.$queryRaw<{ id: string }[]>`SELECT id FROM veiculos WHERE id = ANY(${ids}) AND cardinality(fotos) > 0`
      : Promise.resolve([]),
    ids.length
      ? prisma.veiculoDocumento.findMany({
          where: { veiculoId: { in: ids }, dataVencimento: { not: null }, id: { notIn: quitados } },
          select: { veiculoId: true, nome: true, dataVencimento: true },
          orderBy: { dataVencimento: "asc" },
        })
      : Promise.resolve([]),
    prisma.checklistTemplate.count({ where: { empresaId, ativo: true } }),
  ]);
  const comFoto = new Set(comFotoRows.map((r) => r.id));
  const docMaisProximo = new Map<string, { nome: string; data: Date }>();
  for (const d of docs) if (!docMaisProximo.has(d.veiculoId)) docMaisProximo.set(d.veiculoId, { nome: d.nome, data: d.dataVencimento! });

  // ── Indicadores (chips clicáveis): no escopo da pesquisa e do filtro de tipo, sem o próprio status/aviso ──
  const escopo = montarWhereVeiculos(empresaId, f, { status: true, aviso: true }, dias, semAcento);
  const emUso = { AND: [escopo, { status: { not: "INATIVO" as const } }] };
  const contar = (extra: object | null) => prisma.veiculo.count({ where: { AND: [emUso, extra ?? {}] } });
  const [ativos, disponiveis, manutencao, inativos, docVencido, docVencendo, revisaoVencida, revisaoProxima, avaria, semChecklist] = await Promise.all([
    prisma.veiculo.count({ where: emUso }),
    contar({ status: "ATIVO" }),
    contar({ status: "MANUTENCAO" }),
    prisma.veiculo.count({ where: { AND: [escopo, { status: "INATIVO" }] } }),
    contar(avisoComDias("doc_vencido")),
    contar(avisoComDias("doc_vencendo")),
    contar(avisoComDias("revisao_vencida")),
    contar(avisoComDias("revisao_proxima")),
    contar(avisoComDias("avaria")),
    templatesAtivos > 0 ? contar(avisoComDias("sem_checklist")) : Promise.resolve(null),
  ]);

  const itens: VeiculoLinha[] = linhas.map((v) => {
    // Documento: o que vence primeiro entre os documentos e o seguro
    const doc = docMaisProximo.get(v.id);
    const candidatos = [doc && { nome: doc.nome, data: doc.data }, v.seguroVencimento && { nome: "Seguro", data: v.seguroVencimento }]
      .filter(Boolean) as { nome: string; data: Date }[];
    const primeiro = candidatos.sort((a, b) => a.data.getTime() - b.data.getTime())[0];
    const situacaoDoc = !primeiro ? null : primeiro.data < inicioHoje ? "vencido" : primeiro.data < limite ? "vencendo" : null;
    const revisao = avisoDaRevisao(v, { inicioHoje, limite });
    return {
      id: v.id,
      placa: v.placa,
      marca: v.marca,
      modelo: v.modelo,
      ano: v.ano,
      anoModelo: v.anoModelo,
      combustivel: v.combustivel,
      cor: v.cor,
      renavam: v.renavam,
      criadoEm: v.criadoEm.toISOString(),
      tipo: v.tipo,
      tipoLabel: TIPOS_VEICULO[v.tipo] ?? v.tipo,
      status: v.status,
      km: v.quilometragemAtual,
      // Capa (Frente) servida sob demanda; ?v= invalida o cache quando o veículo muda
      foto: comFoto.has(v.id) ? `/api/veiculos/${v.id}/foto?v=${v.atualizadoEm.getTime()}` : null,
      responsavel: v.responsavel?.nome ?? null,
      equipe: v.equipe ? { nome: v.equipe.nome, cor: v.equipe.cor } : null,
      documento: situacaoDoc ? { situacao: situacaoDoc, nome: primeiro.nome, data: primeiro.data.toISOString() } : null,
      revisao: revisao && { ...revisao, data: v.proximaRevisaoData?.toISOString() ?? null },
      avarias: avarias.filter((a) => a.veiculoId === v.id).map((a) => a.item),
    };
  });

  return (
    <SelecaoMassaProvider entidade="veiculos" idsPagina={itens.map((i) => i.id)} total={total}>
    <VeiculosListaClient
      itens={itens}
      total={total}
      filtros={f}
      tipos={Object.entries(TIPOS_VEICULO).map(([value, label]) => ({ value, label }))}
      resumo={{ ativos, disponiveis, manutencao, inativos, docVencido, docVencendo, revisaoVencida, revisaoProxima, avaria, semChecklist, diasAviso: dias }}
    />
    <BarraMassaVeiculos />
    </SelecaoMassaProvider>
  );
}
