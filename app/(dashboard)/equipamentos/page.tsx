import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { SelecaoMassaProvider } from "@/components/acoes-massa/selecao";
import { ROTA_FOTO, srcDaFoto } from "@/lib/arquivos/foto-equipamento-ref";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import type { Metadata } from "next";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { lerFiltros, montarOrderBy, pesoDaSituacao } from "@/lib/equipamento-listagem";
import { equipamentosComDefeito, whereListaEquipamentos } from "@/lib/equipamento/situacao-atual";
import { idsDoFiltroSituacao } from "@/lib/equipamento/situacao-filtro";
import { lerRegrasSituacao } from "@/lib/tecnico/regras-situacao";
import { ultimosAtendimentos } from "@/lib/equipamento-indicadores";
import { prazoAviso } from "@/lib/prazos-aviso";
import { EquipamentosListaClient, type EquipLinha } from "./equipamentos-lista-client";
import { opcoesDeClientes } from "@/lib/clientes/opcoes";

export const metadata: Metadata = { title: "Equipamentos" };

const selectLinha = {
  id: true, nome: true, marca: true, modelo: true, numeroSerie: true, patrimonio: true,
  tipo: true, capacidade: true, setor: true, localizacao: true, garantiaAte: true, ativo: true,
  atualizadoEm: true, garantiaInicio: true, criadoEm: true,
  tipoEquipamento: { select: { nome: true } },
  qrcode: { select: { id: true } },
  unidade: { select: { id: true, nome: true, cliente: { select: { id: true, nome: true, nomeFantasia: true } } } },
} as const;

