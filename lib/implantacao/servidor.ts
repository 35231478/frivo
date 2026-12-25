/**
 * Implantação — as contagens reais da empresa da sessão (lib/implantacao/etapas faz o resto).
 * Só conta: nada aqui grava.
 */
import { prisma } from "@/lib/prisma";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { ETAPAS_IDS, montarEtapas, progresso, type Conferencia, type Contagens, type EtapaId } from "@/lib/implantacao/etapas";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";
import { hojeBR } from "@/lib/periodo";

const preenchido = (s: string | null | undefined) => !!s && s.trim() !== "";

export async function contarImplantacao(empresaId: string): Promise<Contagens> {
  const [empresa, tiposOs, usuarios, clientes, unidades, contatos, equipamentos, produtosEstoque, produtosComSaldo, colaboradores, veiculos, contratos, pmocs] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, cnpj: true, endereco: true, cidade: true, logo: true } }),
    prisma.tipoOs.count({ where: { empresaId, ativo: true } }),
    prisma.usuario.count({ where: { empresaId, ativo: true } }),
    prisma.cliente.count({ where: { empresaId, ativo: true } }),
    prisma.unidade.count({ where: { empresaId, ativo: true } }),
    prisma.contatoCliente.count({ where: { empresaId } }),
    prisma.equipamento.count({ where: { empresaId, ativo: true } }),
    prisma.produto.count({ where: { empresaId, ativo: true, controlaEstoque: true } }),
    prisma.produto.count({ where: { empresaId, ativo: true, controlaEstoque: true, movimentacoes: { some: {} } } }),
    prisma.tecnico.count({ where: { empresaId, ativo: true } }),
    prisma.veiculo.count({ where: { empresaId } }),
    prisma.contrato.count({ where: { empresaId } }),
    prisma.pmoc.count({ where: { empresaId } }),
  ]);
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { orcamentoCobrancaMateriais: true } });
  // Etapa opcional "Fotos dos equipamentos": conta sem ler as fotos (só se a lista tem alguma)
  const equipamentosComEtiqueta = await prisma.equipamento.count({ where: { empresaId, ativo: true, qrcode: { isNot: null } } });
  const equipamentosComFoto = await prisma.equipamento.count({ where: { empresaId, ativo: true, NOT: { fotos: { isEmpty: true } } } });
  // O login do app é um usuário com o papel de técnico (o cadastro do colaborador se liga a ele pelo e-mail).
  // As contagens do financeiro são da etapa opcional da mudança de sistema: contas com saldo, plano, centros, fornecedores e as contas lançadas
  const [colaboradoresComApp, servicos, ordens, contasFinanceiras, contasComSaldo, categorias, centrosCusto, fornecedores, contasReceber, contasPagar] = await Promise.all([
    prisma.usuario.count({ where: { empresaId, ativo: true, role: "TECNICO" } }),
    prisma.servico.count({ where: { empresaId, ativo: true } }),
    prisma.ordemServico.count({ where: { empresaId } }),
    prisma.contaBancaria.count({ where: { empresaId, ativo: true } }),
    prisma.contaBancaria.count({ where: { empresaId, ativo: true, saldoInicialEm: { not: null }, saldoInicial: { not: 0 } } }),
    prisma.categoriaFinanceira.count({ where: { empresaId, ativo: true, grupo: false } }),
    prisma.centroCusto.count({ where: { empresaId, ativo: true } }),
    prisma.fornecedor.count({ where: { empresaId, ativo: true } }),
    prisma.contaReceber.count({ where: { empresaId, excluidaEm: null } }),
    prisma.contaPagar.count({ where: { empresaId, status: { not: "CANCELADO" } } }),
  ]);
  return {
    colaboradoresComApp, servicos, contasFinanceiras, ordens,
    dadosEmpresa: !!empresa && preenchido(empresa.nome) && preenchido(empresa.cnpj) && preenchido(empresa.endereco) && preenchido(empresa.cidade),
    logo: preenchido(empresa?.logo),
    tiposOs, usuarios, clientes, unidades, contatos, equipamentos, equipamentosComFoto, equipamentosComEtiqueta, produtosEstoque, produtosComSaldo, colaboradores, veiculos, contratos, pmocs,
    cobrancaMateriais: cfg?.orcamentoCobrancaMateriais ?? null,
    financeiro: { contasFinanceiras, contasComSaldo, categorias, centrosCusto, fornecedores, contasReceber, contasPagar },
  };
}

