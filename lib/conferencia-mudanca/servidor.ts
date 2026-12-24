/**
 * Conferência da mudança: os totais do Frivo, com a mesma regra das listas que cada linha abre, e os do sistema anterior
 * que a pessoa digitou. Sempre da empresa da sessão. Só lê cadastro e lançamento; grava apenas os totais digitados.
 */
import { prisma } from "@/lib/prisma";
import { hojeBR } from "@/lib/periodo";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { custosMedios } from "@/lib/estoque/custo";
import { arred } from "@/lib/estoque/regras";
import { reservadosDe } from "@/lib/estoque/servidor";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import {
  comparar, ITENS, itemDaConta, itemDoMes, nomeDoMes, porMes, repetidas,
  type ContaIgual, type GrupoItem, type ItemFixo, type Situacao, type TipoItem,
} from "@/lib/conferencia-mudanca/regras";

export interface ForaDaConta { rotulo: string; quantidade: number; valor?: number; href?: string }
export interface MesConferencia { item: string; mes: string; rotulo: string; quantidade: number; frivo: number; anterior: number | null; diferenca: number | null; situacao: Situacao; href: string }
export interface LinhaConferencia {
  item: string; grupo: GrupoItem; rotulo: string; tipo: TipoItem;
  /** null = o Frivo ainda não sabe (a conta bancária sem saldo inicial) */
  frivo: number | null;
  anterior: number | null; diferenca: number | null; situacao: Situacao;
  /** "48 contas", ao lado do valor em dinheiro */
  quantidade?: number;
  informadoPor: string | null; informadoEm: string | null;
  /** A lista com o que foi somado */
  href?: string;
  /** Onde procurar */
  fora: ForaDaConta[];
  meses: MesConferencia[];
  repetidas: ContaIgual[];
  /** As contas em aberto com o valor exato da diferença */
  mesmoValor: ContaIgual[];
}
export interface ArquivoImportado { id: string; entidade: string; arquivo: string; criadoEm: string; criados: number; atualizados: number; apagados: number }
export interface Conferencia { linhas: LinhaConferencia[]; arquivos: ArquivoImportado[]; guarda: boolean }

/** Os arquivos importados que alimentam cada item (ImportacaoLote.entidade) */
export const PLANILHAS_DO_ITEM: Partial<Record<ItemFixo, string[]>> = {
  clientes: ["clientes"], locais: ["unidades", "clientes"], equipamentos: ["equipamentos"], fornecedores: ["fornecedores"], produtos: ["produtos"],
  servicos: ["servicos"], colaboradores: ["colaboradores"], contratos: ["contratos"], mensalidades: ["contratos"], estoque: ["estoque"],
  receberAberto: ["lancamentos"], receberVencido: ["lancamentos"], pagarAberto: ["lancamentos"], pagarVencido: ["lancamentos"],
};

const LISTA_RECEBER = "/financeiro/contas-receber", LISTA_PAGAR = "/financeiro/contas-pagar";
const LIMITE_LISTA = 8;

