/**
 * MASSA GRANDE para medir os relatórios (volume e situações limite).
 *
 * Cria, num banco LOCAL, a empresa fictícia "Volume Fictícia Climatização" com 3 anos de operação (jan/2024 a
 * dez/2026, e o que vence até fev/2027): 1.500 clientes, 300 fornecedores, 12 centros de custo, 6 vendedores,
 * 20 técnicos, 200 contratos com a fatura do mês, 5.000 OS (com a atividade e o prazo), 1.500 orçamentos e
 * 50.000 lançamentos (30.000 a receber e 20.000 a pagar), com recebimentos, pagamentos, perdas, cancelamentos,
 * retenções, rateios e estoque (300 produtos e 15.000 movimentações). Tudo inventado, com sorteio de semente fixa:
 * rodar de novo dá os mesmos números.
 *
 * Também cria a usuária "Sem Permissão" (perfil só de OS), para conferir que os relatórios financeiros recusam.
 *
 * Idempotente: apaga a empresa (pelo CNPJ fictício) e cria de novo. Só roda com DATABASE_URL apontando para o
 * próprio computador (exigirBancoLocal): nunca em produção.
 *
 *   DATABASE_URL=postgresql://…@localhost/frivo_volume npx vite-node --config vitest.config.ts scripts/relatorios/semear-volume.ts
 */
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PRESETS, montarPermissoes } from "@/lib/permissoes";
import { criarPlanoPadrao } from "@/lib/financeiro/plano-categorias-server";
import { exigirBancoLocal } from "../vendas/banco-local";

export const CNPJ_VOLUME = "00.000.000/0001-91";
export const LOGIN_VOLUME = { email: "gestao@volume.exemplo", senha: "volume-2026", nome: "Gestão Volume" };
export const LOGIN_SEM_PERMISSAO = { email: "campo@volume.exemplo", senha: "volume-2026", nome: "Sem Permissão" };

export const QTD = { clientes: 1500, fornecedores: 300, centros: 12, vendedores: 6, tecnicos: 20, contratos: 200, os: 5000, orcamentos: 1500, receber: 30_000, pagar: 20_000, produtos: 300, movimentos: 15_000 };