/** As etapas marcadas "Não se aplica / fazer depois" (só ids conhecidos; lixo na coluna é ignorado). */
export async function etapasDispensadas(empresaId: string): Promise<EtapaId[]> {
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { implantacaoDispensadas: true } });
  return (cfg?.implantacaoDispensadas ?? []).filter((x): x is EtapaId => (ETAPAS_IDS as string[]).includes(x));
}

/** Marca ou reabre uma etapa ("Não se aplica / fazer depois"). Cria a linha de configuração da empresa se faltar. */
export async function marcarEtapa(empresaId: string, etapa: EtapaId, dispensada: boolean): Promise<EtapaId[]> {
  return prisma.$transaction(async (tx) => {
    const cfg = await tx.configuracao.upsert({ where: { empresaId }, create: { empresaId }, update: {}, select: { implantacaoDispensadas: true } });
    const atual = new Set(cfg.implantacaoDispensadas);
    if (dispensada) atual.add(etapa); else atual.delete(etapa);
    // Sempre na ordem das etapas (e só ids conhecidos)
    const lista = ETAPAS_IDS.filter((id) => atual.has(id));
    await tx.configuracao.update({ where: { empresaId }, data: { implantacaoDispensadas: lista } });
    return lista;
  });
}

/**
 * Virada: os totais para conferir com o sistema anterior. Em aberto pelo saldo que falta (a mesma regra das listas);
 * vencido = antes de hoje (Brasília); o saldo das contas é o de hoje, pela regra do extrato.
 */
export async function conferenciaDaVirada(empresaId: string, agora: Date = new Date()): Promise<Conferencia> {
  const hoje = new Date(`${hojeBR(agora)}T00:00:00.000Z`);
  const [receber, pagar, ligadas, contas] = await Promise.all([
    prisma.contaReceber.findMany({
      where: { empresaId, excluidaEm: null, status: { in: ["A_RECEBER", "ATRASADO"] } },
      select: { valor: true, valorRecebido: true, status: true, dataVencimento: true },
    }),
    prisma.contaPagar.aggregate({ where: { empresaId, status: { in: ["PENDENTE", "VENCIDO", "PAGO_PARCIAL"] } }, _sum: { saldoRestante: true }, _count: true }),
    prisma.contaReceber.count({ where: { empresaId, excluidaEm: null, contratoId: { not: null }, refAno: { not: null }, medicaoId: null, status: { notIn: ["PREVISTO", "CANCELADO"] } } }),
    prisma.contaBancaria.findMany({ where: { empresaId, ativo: true }, select: { saldoInicialEm: true } }),
  ]);
  const centavos = (v: number) => Math.round(v * 100);
  let aberto = 0, vencido = 0;
  for (const r of receber) {
    const falta = centavos(saldoDaConta(r));
    aberto += falta;
    if (r.dataVencimento && r.dataVencimento < hoje) vencido += falta;
  }
  const saldoContas = contas.length && contas.every((c) => c.saldoInicialEm) ? (await saldosDaEmpresa(empresaId, agora)).ativas : null;
  return {
    receberAberto: { qtd: receber.length, valor: aberto / 100 },
    receberVencido: vencido / 100,
    pagarAberto: { qtd: pagar._count, valor: Number(pagar._sum.saldoRestante ?? 0) },
    saldoContas,
    ligadasAContrato: ligadas,
  };
}

/** Etapas e progresso da empresa, com os módulos que ela tem ligados e as etapas marcadas. `conferencia`: os totais da virada. */
export async function carregarImplantacao(empresaId: string, o: { conferencia?: boolean } = {}) {
  const [c, desligados, dispensadas] = await Promise.all([contarImplantacao(empresaId), modulosDesligados(empresaId), etapasDispensadas(empresaId)]);
  if (o.conferencia && empresaTemModulo(desligados, "financeiro")) c.conferencia = await conferenciaDaVirada(empresaId);
  const etapas = montarEtapas(c, (m) => empresaTemModulo(desligados, m), dispensadas);
  return { etapas, progresso: progresso(etapas) };
}
