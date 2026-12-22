import { veFinanceiroDoCliente } from "@/lib/clientes/cabecalho";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { temModulo } from "@/lib/modulos/servidor";
import { pode } from "@/lib/permissoes";
import { SelecaoMassaProvider } from "@/components/acoes-massa/selecao";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import type { Metadata } from "next";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { passoCobranca } from "@/lib/financeiro/contrato-previsao";
import { whereContratos } from "@/lib/listas/filtros";
import { janela, lerPaginacao, paginaValida } from "@/lib/listagem";
import { ContratosListaClient } from "@/components/contratos/contratos-lista-client";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { condContratoAtivo, condContratoVencendo, condContratoVencido, contratoVencido } from "@/lib/contratos/vigencia";
import { situacaoDaVigencia } from "@/lib/contratos/renovacao";
import { diasAvisoContratoDaEmpresa } from "@/lib/contratos/renovacao-server";
import { opcoesDeClientes } from "@/lib/clientes/opcoes";

export const metadata: Metadata = { title: "Contratos" };

type SP = {
  busca?: string; status?: string; frequencia?: string;
  vigenciaInicio?: string; vigenciaFim?: string; valorMin?: string; valorMax?: string;
  clienteId?: string; sort?: string; dir?: string; pagina?: string; por?: string;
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

  const where = whereContratos(empresaId, sp, agora, diasAviso);
  const { pagina: paginaPedida, porPagina } = lerPaginacao(sp);
  const total = await prisma.contrato.count({ where });
  const pagina = paginaValida(paginaPedida, porPagina, total);

  // Os cartões do alto (item 4, como no CA): contagem e soma de cada situação, da empresa inteira (os filtros não mexem
  // neles; o que a lista filtrada soma fica na faixa da tabela). Mesmas regras de lib/contratos/vigencia
  const somaDe = (cond: object) =>
    prisma.contrato.groupBy({ by: ["periodicidade"], where: { empresaId, ...cond }, _sum: { valorMensal: true }, _count: { _all: true } });
  const ABERTAS = ["PREVISTO", "A_RECEBER", "ATRASADO"] as const;

  const [contratos, agregadoFiltrado, gAtivos, gVencendo, gVencidos, gEncerrados, gTodos, clientes] = await Promise.all([
    prisma.contrato.findMany({
      where,
      include: {
        cliente: { select: { id: true, nome: true, nomeFantasia: true, logo: true } },
        ordensServico: { where: comEscopo({ previsaoConclusao: { gte: hoje } }, filtroOrdens(u)), orderBy: { previsaoConclusao: "asc" }, take: 1, select: { id: true, numero: true, status: true, previsaoConclusao: true } },
        // Próximo vencimento: a cobrança em aberto mais antiga (a previsão do contrato ou a conta já liberada)
        contasReceber: {
          where: { status: { in: [...ABERTAS] }, dataVencimento: { not: null } },
          orderBy: [{ dataVencimento: "asc" }, { id: "asc" }], take: 1,
          select: { id: true, dataVencimento: true, valor: true, status: true },
        },
      },
      orderBy: [SORT_MAP[sort](dir), { id: "asc" }],
      ...janela(pagina, porPagina),
    }),
    prisma.contrato.groupBy({ by: ["periodicidade"], where, _sum: { valorMensal: true } }),
    // D14: ativos = Ativo e Em renovação; vencido = ativo com o fim antes de hoje (lib/contratos/vigencia)
    somaDe(condContratoAtivo()),
    somaDe(condContratoVencendo(diasAviso, agora)),
    somaDe(condContratoVencido(agora)),
    somaDe({ status: "ENCERRADO" }),
    // Todos: a lista padrão (sem os cancelados, como em OS e orçamentos)
    somaDe({ status: { not: "CANCELADO" } }),
    prisma.cliente.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, nomeFantasia: true }, orderBy: { nome: "asc" } }),
  ]);

  // D1: o valor é o de cada cobrança; no total, o equivalente por mês (trimestral R$ 900 = R$ 300/mês)
  const porMes = (grupos: { periodicidade: string; _sum: { valorMensal: unknown } }[]) =>
    Math.round(grupos.reduce((a, g) => a + Number(g._sum.valorMensal ?? 0) / passoCobranca(g.periodicidade), 0) * 100) / 100;
  const qtd = (grupos: { _count: { _all: number } }[]) => grupos.reduce((a, g) => a + g._count._all, 0);
  const valorMensalAtivos = porMes(gAtivos);
  const cartoes = {
    encerrados: { q: qtd(gEncerrados), v: porMes(gEncerrados) },
    vencidos: { q: qtd(gVencidos), v: porMes(gVencidos) },
    vencendo: { q: qtd(gVencendo), v: porMes(gVencendo) },
    ativos: { q: qtd(gAtivos), v: valorMensalAtivos },
    todos: { q: qtd(gTodos), v: porMes(gTodos) },
  };

  const view = contratos.map((c) => {
    const fim = c.dataFim;
    const vencido = contratoVencido(c, agora);
    const vencendo = c.status === "ATIVO" && situacaoDaVigencia(fim ? chaveDiaCivil(fim) : null, diasAviso, hojeChave) === "vencendo";
    return {
      id: c.id,
      numero: c.numero,
      cliente: c.cliente.nomeFantasia ?? c.cliente.nome,
      clienteLogo: c.cliente.logo ?? null,
      periodicidade: c.periodicidade,
      valorMensal: c.valorMensal ? Number(c.valorMensal) : null,
      dataInicio: c.dataInicio.toISOString(),
      dataFim: fim ? fim.toISOString() : null,
      status: c.status,
      vencido, vencendo,
      proximoVencimento: veCobrancas && c.contasReceber[0]?.dataVencimento
        ? { id: c.contasReceber[0].id, data: c.contasReceber[0].dataVencimento.toISOString(), valor: Number(c.contasReceber[0].valor), status: c.contasReceber[0].status }
        : null,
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
      resumo={{
        ativos: cartoes.ativos.q, valorMensalTotal: valorMensalAtivos, valorAnualTotal: valorMensalAtivos * 12,
        vencendo: cartoes.vencendo.q, vencidos: cartoes.vencidos.q, diasAviso, cartoes,
      }}
      hoje={hojeChave}
      veCobrancas={veCobrancas}
      opcoesClientes={opcoesDeClientes(clientes)}
    />
    <BarraAcoesMassa />
    </SelecaoMassaProvider>
  );
}