export default async function EquipamentosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await exigirModuloNaPagina("equipamentos");
  const empresaId = session.user.empresaId;
  const f = lerFiltros(await searchParams);
  // Situação atual Parado ou Atenção (anotação do Edione): uma consulta serve ao filtro, aos atalhos e ao selo da linha
  const [defeito, config] = await Promise.all([
    equipamentosComDefeito(empresaId),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { appSituacaoEquipamento: true, garantiaEquipamentoAvisoDias: true, foraDaFaixaDias: true } }),
  ]);
  // GER-05: "Garantia vencendo" nos dias de aviso da empresa (o filtro, o chip e o selo da linha)
  const avisoGarantia = prazoAviso("garantiaEquipamento", config?.garantiaEquipamentoAvisoDias);
  f.avisoGarantiaDias = avisoGarantia;
  // GER-05 + DSH-02: "Fora do esperado" nos dias da empresa, o mesmo número do Painel
  f.foraDaFaixaDias = prazoAviso("foraDaFaixa", config?.foraDaFaixaDias);
  // Empresa que desligou a situação no app e não tem nenhuma gravada não vê o filtro nem os atalhos
  const usaSituacao = lerRegrasSituacao(config?.appSituacaoEquipamento).situacao !== "DESLIGADA" || defeito.size > 0;
  const filtros = await Promise.all([
    whereListaEquipamentos(empresaId, f, defeito),
    whereListaEquipamentos(empresaId, { ...f, status: "ativo", garantia: "", qr: "", situacao: "" }, defeito),
  ]);
  const where = filtros[0], baseResumo = filtros[1];
  const skip = (f.pagina - 1) * f.porPagina;

  // A capa de cada item da página, sem trafegar as imagens: a referência "arquivo:" (curta) ou o md5 da data URL antiga.
  // Vai no endereço da miniatura: muda a capa (inclusive pela importação de fotos), muda o endereço e o cache.
  const lerCapas = async (linhas: { id: string }[]) => new Map(
    linhas.length
      ? (await prisma.$queryRaw<{ id: string; capa: string }[]>`
          SELECT id, CASE WHEN fotos[1] LIKE 'arquivo:%' THEN fotos[1] ELSE md5(fotos[1]) END AS capa
          FROM equipamentos WHERE id = ANY(${linhas.map((l) => l.id)}) AND cardinality(fotos) > 0
        `).map((r) => [r.id, r.capa] as const)
      : [],
  );

  // ── Página atual ── (sai junto com as opções dos filtros e com o resumo)
  async function carregarLinhas() {
    let total: number;
    let linhas: Awaited<ReturnType<typeof buscarPagina>>;
    let ultimos: Map<string, Date>;

    async function buscarPagina(ids?: string[]) {
      return lerPorPartes({
        where: ids ? { id: { in: ids } } : where,
        select: selectLinha,
        orderBy: ids ? [{ id: "asc" as const }] : montarOrderBy(f), ...(ids ? {} : { skip, take: f.porPagina }),
      }, (a) => prisma.equipamento.findMany(a), 2);
    }

    if (f.ordem === "ultimo") {
      // "Último atendimento" é derivado (OS + atividades): ordena os ids filtrados em memória
      // e busca só a página. Leve mesmo com milhares (só ids + 2 agregações).
      const todos = await prisma.equipamento.findMany({ where, select: { id: true } });
      total = todos.length;
      ultimos = await ultimosAtendimentos(empresaId, todos.map((t) => t.id));
      const sinal = f.dir === "asc" ? 1 : -1;
      const ordenados = todos.map((t) => t.id).sort((a, b) => {
        const da = ultimos.get(a)?.getTime(), db = ultimos.get(b)?.getTime();
        if (da === undefined && db === undefined) return 0;
        if (da === undefined) return 1; // sem atendimento sempre por último
        if (db === undefined) return -1;
        return (da - db) * sinal;
      });
      const ids = ordenados.slice(skip, skip + f.porPagina);
      const pagina = await buscarPagina(ids);
      const pos = new Map(ids.map((id, i) => [id, i]));
      linhas = pagina.sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
    } else if (f.ordem === "situacao") {
      // A situação (Parado, Atenção) também é derivada: os ids filtrados, na ordem do nome, e só depois a página
      const todos = await prisma.equipamento.findMany({ where, select: { id: true, ativo: true }, orderBy: montarOrderBy({ ...f, ordem: "nome", dir: "asc" }) });
      total = todos.length;
      const sinal = f.dir === "asc" ? 1 : -1;
      const ids = todos.map((t) => ({ id: t.id, peso: pesoDaSituacao(t.ativo, defeito.get(t.id)) }))
        .sort((a, b) => (a.peso - b.peso) * sinal).slice(skip, skip + f.porPagina).map((t) => t.id);
      const pos = new Map(ids.map((id, i) => [id, i]));
      linhas = (await buscarPagina(ids)).sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
      ultimos = await ultimosAtendimentos(empresaId, ids);
    } else {
      [linhas, total] = await Promise.all([buscarPagina(), prisma.equipamento.count({ where })]);
      const [atendimentos, capas] = await Promise.all([ultimosAtendimentos(empresaId, linhas.map((l) => l.id)), lerCapas(linhas)]);
      return { linhas, total, ultimos: atendimentos, capas };
    }
    return { linhas, total, ultimos, capas: await lerCapas(linhas) };
  }

  // ── Opções dos filtros ──
  const escopoLocal = {
    empresaId,
    ...(f.cliente ? { unidade: { clienteId: f.cliente } } : {}),
    ...(f.unidade ? { unidadeId: f.unidade } : {}),
  };
  const lerOpcoes = () => Promise.all([
    prisma.cliente.findMany({
      where: { empresaId, unidades: { some: { equipamentos: { some: {} } } } },
      select: { id: true, nome: true, nomeFantasia: true },
      orderBy: { nome: "asc" },
    }),
    f.cliente
      ? prisma.unidade.findMany({
          where: { empresaId, clienteId: f.cliente, equipamentos: { some: {} } },
          select: { id: true, nome: true, cidade: true },
          orderBy: { nome: "asc" },
        })
      : Promise.resolve([]),
    prisma.equipamento.findMany({
      where: { ...escopoLocal, setor: { not: null } },
      distinct: ["setor"], select: { setor: true }, orderBy: { setor: "asc" },
    }),
    prisma.equipamento.findMany({
      where: { empresaId, fluido: { not: null } },
      distinct: ["fluido"], select: { fluido: true }, orderBy: { fluido: "asc" },
    }),
  ]);

  // ── Resumo (chips clicáveis): parque ativo no escopo da pesquisa e dos filtros, sem os dos próprios chips ──
  const hoje = new Date();
  const limite = new Date(hoje.getTime() + avisoGarantia * 86_400_000);
  const lerResumo = () => Promise.all([
    prisma.equipamento.count({ where: baseResumo }),
    prisma.equipamento.count({ where: { AND: [baseResumo, { garantiaAte: { gte: hoje, lte: limite } }] } }),
    prisma.equipamento.count({ where: { AND: [baseResumo, { garantiaAte: { lt: hoje } }] } }),
    prisma.equipamento.count({ where: { AND: [baseResumo, { qrcode: { is: null } }] } }),
    usaSituacao ? prisma.equipamento.count({ where: { AND: [baseResumo, { id: { in: idsDoFiltroSituacao(defeito, "parado") } }] } }) : 0,
    usaSituacao ? prisma.equipamento.count({ where: { AND: [baseResumo, { id: { in: idsDoFiltroSituacao(defeito, "atencao") } }] } }) : 0,
  ]);
  const [{ linhas, total, ultimos, capas }, [clientes, unidades, setores, fluidos], [ativos, vencendo, vencidas, semQr, parados, emAtencao]] = await Promise.all([
    carregarLinhas(), lerOpcoes(), lerResumo(),
  ]);
  const inativos = linhas.length ? undefined : await prisma.equipamento.count({ where: { ...escopoLocal, ativo: false } });

  const miniatura = (id: string) => {
    const capa = capas.get(id);
    if (!capa) return null;
    return srcDaFoto(capa, ROTA_FOTO.escritorio(id)) ?? `${ROTA_FOTO.escritorio(id)}?i=0&v=${capa}`;
  };

  const itens: EquipLinha[] = linhas.map((e) => ({
    id: e.id,
    nome: nomeOuFabricante(e),
    temNome: !!e.nome,
    marca: e.marca,
    modelo: e.modelo,
    numeroSerie: e.numeroSerie,
    patrimonio: e.patrimonio,
    tipo: e.tipo,
    tipoLabel: e.tipoEquipamento?.nome ?? LABELS_TIPO_EQUIPAMENTO[e.tipo] ?? e.tipo,
    capacidade: e.capacidade,
    setor: e.setor,
    ambiente: e.localizacao,
    garantiaAte: e.garantiaAte?.toISOString() ?? null,
    // Colunas opcionais do Field (Início da garantia e Criado em)
    garantiaInicio: e.garantiaInicio?.toISOString() ?? null,
    criadoEm: e.criadoEm.toISOString(),
    ativo: e.ativo,
    qrcodeId: e.qrcode?.id ?? null,
    // Miniatura servida sob demanda, nos dois formatos (o endereço muda quando a capa muda)
    foto: miniatura(e.id),
    clienteId: e.unidade.cliente.id,
    cliente: nomeExibido(e.unidade.cliente),
    unidadeId: e.unidade.id,
    unidade: e.unidade.nome,
    ultimoAtendimento: ultimos.get(e.id)?.toISOString() ?? null,
    situacao: defeito.get(e.id) ?? null,
  }));

  return (
    <SelecaoMassaProvider entidade="equipamentos" idsPagina={itens.map((i) => i.id)} total={total}>
    <EquipamentosListaClient
      itens={itens}
      total={total}
      filtros={f}
      opcoes={{
        clientes: opcoesDeClientes(clientes),
        unidades: unidades.map((u) => ({ value: u.id, label: u.cidade ? `${u.nome} — ${u.cidade}` : u.nome })),
        setores: setores.map((s) => s.setor!).filter(Boolean),
        fluidos: fluidos.map((x) => x.fluido!).filter(Boolean),
        tipos: Object.entries(LABELS_TIPO_EQUIPAMENTO).map(([value, label]) => ({ value, label })),
      }}
      resumo={{ ativos, inativos, vencendo, vencidas, semQr, parados, emAtencao }}
      usaSituacao={usaSituacao}
    />
    <BarraAcoesMassa />
    </SelecaoMassaProvider>
  );
}
