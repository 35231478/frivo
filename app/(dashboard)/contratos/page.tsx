import { ignorarAcento } from "@/lib/busca-sem-acento";
import { veFinanceiroDoCliente } from "@/lib/clientes/cabecalho";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { temModulo } from "@/lib/modulos/servidor";
import { pode } from "@/lib/permissoes";
import { SelecaoMassaProvider } from "@/components/acoes-massa/selecao";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import type { Metadata } from "next";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { logosDaLista } from "@/lib/clientes/logo-da-lista-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { equivalenteEmMeses } from "@/lib/financeiro/contrato-previsao";
import { spDaListaContratos, whereContratos } from "@/lib/listas/filtros";
import { DIAS_APLICADOS } from "@/lib/contratos/reajuste-server";
import { janela, lerPaginacao, paginaValida } from "@/lib/listagem";
import { ContratosListaClient } from "@/components/contratos/contratos-lista-client";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { condContratoAtivo, condContratoCobrando, condContratoPorComecar, condContratoVencendo, condContratoVencido, contratoVencido } from "@/lib/contratos/vigencia";
import { situacaoDaVigencia } from "@/lib/contratos/renovacao";
import { diasAvisoContratoDaEmpresa } from "@/lib/contratos/renovacao-server";
import { AtualizarSelecionados } from "@/components/contratos/atualizar-contratos";
import { ConfigurarCobrancaSelecionados } from "@/components/contratos/configurar-cobranca";
import { opcoesDosClientesEscolhidos } from "@/lib/clientes/opcoes-server";
import { nomeDaEquipePreventiva } from "@/lib/contratos/equipe-preventiva";
import { vencimentosDosContratos } from "@/lib/contratos/proximo-vencimento-server";

export const metadata: Metadata = { title: "Contratos" };

type SP = {
  busca?: string; status?: string; frequencia?: string;
  vigenciaInicio?: string; vigenciaFim?: string; terminoDe?: string; terminoAte?: string; valorMin?: string; valorMax?: string;
  clienteId?: string; servicoId?: string; formaPagamento?: string; contaBancariaId?: string; equipeId?: string; ultimoReajuste?: string; aniversario?: string;
  sort?: string; dir?: string; pagina?: string; por?: string;
};

const SORT_MAP: Record<string, (dir: "asc" | "desc") => any> = {
  numero: (dir) => ({ numero: dir }),
  status: (dir) => ({ status: dir }),
  valorMensal: (dir) => ({ valorMensal: dir }),
  dataInicio: (dir) => ({ dataInicio: dir }),
  dataFim: (dir) => ({ dataFim: dir }),
  cliente: (dir) => ({ cliente: { nome: dir } }),
};

