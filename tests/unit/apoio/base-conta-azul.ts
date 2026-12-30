/**
 * Uma empresa fictícia que sai do Conta Azul, em qualquer tamanho: contas bancárias com saldo, categorias, centros,
 * clientes, fornecedores e um ano de contas a receber e a pagar (em aberto, pagas, pagas em parte, parceladas,
 * recorrentes, canceladas e tarifas iguais no mesmo dia). Sempre os mesmos dados para o mesmo tamanho, e tudo inventado.
 * Duas saídas: as linhas nos modelos do Frivo e no relatório de parcelas do Conta Azul.
 */
export type Celulas = (string | number)[][];
export interface Lancamento {
  lado: "RECEITA" | "DESPESA"; pessoa: string; documento: string; descricao: string;
  /** Em centavos */
  valor: number; pago: number;
  /** "AAAA-MM-DD" */
  vencimento: string; competencia: string; baixa: string | null;
  categoria: string; centro: string; conta: string; forma: string; codigo: string; cancelada?: boolean;
}
export interface BaseContaAzul {
  contas: { nome: string; banco: string; agencia: string; numero: string; saldo: number; padrao: boolean }[];
  categorias: { tipo: "Receita" | "Despesa"; nome: string; grupo: string }[];
  centros: string[];
  clientes: { nome: string; documento: string; email: string; telefone: string }[];
  fornecedores: { nome: string; documento: string; email: string; telefone: string }[];
  lancamentos: Lancamento[];
}