/* ───────────── sorteio de semente fixa (mulberry32) ───────────── */
let semente = 20261222;
function aleatorio() {
  semente |= 0; semente = (semente + 0x6d2b79f5) | 0;
  let t = Math.imul(semente ^ (semente >>> 15), 1 | semente);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const entre = (a: number, b: number) => a + Math.floor(aleatorio() * (b - a + 1));
const escolher = <T,>(l: readonly T[]) => l[Math.floor(aleatorio() * l.length)];
const chance = (p: number) => aleatorio() < p;
const dec = (n: number) => new Prisma.Decimal(n.toFixed(2));

/* ───────────── datas ───────────── */
const INICIO = Date.UTC(2024, 0, 1);
const HOJE = Date.UTC(2026, 11, 22, 12);
const DIA = 86_400_000;
/** Um dia (meio-dia UTC) entre 01/01/2024 e `ate` (padrão: fim de fev/2027) */
const diaSorteado = (ate = Date.UTC(2027, 1, 28)) => new Date(INICIO + Math.floor(aleatorio() * ((ate - INICIO) / DIA)) * DIA + 12 * 3600_000);
const soma = (d: Date, dias: number) => new Date(d.getTime() + dias * DIA);

let seq = 0;
const novoId = (p: string) => `vol${p}${(seq++).toString(36).padStart(7, "0")}`;

async function emLotes<T>(nome: string, linhas: T[], gravar: (l: T[]) => Promise<unknown>, tam = 2000) {
  for (let i = 0; i < linhas.length; i += tam) await gravar(linhas.slice(i, i + tam));
  console.log(`  ${nome}: ${linhas.length.toLocaleString("pt-BR")}`);
}

async function apagar() {
  const antiga = await prisma.empresa.findFirst({ where: { cnpj: CNPJ_VOLUME }, select: { id: true } });
  if (!antiga) return;
  // Como no seed da demonstração: passadas por todas as tabelas com empresa_id, até as dependências se resolverem
  const tabelas = await prisma.$queryRaw<{ t: string }[]>`
    SELECT table_name AS t FROM information_schema.columns
    WHERE column_name = 'empresa_id' AND table_schema = current_schema() AND table_name <> 'empresas'`;
  // As tabelas sem empresa_id que apontam para as da empresa
  await prisma.$executeRawUnsafe(`DELETE FROM pagamentos_conta_pagar p USING contas_pagar c WHERE p.conta_pagar_id = c.id AND c.empresa_id = $1`, antiga.id);
  await prisma.$executeRawUnsafe(`DELETE FROM medicao_itens i USING medicoes m WHERE i.medicao_id = m.id AND m.empresa_id = $1`, antiga.id);
  let faltam = tabelas.map((x) => x.t);
  for (let passada = 0; faltam.length && passada < 25; passada++) {
    const ainda: string[] = [];
    for (const t of faltam) {
      try { await prisma.$executeRawUnsafe(`DELETE FROM "${t}" WHERE empresa_id = $1`, antiga.id); } catch { ainda.push(t); }
    }
    faltam = ainda;
  }
  await prisma.$executeRawUnsafe(`DELETE FROM empresas WHERE id = $1`, antiga.id);
}

const NOMES = ["Atlas", "Boreal", "Cedro", "Delta", "Eixo", "Farol", "Granito", "Horizonte", "Ipê", "Jade", "Lume", "Monte", "Norte", "Oásis", "Pinho", "Quartzo", "Rio", "Sol", "Trevo", "Vale"];
const RAMOS = ["Condomínio", "Clínica", "Hotel", "Escola", "Supermercado", "Academia", "Restaurante", "Escritório", "Loja", "Indústria"];

async function main() {
  exigirBancoLocal();
  const t0 = Date.now();
  await apagar();
  console.log("Volume Fictícia Climatização: criando…");

  const empresa = await prisma.empresa.create({ data: { nome: "Volume Fictícia Climatização Ltda", nomeFantasia: "Volume Fictícia", cnpj: CNPJ_VOLUME, email: "contato@volume.exemplo", cidade: "Cidade Exemplo", estado: "SP", plano: "PROFISSIONAL" } });
  const empresaId = empresa.id;
  await prisma.configuracao.create({ data: { empresaId } });
  const senha = await bcrypt.hash(LOGIN_VOLUME.senha, 10);
  const gestor = await prisma.usuario.create({ data: { empresaId, nome: LOGIN_VOLUME.nome, email: LOGIN_VOLUME.email, senha, role: "ADMIN" } });
  // Sem permissão: um perfil só de OS (sem o financeiro)
  const perfilCampo = await prisma.perfilAcesso.create({
    data: { empresaId, nome: "Só OS", tipo: "PERSONALIZADO", permissoes: montarPermissoes({ ordens: ["visualizar"] }) as unknown as Prisma.InputJsonValue },
  });
  await prisma.usuario.create({ data: { empresaId, nome: LOGIN_SEM_PERMISSAO.nome, email: LOGIN_SEM_PERMISSAO.email, senha, role: "OPERADOR", perfilAcessoId: perfilCampo.id } });
  void PRESETS;

  /* ── plano de categorias, centros, contas bancárias ── */
  await criarPlanoPadrao(prisma, empresaId);
  const cats = await prisma.categoriaFinanceira.findMany({ where: { empresaId, grupo: false }, select: { id: true, tipo: true, nome: true } });
  const catReceita = cats.filter((c) => c.tipo === "RECEITA").map((c) => c.id);
  const catDespesa = cats.filter((c) => c.tipo === "DESPESA").map((c) => c.id);
  const centros = Array.from({ length: QTD.centros }, (_, i) => ({ id: novoId("cc"), empresaId, nome: i < 8 ? `Obra ${NOMES[i]}` : ["Administrativo", "Comercial", "Manutenção", "Instalação"][i - 8] }));
  await prisma.centroCusto.createMany({ data: centros });
  const bancos = ["Conta principal", "Conta reserva", "Caixa"].map((nome, i) => ({ id: novoId("cb"), empresaId, nome, banco: "Banco Exemplo", agencia: "0001", conta: `1000${i}-0`, padrao: i === 0, saldoInicial: dec(50_000), saldoInicialEm: new Date(INICIO) }));
  await prisma.contaBancaria.createMany({ data: bancos });

  /* ── pessoas ── */
  const vendedores = Array.from({ length: QTD.vendedores }, (_, i) => ({ id: novoId("us"), empresaId, nome: `Vendedor ${NOMES[i]}`, email: `vendedor${i}@volume.exemplo`, senha, role: "OPERADOR" as const }));
  await prisma.usuario.createMany({ data: vendedores });
  const tecnicos = Array.from({ length: QTD.tecnicos }, (_, i) => ({ id: novoId("tc"), empresaId, nome: `Técnico ${NOMES[i % 20]} ${i + 1}`, cpf: `000.000.${String(100 + i).padStart(3, "0")}-00`, telefone: `(11) 90000-${String(1000 + i)}` }));
  await prisma.tecnico.createMany({ data: tecnicos });
  const clientes = Array.from({ length: QTD.clientes }, (_, i) => ({
    id: novoId("cl"), empresaId, nome: `${RAMOS[i % RAMOS.length]} ${NOMES[Math.floor(i / RAMOS.length) % 20]} ${i + 1} (fictício)`,
    cpfCnpj: `00.${String(100 + (i % 900)).padStart(3, "0")}.${String(i).padStart(3, "0").slice(-3)}/0001-${String(i % 100).padStart(2, "0")}`,
    criadoEm: diaSorteado(Date.UTC(2026, 5, 30)),
  }));
  await emLotes("clientes", clientes, (l) => prisma.cliente.createMany({ data: l }));
  const fornecedores = Array.from({ length: QTD.fornecedores }, (_, i) => ({ id: novoId("fo"), empresaId, nome: `Fornecedor ${NOMES[i % 20]} ${i + 1} (fictício)`, documento: `11.${String(i).padStart(3, "0")}.000/0001-00` }));
  await prisma.fornecedor.createMany({ data: fornecedores });

  /* ── contratos: a fatura (medição) de cada mês de vigência, com a conta a receber ── */
  const contratos = clientes.slice(0, QTD.contratos).map((c, i) => {
    const inicio = diaSorteado(Date.UTC(2026, 8, 1));
    const meses = escolher([12, 24, 36]);
    const fim = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() + meses, inicio.getUTCDate(), 12));
    const status = fim.getTime() < HOJE ? (chance(0.5) ? "ENCERRADO" : "VENCIDO") : chance(0.05) ? "SUSPENSO" : "ATIVO";
    return { id: novoId("ct"), empresaId, clienteId: c.id, numero: `CT-${String(i + 1).padStart(4, "0")}`, tipo: "MANUTENCAO_PREVENTIVA" as const, dataInicio: inicio, dataFim: fim, status: status as "ATIVO", valorMensal: dec(entre(8, 60) * 100), vendedorId: escolher(vendedores).id, centroCustoId: escolher(centros).id, categoriaId: escolher(catReceita) };
  });
  await prisma.contrato.createMany({ data: contratos });

  const medicoes: Prisma.MedicaoCreateManyInput[] = [];
  const itensMedicao: Prisma.MedicaoItemCreateManyInput[] = [];
  const receber: Prisma.ContaReceberCreateManyInput[] = [];
  const recebimentos: Prisma.ContaReceberRecebimentoCreateManyInput[] = [];
  let numCr = 1, numMed = 1;

  /** Uma conta a receber, com o recebimento quando a sorte diz que já foi paga */
  function novaReceber(d: { clienteId: string; valor: number; venc: Date; competencia: Date; categoriaId: string; centroCustoId: string | null; descricao: string; medicaoId?: string; orcamentoId?: string; contratoId?: string; retencao?: boolean }) {
    const id = novoId("cr");
    const vencido = d.venc.getTime() < HOJE;
    const sorte = aleatorio();
    let status: Prisma.ContaReceberCreateManyInput["status"] = vencido ? "ATRASADO" : "A_RECEBER";
    let valorRecebido = 0, dataRecebimento: Date | null = null;
    let extra: Partial<Prisma.ContaReceberCreateManyInput> = {};
    if (vencido && sorte < 0.86) {
      status = "RECEBIDO"; valorRecebido = d.valor; dataRecebimento = soma(d.venc, entre(-3, 20));
      if (dataRecebimento.getTime() > HOJE) dataRecebimento = new Date(HOJE - DIA);
    } else if (vencido && sorte < 0.89) {
      // recebida em parte
      status = "ATRASADO"; valorRecebido = Math.round(d.valor * 0.4 * 100) / 100; dataRecebimento = soma(d.venc, entre(1, 15));
      if (dataRecebimento.getTime() > HOJE) dataRecebimento = new Date(HOJE - DIA);
    } else if (vencido && sorte < 0.91) {
      status = "PERDA"; extra = { perdaEm: soma(d.venc, 120 < (HOJE - d.venc.getTime()) / DIA ? 120 : 1), motivoPerda: "Cliente sem retorno", valorPerda: dec(d.valor) };
    } else if (sorte > 0.98) {
      status = "CANCELADO"; extra = { canceladaEm: soma(d.competencia, 2), motivoCancelamento: "Lançado em duplicidade" };
    }
    const ret = d.retencao ? { retIssAliquota: dec(5), retIrAliquota: dec(1.5), retPisAliquota: dec(0.65), retCofinsAliquota: dec(3), retCsllAliquota: dec(1), retInssAliquota: dec(chance(0.3) ? 11 : 0) } : {};
    const valorRetencoes = d.retencao ? Math.round(d.valor * (5 + 1.5 + 0.65 + 3 + 1) / 100 * 100) / 100 : 0;
    receber.push({
      id, empresaId, clienteId: d.clienteId, numero: `CR-${String(numCr++).padStart(6, "0")}`, descricao: d.descricao, valor: dec(d.valor),
      status, dataVencimento: d.venc, vencimentoOriginal: d.venc, dataCompetencia: d.competencia, dataRecebimento, valorRecebido: dec(valorRecebido),
      formaPagamento: escolher(["BOLETO", "PIX", "TRANSFERENCIA"] as const), categoriaId: d.categoriaId, centroCustoId: d.centroCustoId, contaBancariaId: escolher(bancos).id,
      medicaoId: d.medicaoId, orcamentoId: d.orcamentoId, contratoId: d.medicaoId ? undefined : d.contratoId,
      ...ret, valorRetencoes: dec(valorRetencoes), valorBruto: d.retencao ? dec(d.valor) : undefined, ...extra,
      criadoEm: d.competencia,
    });
    if (valorRecebido > 0 && dataRecebimento) {
      recebimentos.push({ id: novoId("rc"), empresaId, contaReceberId: id, valor: dec(valorRecebido), data: dataRecebimento, formaPagamento: "PIX", contaBancariaId: escolher(bancos).id, usuarioId: gestor.id, jurosMulta: chance(0.1) ? dec(entre(5, 80)) : undefined, desconto: chance(0.05) ? dec(entre(5, 50)) : undefined });
    }
    return id;
  }

  for (const c of contratos) {
    for (let k = 0; ; k++) {
      const venc = new Date(Date.UTC(c.dataInicio.getUTCFullYear(), c.dataInicio.getUTCMonth() + k, 10, 12));
      if (venc > c.dataFim || venc.getTime() > Date.UTC(2027, 1, 10)) break;
      const medId = novoId("md");
      const valor = Number(c.valorMensal);
      medicoes.push({ id: medId, empresaId, clienteId: c.clienteId, contratoId: c.id, numero: `FAT-${String(numMed++).padStart(6, "0")}`, tokenPublico: `tok-${medId}`, tipo: "MENSAL_FIXO", mes: venc.getUTCMonth() + 1, ano: venc.getUTCFullYear(), status: venc.getTime() < HOJE ? "PAGO" : "APROVADA", valorTotal: dec(valor), valorLiquido: dec(valor), vendedorId: c.vendedorId, dataVencimento: venc, criadoEm: soma(venc, -15) });
      itensMedicao.push({ id: novoId("mi"), medicaoId: medId, descricao: "Manutenção preventiva mensal", valorUnitario: dec(valor), valorTotal: dec(valor), quantidade: dec(1) });
      novaReceber({ clienteId: c.clienteId, valor, venc, competencia: soma(venc, -9), categoriaId: c.categoriaId, centroCustoId: c.centroCustoId, descricao: `${c.numero} — mensalidade`, medicaoId: medId, contratoId: c.id, retencao: chance(0.12) });
    }
  }

  /* ── OS: 5.000 em 3 anos, com a atividade (prazo, início e conclusão); parte faturada em fatura avulsa ── */
  const os: Prisma.OrdemServicoCreateManyInput[] = [];
  const atividades: Prisma.AtividadeOsCreateManyInput[] = [];
  for (let i = 0; i < QTD.os; i++) {
    const cliente = escolher(clientes);
    const aberta = diaSorteado(Date.UTC(2026, 11, 20));
    const prazo = soma(aberta, entre(2, 15));
    const concluida = aberta.getTime() < HOJE - 20 * DIA || chance(0.5) ? soma(aberta, entre(1, 20)) : null;
    const cancelada = !concluida && chance(0.1);
    const id = novoId("os");
    os.push({ id, empresaId, numero: `OS-${String(i + 1).padStart(5, "0")}`, clienteId: cliente.id, criadoPorId: gestor.id, descricao: escolher(["Manutenção corretiva", "Limpeza de split", "Troca de compressor", "Instalação de split", "Visita técnica"]), status: cancelada ? "CANCELADA" : concluida ? "CONCLUIDA" : escolher(["AGENDADA", "EM_ANDAMENTO", "AGUARDANDO_PECA"] as const), prioridade: escolher(["NORMAL", "NORMAL", "ALTA", "URGENTE"] as const), vendedorId: chance(0.6) ? escolher(vendedores).id : undefined, dataInicio: aberta, dataConclusao: concluida, prazoExecucao: prazo, criadoEm: aberta });
    atividades.push({ id: novoId("at"), empresaId, ordemServicoId: id, titulo: "Atendimento", tecnicoId: escolher(tecnicos).id, status: cancelada ? "CANCELADA" : concluida ? "CONCLUIDA" : "AGENDADA", dataAgendada: aberta, prazo, iniciadaEm: concluida ? aberta : null, concluidaEm: concluida, duracaoMin: concluida ? entre(30, 480) : null });
  }
  // Fatura avulsa: metade das OS concluídas, em grupos de 1 a 3 do mesmo cliente
  const concluidas = os.filter((o) => o.status === "CONCLUIDA");
  for (let i = 0; i < concluidas.length / 2; i += 1) {
    const o = concluidas[i * 2];
    if (!o) break;
    const medId = novoId("md");
    const valor = entre(3, 60) * 50;
    const venc = soma(o.dataConclusao as Date, 15);
    medicoes.push({ id: medId, empresaId, clienteId: o.clienteId, numero: `FAT-${String(numMed++).padStart(6, "0")}`, tokenPublico: `tok-${medId}`, tipo: "ADICIONAL", avulsa: true, mes: venc.getUTCMonth() + 1, ano: venc.getUTCFullYear(), status: venc.getTime() < HOJE ? "PAGO" : "APROVADA", valorTotal: dec(valor), valorLiquido: dec(valor), vendedorId: o.vendedorId ?? undefined, dataVencimento: venc, criadoEm: o.dataConclusao as Date });
    itensMedicao.push({ id: novoId("mi"), medicaoId: medId, descricao: `Serviço da ${o.numero}`, valorUnitario: dec(valor), valorTotal: dec(valor), quantidade: dec(1), ordemServicoId: o.id });
    novaReceber({ clienteId: o.clienteId, valor, venc, competencia: o.dataConclusao as Date, categoriaId: escolher(catReceita), centroCustoId: chance(0.7) ? escolher(centros).id : null, descricao: `Serviço — ${o.numero}`, medicaoId: medId, retencao: chance(0.08) });
  }

  /* ── orçamentos: 1.500; os aprovados viram conta a receber ── */
  const orcamentos: Prisma.OrcamentoCreateManyInput[] = [];
  for (let i = 0; i < QTD.orcamentos; i++) {
    const cliente = escolher(clientes);
    const criado = diaSorteado(Date.UTC(2026, 11, 20));
    const status = escolher(["RASCUNHO", "ENVIADO", "ENVIADO", "APROVADO", "APROVADO", "APROVADO", "REPROVADO", "CANCELADO"] as const);
    const total = entre(5, 300) * 100;
    const id = novoId("oc");
    orcamentos.push({ id, empresaId, codigo: `ORC-${String(i + 1).padStart(5, "0")}`, nome: `Proposta ${i + 1}`, clienteId: cliente.id, criadoPorId: gestor.id, tokenPublico: `tok-${id}`, status, vendedorId: escolher(vendedores).id, totalServicos: dec(total), totalGeral: dec(total), validadeEm: soma(criado, 15), enviadoEm: status === "RASCUNHO" ? null : soma(criado, 1), criadoEm: criado });
    if (status === "APROVADO") {
      const parcelas = chance(0.3) ? 3 : 1;
      for (let p = 0; p < parcelas; p++) {
        novaReceber({ clienteId: cliente.id, valor: Math.round((total / parcelas) * 100) / 100, venc: soma(criado, 20 + p * 30), competencia: soma(criado, 5), categoriaId: escolher(catReceita), centroCustoId: chance(0.6) ? escolher(centros).id : null, descricao: `ORC-${String(i + 1).padStart(5, "0")} — parcela ${p + 1}/${parcelas}`, orcamentoId: id });
      }
    }
  }

  /* ── o resto das receitas: serviços avulsos sem fatura, até 30.000 contas a receber ── */
  while (receber.length < QTD.receber) {
    const venc = diaSorteado();
    const valor = entre(2, 120) * 25 + (chance(0.3) ? 0.5 : 0);
    novaReceber({ clienteId: escolher(clientes).id, valor, venc, competencia: soma(venc, -entre(0, 20)), categoriaId: escolher(catReceita), centroCustoId: chance(0.65) ? escolher(centros).id : null, descricao: "Serviço avulso", retencao: chance(0.05) });
  }

  /* ── 20.000 contas a pagar, com o pagamento; 3% com rateio entre duas categorias ── */
  const pagar: Prisma.ContaPagarCreateManyInput[] = [];
  const pagamentos: Prisma.PagamentoContaPagarCreateManyInput[] = [];
  const rateios: Prisma.ContaPagarRateioCreateManyInput[] = [];
  for (let i = 0; i < QTD.pagar; i++) {
    const f = escolher(fornecedores);
    const venc = diaSorteado();
    const valor = entre(1, 200) * 37 + 0.9;
    const vencido = venc.getTime() < HOJE;
    const sorte = aleatorio();
    const pago = vencido && sorte < 0.9 ? valor : vencido && sorte < 0.93 ? Math.round(valor * 50) / 100 : 0;
    const cancelada = sorte > 0.985;
    const id = novoId("cp");
    const categoriaId = escolher(catDespesa);
    pagar.push({
      id, empresaId, numero: `CP-${String(i + 1).padStart(6, "0")}`, fornecedorId: f.id, fornecedor: f.nome, descricao: `Despesa ${i + 1}`,
      valorTotal: dec(valor), valorPago: dec(pago), saldoRestante: dec(cancelada ? 0 : valor - pago),
      status: cancelada ? "CANCELADO" : pago >= valor ? "PAGO_TOTAL" : pago > 0 ? "PAGO_PARCIAL" : vencido ? "VENCIDO" : "PENDENTE",
      dataVencimento: venc, vencimentoOriginal: venc, dataPagamento: pago ? soma(venc, entre(-2, 5)) : null, dataCompetencia: soma(venc, -entre(0, 25)),
      categoriaId, centroCustoId: chance(0.7) ? escolher(centros).id : null, contaBancariaId: escolher(bancos).id, formaPagamento: escolher(["BOLETO", "PIX"] as const),
      criadoEm: soma(venc, -20), criadoPorId: gestor.id,
    });
    if (pago > 0) pagamentos.push({ id: novoId("pg"), contaPagarId: id, valor: dec(pago), dataPagamento: new Date(Math.min(soma(venc, entre(-2, 5)).getTime(), HOJE - DIA)), formaPagamento: "PIX", contaBancariaId: escolher(bancos).id, usuarioId: gestor.id });
    if (chance(0.03)) {
      const a = Math.round(valor * 60) / 100;
      rateios.push({ id: novoId("rt"), empresaId, contaPagarId: id, categoriaId, valor: dec(a), percentual: dec(60), ordem: 0 });
      rateios.push({ id: novoId("rt"), empresaId, contaPagarId: id, categoriaId: escolher(catDespesa.filter((c) => c !== categoriaId)), valor: dec(Math.round((valor - a) * 100) / 100), percentual: dec(40), ordem: 1 });
    }
  }

  /* ── estoque: 300 produtos e 15.000 movimentações (entradas de compra e saídas para OS) ── */
  const produtos = Array.from({ length: QTD.produtos }, (_, i) => ({ id: novoId("pr"), empresaId, nome: `Produto ${NOMES[i % 20]} ${i + 1}`, codigo: i + 1, unidade: "UN", valorPadrao: dec(entre(5, 900)), controlaEstoque: true, saldo: dec(0) }));
  const saldo = new Map<string, number>();
  const movimentos: Prisma.MovimentacaoEstoqueCreateManyInput[] = [];
  const datasMov = Array.from({ length: QTD.movimentos }, () => diaSorteado(Date.UTC(2026, 11, 21))).sort((a, b) => a.getTime() - b.getTime());
  for (const data of datasMov) {
    // A curva ABC precisa de concentração: os primeiros 30 produtos giram muito mais
    const p = chance(0.6) ? produtos[entre(0, 29)] : escolher(produtos);
    const atual = saldo.get(p.id) ?? 0;
    const entrada = atual < 5 || chance(0.35);
    const qtd = entrada ? entre(10, 60) : Math.min(atual, entre(1, 8));
    if (!qtd) continue;
    const novo = atual + (entrada ? qtd : -qtd);
    saldo.set(p.id, novo);
    movimentos.push({ id: novoId("mv"), empresaId, produtoId: p.id, tipo: entrada ? "ENTRADA" : "SAIDA", origem: entrada ? "COMPRA" : "OS", quantidade: dec(qtd), saldoApos: dec(novo), custoUnitario: entrada ? dec(Number(p.valorPadrao) * 0.55) : undefined, data, criadoEm: data, usuarioId: gestor.id });
  }
  for (const p of produtos) p.saldo = dec(saldo.get(p.id) ?? 0);

  console.log("Gravando…");
  await emLotes("produtos", produtos, (l) => prisma.produto.createMany({ data: l }));
  await emLotes("movimentações de estoque", movimentos, (l) => prisma.movimentacaoEstoque.createMany({ data: l }));
  await emLotes("OS", os, (l) => prisma.ordemServico.createMany({ data: l }));
  await emLotes("atividades das OS", atividades, (l) => prisma.atividadeOs.createMany({ data: l }));
  await emLotes("orçamentos", orcamentos, (l) => prisma.orcamento.createMany({ data: l }));
  await emLotes("faturas (medições)", medicoes, (l) => prisma.medicao.createMany({ data: l }));
  await emLotes("itens das faturas", itensMedicao, (l) => prisma.medicaoItem.createMany({ data: l }));
  await emLotes("contas a receber", receber, (l) => prisma.contaReceber.createMany({ data: l }));
  await emLotes("recebimentos", recebimentos, (l) => prisma.contaReceberRecebimento.createMany({ data: l }));
  await emLotes("contas a pagar", pagar, (l) => prisma.contaPagar.createMany({ data: l }));
  await emLotes("pagamentos", pagamentos, (l) => prisma.pagamentoContaPagar.createMany({ data: l }));
  await emLotes("rateios", rateios, (l) => prisma.contaPagarRateio.createMany({ data: l }));
  await prisma.$executeRawUnsafe("ANALYZE");
  console.log(`Pronto em ${((Date.now() - t0) / 1000).toFixed(0)} s. Entrar: ${LOGIN_VOLUME.email} / ${LOGIN_VOLUME.senha}; sem permissão: ${LOGIN_SEM_PERMISSAO.email}`);
}

main().then(() => prisma.$disconnect(), async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
