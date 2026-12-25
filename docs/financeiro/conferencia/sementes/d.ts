// Semente do grupo D (orçamentos e vendas, contratos): o que a empresa de demonstração não tem.
// Tudo o que é daqui tem id "conf-d-…": rodar de novo apaga e cria outra vez, com as datas de hoje.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { EMPRESA, LOGIN_GESTORA, cnpjFicticio, telefone } from "@/scripts/vendas/demo-dados";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";

const hoje = new Date(Date.now() - 3 * 3600_000);
/** Dia civil a partir de hoje, e o dia `d` de um mês a partir deste */
const dia = (dias: number) => new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate() + dias));
const noMes = (meses: number, d: number) => new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + meses, d));
const id = (s: string | number) => `conf-d-${s}`;
const dec = (v: number) => new Prisma.Decimal(v.toFixed(2));
const MEU = { startsWith: "conf-d-" };

async function apagar(empresaId: string) {
  // o que o robô gravou para os clientes daqui sai junto
  const w = { empresaId, OR: [{ id: MEU }, { clienteId: MEU }] };
  await prisma.contaReceber.deleteMany({ where: w });
  await prisma.contrato.deleteMany({ where: w });
  await prisma.orcamento.deleteMany({ where: w });
}

async function main() {
  exigirBancoLocal();
  const { id: empresaId } = await prisma.empresa.findUniqueOrThrow({ where: { cnpj: EMPRESA.cnpj }, select: { id: true } });
  const { id: usuarioId } = await prisma.usuario.findFirstOrThrow({ where: { empresaId, email: LOGIN_GESTORA.email }, select: { id: true } });
  const { id: categoriaId } = await prisma.categoriaFinanceira.findFirstOrThrow({ where: { empresaId, nome: "Serviços avulsos" }, select: { id: true } });
  const { id: servicoId } = await prisma.servico.findFirstOrThrow({ where: { empresaId, codigo: "PREV-SPL" }, select: { id: true } });
  const { id: contaBancariaId } = await prisma.contaBancaria.findFirstOrThrow({ where: { empresaId, nome: "Conta principal" }, select: { id: true } });
  const produto = await prisma.produto.findFirstOrThrow({ where: { empresaId, nome: { startsWith: "Capacitor 45" } }, select: { id: true, nome: true } });
  await apagar(empresaId);

  // A categoria padrão do orçamento, se a empresa ainda não tem (outra semente pode ter criado)
  const padrao = { empresaId, operacao: "ORCAMENTO" };
  await prisma.categoriaPadrao.upsert({ where: { empresaId_operacao: padrao }, update: {}, create: { ...padrao, categoriaId } });

  const cliente = (k: string, nome: string, raiz: string, n: number) => prisma.cliente.upsert({
    where: { id: id(k) }, update: {},
    create: { id: id(k), empresaId, nome, nomeFantasia: nome, cpfCnpj: cnpjFicticio(raiz), email: `${k}@exemplo.exemplo`, telefone: telefone(n), cidade: "Goiânia", estado: "GO" },
  });
  await cliente("sorveteria", "Sorveteria Vento Sul", "684120010001", 71);
  await cliente("papelaria", "Papelaria Folha Nova", "684120020001", 72);
  await cliente("rede", "Rede Bem Viver Lojas", "684120030001", 73);

  // A conta vencida da sorveteria: o selo Inadimplente
  await prisma.contaReceber.create({ data: { id: id("vencida"), empresaId, clienteId: id("sorveteria"), numero: "CR-D01", descricao: "Troca do ventilador da câmara", valor: dec(310), dataVencimento: dia(-15), status: "A_RECEBER", formaPagamento: "PIX", categoriaId, contaBancariaId } });

  /* ── orçamentos e vendas ── */
  type Orc = { k: string; codigo: string; cli: string; nome: string; status: "RASCUNHO" | "ENVIADO" | "APROVADO"; valor: number; data?: Date; venda?: boolean; peca?: boolean };
  const orcamento = ({ k, codigo, cli, nome, status, valor, data = dia(0), venda, peca }: Orc) => {
    const item = { descricao: peca ? produto.nome : nome, quantidade: dec(1), valorUnitario: dec(valor), valorTotal: dec(valor) };
    return prisma.orcamento.create({ data: {
      id: id(k), empresaId, codigo, nome, clienteId: id(cli), criadoPorId: usuarioId, vendedorId: usuarioId, tokenPublico: id(k), status, categoriaId,
      dataOrcamento: data, dataVenda: venda ? data : null, validadeEm: dia(20), totalGeral: dec(valor), [peca ? "totalProdutos" : "totalServicos"]: dec(valor),
      enviadoEm: status === "ENVIADO" ? new Date() : null, assinadoEm: status === "APROVADO" ? new Date() : null, assinadoPor: status === "APROVADO" ? "Marina Duarte" : null,
      ...(peca ? { produtos: { create: [{ ...item, produtoId: produto.id }] } } : { servicos: { create: [{ ...item, servicoId }] } }),
    } });
  };
  await orcamento({ k: "o-rascunho", codigo: "ORC-2341", cli: "papelaria", nome: "Revisão do ar da loja", status: "RASCUNHO", valor: 420 });
  await orcamento({ k: "o-aprovado", codigo: "ORC-2342", cli: "papelaria", nome: "Troca do termostato da loja", status: "APROVADO", valor: 515.5 });
  await orcamento({ k: "v-aprovada", codigo: "ORC-2343", cli: "papelaria", nome: "Capacitor para o balcão", status: "APROVADO", valor: 96, venda: true, peca: true });
  await orcamento({ k: "v-enviada", codigo: "ORC-2344", cli: "papelaria", nome: "Limpeza do ar do escritório", status: "ENVIADO", valor: 230, venda: true });
  await orcamento({ k: "v-mes-passado", codigo: "ORC-2345", cli: "papelaria", nome: "Carga de gás do depósito", status: "APROVADO", valor: 340, venda: true, data: noMes(-1, 15) });

  /* ── contratos: 24 lojas (duas páginas e rolagem) e um de cada situação ── */
  const contrato = (k: string, numero: string, x: Partial<Prisma.ContratoUncheckedCreateInput> = {}) => prisma.contrato.create({ data: {
    id: id(k), empresaId, clienteId: id("rede"), numero, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: dec(180), valorTotal: dec(2160), vendedorId: usuarioId,
    dataInicio: dia(-120), dataFim: dia(245), diaVencimento: 10, diaFaturamento: 1, itens: { create: [{ descricao: "Manutenção preventiva da loja", valorUnitario: x.valorMensal as Prisma.Decimal ?? dec(180), servicoId }] }, ...x,
  } });
  for (let i = 1; i <= 24; i++) await contrato(`loja-${i}`, `LOJA-${String(i).padStart(2, "0")}`, { dataInicio: dia(-100 - i), dataFim: dia(265 - i) });
  const papelaria = { clienteId: id("papelaria") };
  await contrato("encerrado", "LOJA-31", { ...papelaria, status: "ENCERRADO", dataInicio: dia(-500), dataFim: dia(-135) });
  await contrato("vencendo", "LOJA-32", { ...papelaria, dataInicio: dia(-345), dataFim: dia(20) });
  await contrato("vencido", "LOJA-33", { ...papelaria, dataInicio: dia(-375), dataFim: dia(-10) });
  await contrato("reajustado", "LOJA-34", { ...papelaria, valorMensal: dec(210), dataInicio: noMes(-14, 5), formaPagamento: "PIX", contaBancariaId, servicoId });
  await prisma.reajusteContrato.create({ data: { id: id("reajuste"), empresaId, contratoId: id("reajustado"), data: new Date(), indice: "PERCENTUAL_FIXO", percentual: 5, valorAnterior: dec(200), valorNovo: dec(210), usuarioId } });
  // Com cobranças previstas: o Editar pergunta de qual em diante vale
  await contrato("previsto", "LOJA-35", { ...papelaria, formaPagamento: "BOLETO", contaBancariaId, dataInicio: dia(-60), dataFim: dia(305) });
  for (let m = 1; m <= 3; m++) {
    const v = noMes(m, 10);
    await prisma.contaReceber.create({ data: { id: id(`prev-${m}`), empresaId, clienteId: id("papelaria"), contratoId: id("previsto"), numero: `CR-D1${m}`, descricao: "Contrato LOJA-35", valor: dec(180), refMes: v.getUTCMonth() + 1, refAno: v.getUTCFullYear(), dataVencimento: v, status: "PREVISTO", formaPagamento: "BOLETO", categoriaId, contaBancariaId } });
  }
  console.log("Semente D: 3 clientes, 5 orçamentos e vendas, 29 contratos");
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