export async function carregarConferencia(
  empresaId: string, ve: { dinheiro: boolean; custo: boolean; temModulo: (m: string) => boolean }, agora: Date = new Date(),
): Promise<Conferencia> {
  const financeiro = ve.dinheiro && ve.temModulo("financeiro");
  const comContratos = ve.temModulo("contratos");
  const comEstoque = ve.dinheiro && ve.custo && ve.temModulo("estoque");
  const hoje = new Date(`${hojeBR(agora)}T00:00:00.000Z`);
  const ativos = { empresaId, ativo: true }, inativos = { empresaId, ativo: false };

  let guarda = true;
  const [informados, clientes, clientesFora, locais, locaisFora, principais, equipamentos, equipamentosFora, fornecedores, fornecedoresFora, produtos, produtosFora,
    servicos, servicosFora, colaboradores, colaboradoresFora, contratos, lotes] = await Promise.all([
    prisma.conferenciaMudanca.findMany({ where: { empresaId }, select: { item: true, valor: true, informadoEm: true, informadoPor: { select: { nome: true } } } })
      // Sem a tabela (SQL ainda não aplicado) os totais do Frivo aparecem do mesmo jeito, só sem guardar os do outro sistema
      .catch((e) => { console.error("[conferência da mudança]", e); guarda = false; return []; }),
    prisma.cliente.count({ where: ativos }), prisma.cliente.count({ where: inativos }),
    prisma.unidade.count({ where: ativos }), prisma.unidade.count({ where: inativos }), prisma.unidade.count({ where: { ...ativos, principal: true, nome: { equals: "Principal", mode: "insensitive" } } }),
    prisma.equipamento.count({ where: ativos }), prisma.equipamento.count({ where: inativos }),
    prisma.fornecedor.count({ where: ativos }), prisma.fornecedor.count({ where: inativos }),
    prisma.produto.count({ where: ativos }), prisma.produto.count({ where: inativos }),
    prisma.servico.count({ where: ativos }), prisma.servico.count({ where: inativos }),
    prisma.tecnico.count({ where: ativos }), prisma.tecnico.count({ where: inativos }),
    comContratos ? prisma.contrato.groupBy({ by: ["status"], where: { empresaId }, _count: true, _sum: { valorMensal: true } }) : [],
    prisma.importacaoLote.findMany({
      where: { empresaId }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: 100,
      select: { id: true, entidade: true, arquivo: true, criadoEm: true, criados: true, atualizados: true, apagados: true },
    }).catch(() => []),
  ]);
  const doItem = new Map(informados.map((i) => [i.item, i]));
  const anteriorDe = (item: string) => { const i = doItem.get(item); return i ? Number(i.valor) : null; };

  const linha = (item: string, d: { grupo: GrupoItem; rotulo: string; tipo: TipoItem }, frivo: number | null, extra: Partial<LinhaConferencia> = {}): LinhaConferencia => {
    const i = doItem.get(item);
    const anterior = anteriorDe(item);
    return {
      item, grupo: d.grupo, rotulo: d.rotulo, tipo: d.tipo, frivo, anterior, ...comparar(anterior, frivo),
      informadoPor: i?.informadoPor?.nome ?? null, informadoEm: i?.informadoEm.toISOString() ?? null,
      fora: [], meses: [], repetidas: [], mesmoValor: [], ...extra,
    };
  };
  const fixa = (item: ItemFixo, frivo: number, extra: Partial<LinhaConferencia> = {}) => linha(item, ITENS[item], frivo, extra);
  const fora = (rotulo: string, quantidade: number, href?: string, valor?: number): ForaDaConta[] =>
    quantidade ? [{ rotulo, quantidade, ...(href && { href }), ...(valor !== undefined && { valor }) }] : [];

  const linhas: LinhaConferencia[] = [
    fixa("clientes", clientes, { href: "/clientes", fora: fora("Inativos", clientesFora, "/clientes?inativos=1") }),
    // O Principal que nasce sozinho com o cliente não existe no outro sistema: fica fora da conta e à vista em Onde procurar
    fixa("locais", locais - principais, {
      href: "/localizacoes",
      fora: [...fora("Inativos", locaisFora), ...fora("Principal, criado com o cliente", principais)],
    }),
    ...(ve.temModulo("equipamentos") ? [fixa("equipamentos", equipamentos, { href: "/equipamentos", fora: fora("Inativos", equipamentosFora) })] : []),
    fixa("fornecedores", fornecedores, { href: "/clientes?perfil=fornecedores", fora: fora("Inativos", fornecedoresFora, "/clientes?perfil=fornecedores&inativos=1") }),
    fixa("produtos", produtos, { href: "/estoque", fora: fora("Inativos", produtosFora) }),
    fixa("servicos", servicos, { href: hrefSecaoConfig("servicos"), fora: fora("Inativos", servicosFora) }),
    fixa("colaboradores", colaboradores, { href: "/colaboradores", fora: fora("Inativos", colaboradoresFora) }),
  ];

  if (comContratos) {
    // O contrato importado entra Suspenso: conta igual, porque no sistema anterior ele está ativo
    const vale = (s: string) => !["ENCERRADO", "CANCELADO"].includes(s);
    const qtd = (f: (s: string) => boolean) => contratos.filter((c) => f(c.status)).reduce((t, c) => t + c._count, 0);
    const mensal = (f: (s: string) => boolean) => arred2(contratos.filter((c) => f(c.status)).reduce((t, c) => t + Number(c._sum.valorMensal ?? 0), 0));
    const suspensos = (s: string) => s === "SUSPENSO", terminados = (s: string) => !vale(s);
    linhas.push(fixa("contratos", qtd(vale), {
      href: "/contratos", fora: [...fora("Suspensos (já estão na conta)", qtd(suspensos)), ...fora("Encerrados e cancelados", qtd(terminados))],
    }));
    if (ve.dinheiro) linhas.push(fixa("mensalidades", mensal(vale), { href: "/contratos", quantidade: qtd(vale), fora: fora("Encerrados e cancelados", qtd(terminados), undefined, mensal(terminados)) }));
  }

  if (financeiro) {
    const [receber, previstas, pagar, bancos, saldos] = await Promise.all([
      prisma.contaReceber.findMany({
        where: { empresaId, excluidaEm: null, status: { in: ["A_RECEBER", "ATRASADO"] } }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
        select: { id: true, numero: true, descricao: true, valor: true, valorRecebido: true, status: true, dataVencimento: true, clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } } },
      }),
      prisma.contaReceber.aggregate({ where: { empresaId, excluidaEm: null, status: "PREVISTO" }, _count: true, _sum: { valor: true } }),
      prisma.contaPagar.findMany({
        where: { empresaId, status: { in: ["PENDENTE", "VENCIDO", "PAGO_PARCIAL"] } }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
        select: { id: true, numero: true, descricao: true, saldoRestante: true, dataVencimento: true, fornecedorId: true, fornecedor: true, fornecedorCadastro: { select: { nome: true } } },
      }),
      prisma.contaBancaria.findMany({ where: ativos, orderBy: { nome: "asc" }, select: { id: true, nome: true, saldoInicialEm: true } }),
      saldosDaEmpresa(empresaId, agora),
    ]);
    type Aberta = ContaIgual & { pessoa: string; vence: Date | null };
    const dia = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
    const aReceber: Aberta[] = receber.map((c) => ({
      id: c.id, numero: String(c.numero ?? ""), nome: c.cliente ? nomeExibido(c.cliente) ?? c.cliente.nome : "Sem cliente", descricao: c.descricao, vencimento: dia(c.dataVencimento),
      falta: saldoDaConta(c), pessoa: c.clienteId ?? "", vence: c.dataVencimento,
    }));
    const aPagar: Aberta[] = pagar.map((c) => {
      const nome = c.fornecedorCadastro?.nome ?? c.fornecedor ?? "Sem fornecedor";
      return { id: c.id, numero: String(c.numero ?? ""), nome, descricao: c.descricao, vencimento: dia(c.dataVencimento), falta: Number(c.saldoRestante), pessoa: c.fornecedorId ?? nome, vence: c.dataVencimento };
    });

    const dinheiro = (aberto: ItemFixo, vencido: ItemFixo, contas: Aberta[], lista: string, foraDaConta: ForaDaConta[]): LinhaConferencia[] => {
      const publica = ({ pessoa: _p, vence: _v, ...c }: Aberta): ContaIgual => c;
      const montar = (item: ItemFixo, l: Aberta[], href: string, comMeses: boolean) => {
        const base = fixa(item, arred2(l.reduce((t, c) => t + c.falta, 0)), { href, quantidade: l.length, fora: item === aberto ? foraDaConta : [] });
        const dif = base.diferenca;
        if (dif) {
          base.repetidas = dif > 0 ? repetidas(l.map(({ vence: _v, ...c }) => c)).slice(0, LIMITE_LISTA) : [];
          base.mesmoValor = dif > 0 ? l.filter((c) => Math.round(c.falta * 100) === Math.round(dif * 100)).slice(0, LIMITE_LISTA).map(publica) : [];
        }
        if (comMeses) {
          const meses = new Map(porMes(l.map((c) => ({ vencimento: c.vence, falta: c.falta }))).map((m) => [m.mes, m]));
          // O mês que só o sistema anterior tem continua na lista: é justamente o que não foi importado
          for (const i of informados) if (i.item.startsWith(`${item}:`)) { const mes = i.item.slice(item.length + 1); if (!meses.has(mes)) meses.set(mes, { mes, quantidade: 0, valor: 0 }); }
          base.meses = [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes)).map((m) => {
            const chave = itemDoMes(item, m.mes), anterior = anteriorDe(chave);
            return {
              item: chave, mes: m.mes, rotulo: nomeDoMes(m.mes), quantidade: m.quantidade, frivo: m.valor, anterior, ...comparar(anterior, m.valor),
              href: m.mes === "sem" ? href : `${lista}?mes=${m.mes}&card=EM_ABERTO`,
            };
          });
        }
        return base;
      };
      const antes = contas.filter((c) => c.vence && c.vence < hoje);
      return [montar(aberto, contas, `${lista}?periodo=todos&card=EM_ABERTO`, true), montar(vencido, antes, `${lista}?periodo=todos&card=VENCIDO`, false)];
    };
    linhas.push(
      ...dinheiro("receberAberto", "receberVencido", aReceber, LISTA_RECEBER, fora("Previstas dos contratos, ainda sem cobrança", previstas._count, undefined, Number(previstas._sum.valor ?? 0))),
      ...dinheiro("pagarAberto", "pagarVencido", aPagar, LISTA_PAGAR, []),
    );
    for (const b of bancos) {
      linhas.push(linha(itemDaConta(b.id), { grupo: "Saldo das contas", rotulo: b.nome, tipo: "valor" }, b.saldoInicialEm ? saldos.porConta.get(b.id) ?? 0 : null, { href: `/financeiro/contas-financeiras/${b.id}` }));
    }
  }

  if (comEstoque) {
    const itens = await prisma.produto.findMany({ where: { empresaId, controlaEstoque: true, ativo: true }, select: { id: true, saldo: true } });
    const [custos, reservados] = await Promise.all([custosMedios(empresaId, itens.map((p) => p.id)), reservadosDe(empresaId, null)]);
    const total = (p: { id: string; saldo: unknown }) => arred(Number(p.saldo) + (reservados.get(p.id) ?? 0));
    const semCusto = itens.filter((p) => total(p) > 0 && !custos.has(p.id)).length;
    const valor = arred2(itens.reduce((t, p) => t + total(p) * (custos.get(p.id) ?? 0), 0));
    const nova = fixa("estoque", valor, { href: "/estoque", fora: fora("Produtos com saldo e sem custo", semCusto) });
    const i = linhas.findIndex((l) => l.grupo === "Saldo das contas");
    if (i < 0) linhas.push(nova); else linhas.splice(i, 0, nova);
  }

  return {
    linhas, guarda,
    arquivos: lotes.map((l) => ({ ...l, criadoEm: l.criadoEm.toISOString() })),
  };
}

const arred2 = (v: number) => Math.round(v * 100) / 100;

/** Grava (ou apaga, com `valor` null) o total do sistema anterior de um item. A conta bancária precisa ser da empresa */
export async function informarAnterior(empresaId: string, usuarioId: string, item: string, valor: number | null, contaId?: string): Promise<boolean> {
  if (contaId && !(await prisma.contaBancaria.count({ where: { id: contaId, empresaId } }))) return false;
  if (valor === null) await prisma.conferenciaMudanca.deleteMany({ where: { empresaId, item } });
  else {
    const dados = { valor, informadoPorId: usuarioId, informadoEm: new Date() };
    await prisma.conferenciaMudanca.upsert({ where: { empresaId_item: { empresaId, item } }, create: { empresaId, item, ...dados }, update: dados });
  }
  return true;
}