const digito = (s: string) => { let p = s.length - 7, t = 0; for (const c of s) { t += Number(c) * p--; if (p < 2) p = 9; } const r = t % 11; return r < 2 ? 0 : 11 - r; };
export const cnpjFicticio = (i: number) => {
  const b = `${String(20_000_000 + i)}0001`, d = `${b}${digito(b)}`, c = `${d}${digito(d)}`;
  return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`;
};
const dois = (n: number) => String(n).padStart(2, "0");
/** O dia `dia` do mês que fica `n` meses depois de janeiro de 2026 */
const noMes = (n: number, dia: number) => { const a = 2026 + Math.floor(n / 12), m = ((n % 12) + 12) % 12; return `${a}-${dois(m + 1)}-${dois(Math.min(dia, 28))}`; };
const maisDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const dataBr = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");
export const reaisBr = (c: number) => (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** O dia da mudança: o saldo das contas é o do fim da véspera */
export const DIA_DA_MUDANCA = "2027-02-01";

export function baseContaAzul(tamanho = 1): BaseContaAzul {
  let semente = 20270201;
  const sorte = (n: number) => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente % n; };
  const um = <T,>(xs: readonly T[]) => xs[sorte(xs.length)];

  const contas: BaseContaAzul["contas"] = [
    { nome: "Banco Fictício Sul", banco: "041", agencia: "0123", numero: "06.123456.0-7", saldo: 4_821_037, padrao: true },
    { nome: "Banco Fictício Norte", banco: "237", agencia: "0456", numero: "98765-4", saldo: 1_250_000, padrao: false },
    { nome: "Conta garantida", banco: "001", agencia: "1234-5", numero: "112233-4", saldo: -312_555, padrao: false },
    { nome: "Dinheiro da loja", banco: "", agencia: "", numero: "", saldo: 38_290, padrao: false },
  ];
  const categorias: BaseContaAzul["categorias"] = [
    ...["Contratos de manutenção", "Instalações", "Serviços avulsos", "Venda de peças"].map((nome) => ({ tipo: "Receita" as const, nome, grupo: "Receitas de Vendas e de Serviços" })),
    ...[["Peças e gás", "Despesas com Vendas e Serviços"], ["Aluguel da loja", "Despesas com Imóvel"], ["Energia da loja", "Despesas com Imóvel"], ["Combustível da frota", "Despesas com Veículos"],
      ["Tarifa do banco", "Despesas Financeiras"], ["Contador", "Despesas Administrativas"], ["Internet da loja", "Despesas Administrativas"]].map(([nome, grupo]) => ({ tipo: "Despesa" as const, nome, grupo })),
  ];
  const centros = ["Manutenção", "Instalação", "Administrativo"];
  const pessoa = (tipo: string, i: number, base: number) => ({
    nome: `${tipo} Fictícia ${String(i + 1).padStart(4, "0")}`, documento: cnpjFicticio(base + i), email: `financeiro${base + i}@exemplo.test`, telefone: `(48) 3${String(100_0000 + base + i).slice(0, 3)}-${String(1000 + (i % 9000))}`,
  });
  const nClientes = 60 * tamanho, nFornecedores = 30 * tamanho;
  const clientes = Array.from({ length: nClientes }, (_, i) => pessoa(["Clínica", "Padaria", "Escola", "Construtora"][i % 4], i, 1));
  const fornecedores = Array.from({ length: nFornecedores }, (_, i) => pessoa(["Distribuidora", "Loja de Peças", "Oficina"][i % 3], i, 500_000));

  const lancamentos: Lancamento[] = [];
  const novo = (l: Omit<Lancamento, "pago" | "baixa" | "competencia" | "codigo" | "centro" | "conta" | "forma"> & Partial<Lancamento>, quita: "sim" | "nao" | "parte" = l.vencimento < DIA_DA_MUDANCA ? "sim" : "nao") => {
    let baixa = quita === "nao" ? null : maisDias(l.vencimento, sorte(9) - 2);
    if (baixa && baixa >= DIA_DA_MUDANCA) baixa = maisDias(DIA_DA_MUDANCA, -1);
    lancamentos.push({
      competencia: `${l.vencimento.slice(0, 7)}-01`, codigo: "", centro: um(centros), conta: um(contas).nome, forma: um(["PIX", "Boleto", "Transferência", "Dinheiro"]), ...l,
      baixa, pago: quita === "sim" ? l.valor : quita === "parte" ? Math.round(l.valor * 0.4) : 0,
    });
  };
  const de = (p: { nome: string; documento: string }) => ({ pessoa: p.nome, documento: p.documento });
  const valor = (de_: number, ate: number) => de_ * 100 + sorte((ate - de_) * 100);

  // Recorrentes: a mesma descrição e o mesmo valor todo mês, de janeiro de 2026 a dezembro de 2027
  for (let i = 0; i < 20 * tamanho; i++) {
    const c = clientes[i], v = valor(180, 2400), dia = 5 + (i % 4) * 5;
    for (let m = 0; m < 24; m++) novo({ lado: "RECEITA", ...de(c), descricao: "Manutenção mensal", valor: v, vencimento: noMes(m, dia), categoria: "Contratos de manutenção" }, m >= 11 && m <= 12 && i % 7 === 0 ? "nao" : undefined);
  }
  // Parceladas: três a doze vezes, metade com o número da parcela na descrição e metade só pelo vencimento
  for (let i = 0; i < 25 * tamanho; i++) {
    const c = clientes[(i * 7) % nClientes], n = 3 + (i % 10), total = valor(900, 18_000), comeco = 6 + (i % 9);
    const parte = Math.floor(total / n);
    for (let p = 0; p < n; p++)
      novo({ lado: "RECEITA", ...de(c), descricao: i % 2 ? `Venda ${1000 + i}: parcela ${p + 1}/${n}` : `Instalação do pedido ${1000 + i}`, valor: p === n - 1 ? total - parte * (n - 1) : parte, vencimento: noMes(comeco + p, 10 + (i % 15)), categoria: "Instalações" });
  }
  // Avulsas: pagas, vencidas sem pagar, pagas em parte e canceladas
  for (let i = 0; i < 60 * tamanho; i++) {
    const vencimento = noMes(i % 15, 1 + (i % 28)), passou = vencimento < DIA_DA_MUDANCA;
    novo({ lado: "RECEITA", ...de(clientes[(i * 11) % nClientes]), descricao: `Chamado avulso ${3000 + i}`, valor: valor(90, 1500), vencimento, categoria: um(["Serviços avulsos", "Venda de peças"]), ...(i % 29 === 0 && { cancelada: true }) },
      i % 29 === 0 ? "nao" : passou && i % 13 === 0 ? "nao" : passou && i % 11 === 0 ? "parte" : undefined);
  }
  // A pagar: fixas do mês, compras parceladas com o número da nota e combustível
  for (const [descricao, categoria, v, dia] of [["Aluguel", "Aluguel da loja", 350_000, 5], ["Conta de energia", "Energia da loja", 84_390, 12], ["Honorários", "Contador", 98_000, 10], ["Internet", "Internet da loja", 14_990, 15]] as const)
    for (let m = 0; m < 24; m++) novo({ lado: "DESPESA", ...de(fornecedores[dia % nFornecedores]), descricao, valor: v, vencimento: noMes(m, dia), categoria, centro: "Administrativo" });
  for (let i = 0; i < 40 * tamanho; i++) {
    const f = fornecedores[(i * 3) % nFornecedores], n = 1 + (i % 4), v = valor(120, 6000), comeco = i % 15;
    for (let p = 0; p < n; p++)
      novo({ lado: "DESPESA", ...de(f), descricao: `Compra de peças NF ${7000 + i}`, codigo: `NF ${7000 + i}`, valor: v, vencimento: noMes(comeco + p, 3 + (i % 24)), categoria: "Peças e gás" }, comeco + p === 11 && i % 3 === 0 ? "parte" : undefined);
  }
  for (let i = 0; i < 60 * tamanho; i++) novo({ lado: "DESPESA", ...de(fornecedores[(i * 5) % nFornecedores]), descricao: `Abastecimento ${i + 1}`, valor: valor(60, 420), vencimento: noMes(i % 13, 1 + (i % 27)), categoria: "Combustível da frota" });
  // Tarifas: sem fornecedor, e duas iguais no mesmo dia (duas transferências feitas na mesma tarde)
  for (let m = 0; m < 13; m++) for (let k = 0; k < 2; k++) novo({ lado: "DESPESA", pessoa: "", documento: "", descricao: "Tarifa de transferência", valor: 1_090, vencimento: noMes(m, 20), categoria: "Tarifa do banco", conta: contas[0].nome, centro: "" });
  return { contas, categorias, centros, clientes, fornecedores, lancamentos };
}

/* ───────── Os modelos do Frivo ───────── */
export const planilhaContas = (b: BaseContaAzul, dia = DIA_DA_MUDANCA): Celulas => [["nome", "banco", "agencia", "numero_da_conta", "saldo_inicial", "data_do_saldo", "padrao"],
  ...b.contas.map((c) => [c.nome, c.banco, c.agencia, c.numero, reaisBr(c.saldo), dataBr(dia), c.padrao ? "Sim" : "Não"])];
export const planilhaCategorias = (b: BaseContaAzul): Celulas => [["tipo", "nome", "grupo"], ...b.categorias.map((c) => [c.tipo, c.nome, c.grupo])];
export const planilhaCentros = (b: BaseContaAzul): Celulas => [["nome"], ...b.centros.map((c) => [c])];
export const planilhaPessoas = (ps: BaseContaAzul["clientes"]): Celulas => [["nome", "cnpj_cpf", "email", "telefone"], ...ps.map((p) => [p.nome, p.documento, p.email, p.telefone])];

/** O relatório de parcelas do Conta Azul (contas a receber ou a pagar), com o valor original, o que falta e a situação */
export const relatorioContaAzul = (ls: Lancamento[]): Celulas => [
  ["Data de competência", "Data de vencimento", "Descrição", "Nome do cliente ou fornecedor", "CPF/CNPJ", "Categoria", "Centro de custo", "Conta bancária", "Forma de pagamento", "Código de referência",
    "Valor original da parcela (R$)", "Valor da parcela em aberto (R$)", "Data do último pagamento", "Situação"],
  ...ls.map((l) => {
    const s = l.lado === "DESPESA" ? -1 : 1;
    return [dataBr(l.competencia), dataBr(l.vencimento), l.descricao, l.pessoa, l.documento, l.categoria, l.centro, l.conta, l.forma, l.codigo, reaisBr(s * l.valor), reaisBr(l.cancelada ? 0 : s * (l.valor - l.pago)),
      l.pago ? dataBr(l.baixa) : "", l.cancelada ? "Cancelado" : l.pago >= l.valor ? "Quitado" : l.vencimento < DIA_DA_MUDANCA ? "Atrasado" : "Em aberto"];
  })];

/** O que a planilha soma, na mão (centavos): é com isto que a prévia, as listas e a conferência têm de bater */
export function somaDaPlanilha(ls: Lancamento[]) {
  const lado = (t: Lancamento["lado"]) => {
    const vivos = ls.filter((l) => l.lado === t && !l.cancelada), aberto = vivos.filter((l) => l.pago < l.valor), pagas = vivos.filter((l) => l.pago >= l.valor);
    const soma = (xs: Lancamento[]) => xs.reduce((s, l) => s + (l.pago >= l.valor ? l.valor : l.valor - l.pago), 0);
    return { quantidade: vivos.length, valor: soma(vivos), emAberto: { quantidade: aberto.length, valor: soma(aberto) }, pagas: { quantidade: pagas.length, valor: soma(pagas) },
      vencidas: { quantidade: aberto.filter((l) => l.vencimento < DIA_DA_MUDANCA).length, valor: soma(aberto.filter((l) => l.vencimento < DIA_DA_MUDANCA)) } };
  };
  return { RECEITA: lado("RECEITA"), DESPESA: lado("DESPESA") };
}