export default async function ContratosPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("contratos"); // Loja de Módulos: desligado, redireciona e explica
  const empresaId = session.user.empresaId;

  // Vigência é dia civil: vence depois do último dia, no calendário de Brasília
  const agora = new Date();
  const hoje = hojeDiaCivil(agora);
  // Proposta 5.4 (CT-03): "vencendo" nos dias de aviso da empresa (Configurações; padrão de fábrica 60)
  const diasAviso = await diasAvisoContratoDaEmpresa(empresaId);
  const hojeChave = chaveDiaCivil(hoje);
  const sort = sp.sort && SORT_MAP[sp.sort] ? sp.sort : "dataInicio";
  const dir: "asc" | "desc" = sp.dir === "asc" ? "asc" : "desc";

  // A lista é dos contratos: a cobrança e a OS de cada um, só para quem vê o financeiro e a OS (como na ficha)
  const u = session.user;
  const veCobrancas = veFinanceiroDoCliente((m, a) => pode(u.permissoes, m, a, u.role)) && (await temModulo(empresaId, "financeiro"));
  const veOs = pode(u.permissoes, "ordens", "visualizar", u.role);

  const where = await ignorarAcento("Contrato", empresaId, whereContratos(empresaId, spDaListaContratos(sp), agora, diasAviso));
  // A lista em Ativos soma o mesmo que o quadro Ativos: só quem está cobrando (os vencidos têm a soma deles, à parte)
  const naSoma = spDaListaContratos(sp).status === "ATIVOS" ? { AND: [where, condContratoCobrando(agora)] } : where;
  const { pagina: paginaPedida, porPagina } = lerPaginacao(sp);
  const total = await prisma.contrato.count({ where });
  const pagina = paginaValida(paginaPedida, porPagina, total);

  // Os cartões do alto (item 4, como no CA): contagem e soma de cada situação, da empresa inteira (os filtros não mexem
  // neles; o que a lista filtrada soma fica na faixa da tabela). Mesmas regras de lib/contratos/vigencia
  const somaDe = (cond: object) =>
    prisma.contrato.groupBy({ by: ["periodicidade", "intervaloMeses"], where: { empresaId, ...cond }, _sum: { valorMensal: true }, _count: { _all: true } });

  const [contratos, agregadoFiltrado, gAtivos, gCobrando, gPorComecar, gVencendo, gVencidos, gEncerrados, gTodos, clientes, servicos, contas, equipes, colaboradores] = await Promise.all([
    prisma.contrato.findMany({
      where,
      include: {
        cliente: { select: { id: true, nome: true, nomeFantasia: true } },
        equipePreventiva: { select: { nome: true } }, tecnicoPreventiva: { select: { nome: true } },
        ordensServico: { where: comEscopo({ previsaoConclusao: { gte: hoje } }, filtroOrdens(u)), orderBy: { previsaoConclusao: "asc" }, take: 1, select: { id: true, numero: true, status: true, previsaoConclusao: true } },
        // O cifrão da linha: o reajuste aplicado há pouco (os mesmos dias da tela de Reajustes)
        reajustes: {
          where: { situacao: "APLICADO", desfeitoEm: null, data: { gte: new Date(agora.getTime() - DIAS_APLICADOS * 86_400_000) } },
          orderBy: [{ data: "desc" }, { criadoEm: "desc" }], take: 1,
          select: { data: true, percentual: true, valorAnterior: true, valorNovo: true },
        },
      },
      orderBy: [SORT_MAP[sort](dir), { id: "asc" }],
      ...janela(pagina, porPagina),
    }),
    prisma.contrato.groupBy({ by: ["periodicidade", "intervaloMeses"], where: naSoma, _sum: { valorMensal: true } }),
    // D14: ativos = Ativo e Em renovação; vencido = ativo com o fim antes de hoje (lib/contratos/vigencia)
    somaDe(condContratoAtivo()),
    somaDe(condContratoCobrando(agora)),
    somaDe(condContratoPorComecar(agora)),
    somaDe(condContratoVencendo(diasAviso, agora)),
    somaDe(condContratoVencido(agora)),
    somaDe({ status: "ENCERRADO" }),
    // Todos: a lista padrão (sem os cancelados, como em OS e orçamentos)
    somaDe({ status: { not: "CANCELADO" } }),
    opcoesDosClientesEscolhidos(empresaId, sp.clienteId),
    // As opções dos filtros são as que algum contrato usa (as outras não achariam nada)
    prisma.servico.findMany({ where: { empresaId, OR: [{ contratosPadrao: { some: { empresaId } } }, { contratoItens: { some: { contrato: { empresaId } } } }] }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    veCobrancas ? prisma.contaBancaria.findMany({ where: { empresaId, contratos: { some: { empresaId } } }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }) : [],
    prisma.equipe.findMany({ where: { empresaId, contratosPreventiva: { some: { empresaId } } }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    prisma.tecnico.findMany({ where: { empresaId, contratosPreventiva: { some: { empresaId } } }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
  ]);

  const porMes = (grupos: Parameters<typeof equivalenteEmMeses>[0]) => equivalenteEmMeses(grupos, 1);
  const qtd = (grupos: { _count: { _all: number } }[]) => grupos.reduce((a, g) => a + g._count._all, 0);
  const valorMensalAtivos = porMes(gCobrando);
  const cartoes = {
    encerrados: { q: qtd(gEncerrados), v: porMes(gEncerrados) },
    vencidos: { q: qtd(gVencidos), v: porMes(gVencidos) },
    vencendo: { q: qtd(gVencendo), v: porMes(gVencendo) },
    ativos: { q: qtd(gAtivos), v: valorMensalAtivos },
    todos: { q: qtd(gTodos), v: porMes(gTodos) },
  };

  // Próximo vencimento: a mesma regra do contrato aberto
  const [vencimentos, logos] = await Promise.all([
    veCobrancas ? vencimentosDosContratos(empresaId, contratos.map((c) => c.id), agora) : null,
    logosDaLista(empresaId, contratos.map((c) => c.cliente.id), u),
  ]);
  const view = contratos.map((c) => {
    const fim = c.dataFim;
    const vencido = contratoVencido(c, agora);
    const vencendo = c.status === "ATIVO" && situacaoDaVigencia(fim ? chaveDiaCivil(fim) : null, diasAviso, hojeChave) === "vencendo";
    return {
      id: c.id,
      numero: c.numero,
      nome: c.nome,
      cliente: nomeExibido(c.cliente),
      clienteLogo: logos.get(c.cliente.id) ?? null,
      periodicidade: c.periodicidade,
      intervaloMeses: c.intervaloMeses,
      valorMensal: c.valorMensal ? Number(c.valorMensal) : null,
      dataInicio: c.dataInicio.toISOString(),
      dataFim: fim ? fim.toISOString() : null,
      status: c.status,
      vencido, vencendo,
      equipe: nomeDaEquipePreventiva(c),
      reajusteRecente: c.reajustes[0]
        ? { em: c.reajustes[0].data.toISOString(), percentual: Number(c.reajustes[0].percentual), de: Number(c.reajustes[0].valorAnterior), para: Number(c.reajustes[0].valorNovo) }
        : null,
      vencimentos: vencimentos?.get(c.id) ?? null,
      proximaOs: veOs && c.ordensServico[0]
        ? { id: c.ordensServico[0].id, numero: c.ordensServico[0].numero, status: c.ordensServico[0].status, previsaoConclusao: c.ordensServico[0].previsaoConclusao?.toISOString() ?? null }
        : null,
    };
  });

  return (
    <SelecaoMassaProvider entidade="contratos" idsPagina={contratos.map((c) => c.id)} total={total}>
    <ContratosListaClient
      contratos={view}
      total={total}
      pagina={pagina}
      porPagina={porPagina}
      somaMensalFiltrada={porMes(agregadoFiltrado)}
      somaAnualFiltrada={equivalenteEmMeses(agregadoFiltrado, 12)}
      resumo={{
        ativos: cartoes.ativos.q, valorMensalTotal: valorMensalAtivos, valorAnualTotal: equivalenteEmMeses(gCobrando, 12), porComecar: { q: qtd(gPorComecar), v: porMes(gPorComecar) },
        vencendo: cartoes.vencendo.q, vencidos: cartoes.vencidos.q, diasAviso, cartoes,
      }}
      hoje={hojeChave}
      veCobrancas={veCobrancas}
      opcoesClientes={clientes}
      opcoesServicos={servicos.map((s) => ({ value: s.id, label: s.nome }))}
      opcoesContas={contas.map((c) => ({ value: c.id, label: c.nome }))}
      opcoesEquipes={[{ value: "SEM", label: "Sem equipe" }, ...equipes.map((e) => ({ value: e.id, label: e.nome })), ...colaboradores.map((t) => ({ value: `t:${t.id}`, label: t.nome }))]}
    />
    <BarraAcoesMassa lugar="celular" extra={<><AtualizarSelecionados contratos={view.map((c) => ({ id: c.id, numero: c.numero, cliente: c.cliente }))} /><ConfigurarCobrancaSelecionados /></>} />
    </SelecaoMassaProvider>
  );
}
