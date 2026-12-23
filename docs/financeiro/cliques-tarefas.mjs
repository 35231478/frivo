import { execFileSync } from "node:child_process";
// As 30 tarefas do dia do financeiro: o caminho no Conta Azul (`ca`) e o que o robô faz no Frivo (`frivo`).
// Regra de contagem e fontes: docs/financeiro/cliques-conta-azul.md. Os dois lados partem da Visão geral (no Frivo, o Painel financeiro).
const AJUDA = "https://ajuda.contaazul.com/hc/pt-br/articles/";
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const daqui = (n) => new Date(Date.now() - 3 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const br = (iso) => iso.split("-").reverse().join("/");

const campoDe = (c, rotulo) => c.pg.locator(`[data-form-lancamento] input[name="${rotulo}"], [data-form-lancamento] [name="${rotulo}"]`);
const porRotulo = (c, r) => c.pg.getByLabel(r, { exact: false });

async function preencher(c, { marca, categoria, contraparte }) {
  if (contraparte) await c.escolher('[data-linha-contraparte] [role="combobox"], [data-linha-contraparte] input, [data-linha-contraparte] button', contraparte, "cliente");
  await c.digitar(c.pg.locator('[data-linha-descricao] input:not([inputmode]):not([aria-label])').last(), marca, "descrição");
  await c.digitar(c.pg.locator('[data-linha-descricao] input[inputmode]').last(), "300,00", "valor");
  await c.escolher(c.pg.locator('[data-seletor-categoria]'), categoria, "categoria");
}

export const despesa = async ({ api }, marca, extra = {}) => {
  const cat = await categoria(api, "DESPESA");
  return api("POST", "/api/contas-pagar", { descricao: marca, valorTotal: 300, dataVencimento: hoje(), dataCompetencia: hoje(), categoriaId: cat, ...extra });
};
export const receita = async ({ api, pg }, marca, extra = {}) => {
  const cat = await categoria(api, "RECEITA");
  return api("POST", "/api/contas-receber", { clienteId: process.env.E2E_CLIENTE, descricao: marca, valor: 300, dataVencimento: hoje(), dataCompetencia: hoje(), categoriaId: cat, ...extra });
};
/** Consulta a base local (E2E_BANCO): é a prova de que a tarefa aconteceu, e não só de que os botões responderam */
export function sql(q) {
  const banco = process.env.E2E_BANCO ?? "";
  if (!/^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)[:/]/.test(banco)) throw new Error("E2E_BANCO: só uma base local.");
  return execFileSync("psql", [banco, "-At", "-c", q], { encoding: "utf8" }).trim().split("\n").filter(Boolean).map((l) => l.split("|"));
}
/** Uma fatura fictícia já aprovada, com um serviço do catálogo, pronta para a nota */
async function fatura({ marca, w }) {
  const id = `robo${w}${Date.now().toString(36)}`, base = process.env.E2E_FATURA_MODELO;
  sql(`create temp table t as select * from medicoes where id='${base}'; update t set id='${id}', numero='MED-R${id.slice(-6)}', status='PC_RECEBIDO', mes=12, ano=2026, contrato_id=null, descricao='${marca}', nf_numero=null, token_publico='${id}', criado_em=now(), data_aprovacao=now(), pc_recebido_em=now(); insert into medicoes select * from t;
    create temp table i as select * from medicao_itens where medicao_id='${base}'; update i set id='${id}'||ordem, medicao_id='${id}'; insert into medicao_itens select * from i;`);
  return { id };
}
/** Um valor que não se repete (a sugestão da conciliação acha pelo valor) */
export const centavos = () => (100 + Math.floor(Math.random() * 890000) / 100).toFixed(2);
/** Cada largura usa uma conta bancária, para as duas medidas não se misturarem */
const conta = (c) => ((c.w ?? 1440) < 768 ? process.env.E2E_CONTA_390 : process.env.E2E_CONTA);
export function ofx(linhas) {
  const d = hoje().replaceAll("-", "");
  return `OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\nSECURITY:NONE\nENCODING:USASCII\nCHARSET:1252\nCOMPRESSION:NONE\nOLDFILEUID:NONE\nNEWFILEUID:NONE\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL<BANKTRANLIST><DTSTART>${d}<DTEND>${d}\n`
    + linhas.map((l, i) => `<STMTTRN><TRNTYPE>${l.valor.startsWith("-") ? "DEBIT" : "CREDIT"}<DTPOSTED>${d}<TRNAMT>${l.valor}<FITID>${Date.now()}${i}<MEMO>${l.descricao.normalize("NFD").replace(/[\u0300-\u036f]/g, "")}</STMTTRN>\n`).join("")
    + "</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>";
}
const importar = ({ pg, w }, linhas) => pg.evaluate(async ([contaId, texto]) => {
  const f = new FormData(); f.set("contaId", contaId); f.set("arquivo", new File([texto], "extrato.ofx"));
  const r = await fetch("/api/financeiro/conciliacao/importar", { method: "POST", body: f }); if (!r.ok) throw new Error("importar " + r.status + " " + await r.text());
}, [conta({ w }), ofx(linhas)]);
const semAcento = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const linhaDoBanco = (marca, n, situacao) => {
  const l = sql(`select situacao from extrato_itens where descricao like '${semAcento(marca)}%'`).map((x) => x[0].toLowerCase());
  if (l.length !== n || (situacao && l.some((x) => !x.startsWith(situacao)))) throw new Error(`Linhas do banco: ${l.join(", ") || "nenhuma"}`);
};
const pendentes = async (c) => c.clicar(`[data-abrir-pendencias-painel="${conta(c)}"]`, "Conciliações pendentes", new RegExp(conta(c)));
const par = (c, marca) => c.pg.locator("[data-par]", { hasText: semAcento(marca) }).first();
const confere = (tipo, n, situacao) => ({ marca }) => {
  const l = sql(`select status::text from contas_${tipo} where descricao like '${marca}%' and status::text not in ('CANCELADO','CANCELADA','PARCELADO')`).map((x) => x[0]);
  if (l.length !== n || (situacao && l.some((x) => !situacao.includes(x)))) throw new Error(`Resultado errado: esperava ${n} ${situacao ?? ""}, ficou ${l.join(", ") || "nada"}`);
};
async function categoria(api, tipo) { return process.env[`E2E_CAT_${tipo}`]; }

export const TAREFAS = [
  {
    n: "01", lote: "lote 3: chave Pago", tarefa: "Lançar despesa já paga",
    ca: { cliques: 3, campos: 3, telas: 1, caminho: "Nova despesa > descrição, valor, categoria > Pago > Salvar", fonte: AJUDA + "7688099068813", base: "ajuda e print" },
    conferir: confere("pagar", 1, ["PAGO_TOTAL"]),
    frivo: async (c, { marca }) => {
      await c.clicar(c.pg.locator('[data-bloco="pagar"] a', { hasText: "Nova despesa" }), "Nova despesa");
      await preencher(c, { marca, categoria: "Aluguel" });
      const pago = c.pg.locator("[data-pago]");
      if (await pago.count()) { await c.clicar(pago, "Pago"); await c.clicar("[data-salvar]", "Salvar"); return; }
      // Sem a chave Pago: salvar, achar a conta e dar a baixa
      await c.clicar("[data-salvar]", "Salvar");
      await c.menu("Contas a pagar", "/financeiro/contas-pagar"); await c.acoes(await c.achar(marca)); await c.item("pagar", "Informar pagamento"); await c.clicar("[data-confirmar-informar]", "Confirmar pagamento");
    },
  },
  {
    n: "02", tarefa: "Lançar conta a pagar em 3 parcelas",
    ca: { cliques: 2, campos: 4, telas: 1, caminho: "Nova despesa > descrição, valor, categoria, parcelamento > Salvar", fonte: AJUDA + "7687727105421", base: "ajuda e print" },
    conferir: confere("pagar", 3),
    frivo: async (c, { marca }) => {
      await c.clicar(c.pg.locator('[data-bloco="pagar"] a', { hasText: "Nova despesa" }), "Nova despesa");
      await preencher(c, { marca, categoria: "Aluguel" });
      await c.campo("parcelamento", (pg) => pg.locator("[data-parcelamento]").selectOption("3"));
      await c.clicar("[data-salvar]", "Salvar");
    },
  },
  {
    n: "03", tarefa: "Repetir lançamento (despesa todo mês, 12 vezes)",
    ca: { cliques: 6, campos: 4, telas: 2, caminho: "Nova despesa > descrição, valor, categoria > Repetir lançamento > Configurações > Personalizar > ocorrências > Confirmar > Salvar", fonte: AJUDA + "7687884899725", base: "ajuda" },
    conferir: confere("pagar", 12),
    frivo: async (c, { marca }) => {
      await c.clicar(c.pg.locator('[data-bloco="pagar"] a', { hasText: "Nova despesa" }), "Nova despesa");
      await preencher(c, { marca, categoria: "Aluguel" });
      await c.clicar(c.pg.locator("[data-chave-repetir] label, label[data-chave-repetir], [data-chave-repetir]"), "Repetir lançamento");
      c.opcoes = await c.pg.locator("[data-config-repeticao] option").allTextContents();
      await c.campo("repetição", async (pg) => { const s = pg.locator("select[data-config-repeticao], [data-config-repeticao] select").first(); const o = (await s.locator("option").allTextContents()).find((t) => /12/.test(t) && /m[êe]s|mensal/i.test(t)); await s.selectOption({ label: o }); });
      await c.clicar("[data-salvar]", "Salvar");
    },
  },
  {
    n: "04", tarefa: "Lançar conta a receber em 3 parcelas",
    ca: { cliques: 2, campos: 5, telas: 1, caminho: "Nova receita > cliente, descrição, valor, categoria, parcelamento > Salvar", fonte: AJUDA + "7687629539341", base: "ajuda e print" },
    conferir: confere("receber", 3),
    frivo: async (c, { marca }) => {
      await c.clicar(c.pg.locator('[data-bloco="receber"] a', { hasText: "Nova receita" }), "Nova receita");
      await preencher(c, { marca, categoria: "Receitas de Serviços", contraparte: process.env.E2E_CLIENTE_NOME });
      await c.campo("parcelamento", (pg) => pg.locator("[data-parcelamento]").selectOption("3"));
      await c.clicar("[data-salvar]", "Salvar");
    },
  },
  {
    n: "05", tarefa: "Dar baixa em uma conta a pagar",
    ca: { cliques: 5, campos: 0, telas: 2, caminho: "Financeiro > Contas a pagar > Ações > Informar pagamento > Confirmar pagamento", fonte: AJUDA + "7184294182797", base: "ajuda e print" },
    preparar: (x) => despesa(x, x.marca),
    conferir: confere("pagar", 1, ["PAGO_TOTAL"]),
    frivo: async (c, { marca }) => { await c.menu("Contas a pagar", "/financeiro/contas-pagar"); await c.acoes(await c.achar(marca)); await c.item("pagar", "Informar pagamento"); await c.clicar("[data-confirmar-informar]", "Confirmar pagamento"); },
  },
  {
    n: "06", tarefa: "Dar baixa em uma conta a receber",
    ca: { cliques: 5, campos: 0, telas: 2, caminho: "Financeiro > Contas a receber > Ações > Informar recebimento > Confirmar recebimento", fonte: AJUDA + "45593883894925", base: "ajuda e print" },
    preparar: (x) => receita(x, x.marca),
    conferir: confere("receber", 1, ["RECEBIDO"]),
    frivo: async (c, { marca }) => { await c.menu("Contas a receber", "/financeiro/contas-receber"); await c.acoes(await c.achar(marca)); await c.item("receber", "Informar recebimento"); await c.clicar("[data-confirmar-informar]", "Confirmar recebimento"); },
  },
  {
    n: "07", tarefa: "Baixa em lote de 3 contas a pagar",
    ca: { cliques: 8, campos: 0, telas: 2, caminho: "Financeiro > Contas a pagar > marcar 3 > Ações em lote > Definir como pago > Confirmar", fonte: AJUDA + "46017854156429", base: "ajuda e print" },
    preparar: async (x) => { for (const i of [1, 2, 3]) await despesa(x, `${x.marca} ${i}`); },
    conferir: confere("pagar", 3, ["PAGO_TOTAL"]),
    frivo: async (c, { marca }) => { await c.menu("Contas a pagar", "/financeiro/contas-pagar"); await lote(c, marca, 3); await c.clicar('[data-acao-lote="baixar"]', "Definir como pago"); await c.clicar("[data-confirmar-lote]", "Confirmar"); },
  },
  {
    n: "08", tarefa: "Baixa em lote de 3 contas a receber",
    ca: { cliques: 8, campos: 0, telas: 2, caminho: "Financeiro > Contas a receber > marcar 3 > Ações em lote > Definir como recebido > Confirmar ação", fonte: AJUDA + "45594072808461", base: "ajuda e print" },
    preparar: async (x) => { for (const i of [1, 2, 3]) await receita(x, `${x.marca} ${i}`); },
    conferir: confere("receber", 3, ["RECEBIDO"]),
    frivo: async (c, { marca }) => { await c.menu("Contas a receber", "/financeiro/contas-receber"); await lote(c, marca, 3); await c.clicar('[data-acao-lote="baixar"]', "Definir como recebido"); await c.clicar("[data-confirmar-lote]", "Confirmar"); },
  },
  {
    n: "09", tarefa: "Baixa parcial de uma conta a pagar",
    ca: { cliques: 5, campos: 1, telas: 2, caminho: "Financeiro > Contas a pagar > Ações > Informar pagamento > valor pago > Confirmar pagamento", fonte: AJUDA + "7184294182797", base: "ajuda e print" },
    preparar: (x) => despesa(x, x.marca),
    conferir: confere("pagar", 1, ["PAGO_PARCIAL"]),
    frivo: async (c, { marca }) => { await c.menu("Contas a pagar", "/financeiro/contas-pagar"); await c.acoes(await c.achar(marca)); await c.item("pagar", "Informar pagamento"); await c.digitar("[data-valor-informar]", "200,00", "valor pago"); await c.clicar("[data-confirmar-informar]", "Confirmar pagamento"); },
  },
  {
    n: "10", tarefa: "Desfazer uma baixa (voltar para em aberto)",
    ca: { cliques: 6, campos: 0, telas: 2, caminho: "Financeiro > Contas a pagar > marcar > Ações em lote > Definir como em aberto > Confirmar", fonte: AJUDA + "46017854156429", base: "print do menu; a janela é igual à da baixa em lote" },
    preparar: async (x) => { const r = await despesa(x, x.marca); const id = r.id ?? r.conta?.id ?? r[0]?.id; await x.api("POST", `/api/contas-pagar/${id}/pagamentos`, { valor: 300, dataPagamento: hoje(), formaPagamento: "PIX", contaBancariaId: process.env.E2E_CONTA }); },
    conferir: confere("pagar", 1, ["PENDENTE", "A_PAGAR"]),
    frivo: async (c, { marca }) => { await c.menu("Contas a pagar", "/financeiro/contas-pagar"); await c.acoes(await c.achar(marca)); await c.item("estornar", "Estornar pagamento");
      const motivo = c.pg.locator('[role="dialog"] textarea'); if (await motivo.count()) await c.digitar(motivo, "Lançado na conta errada", "motivo");
      await c.clicar(c.pg.locator('[role="dialog"] button', { hasText: /^\s*Estornar R\$/ }), "Estornar"); },
  },
  {
    n: "11", lote: "lote 1: Transferência no Novo do painel", tarefa: "Transferir entre contas",
    ca: { cliques: 3, campos: 3, telas: 1, caminho: "+ Novo registro > Transferência > origem, destino, valor > Salvar", fonte: AJUDA + "7454909121165", base: "ajuda e print" },
    conferir: ({ dado }) => { const [[n]] = sql(`select count(*) from transferencias_contas where valor=${dado}`); if (n !== "1") throw new Error(`Transferências: ${n}`); },
    preparar: () => centavos(),
    frivo: async (c, { dado }) => {
      await c.clicar('[data-acao="novo-painel"]', "Novo");
      const direto = c.pg.locator('[role=menu] [data-item="novo-transferencia"]');
      if (await direto.count()) await c.clicar(direto, "Transferência");
      else { // Fora do menu Novo: pelo Extrato
        await c.pg.keyboard.press("Escape"); c.cliques--; c.passos.pop();
        await c.menu("Extrato", "/financeiro/extrato"); await c.clicar('[data-nova="menu"]', "Nova"); await c.item("nova-transferencia", "Transferência");
      }
      await c.lista("[data-campo-origem]", "Banco Fictício Sul", "conta de origem"); await c.lista("[data-campo-destino]", "Caixa da empresa", "conta de destino");
      const desc = c.pg.locator("[data-campo-descricao]"); if (!(await desc.inputValue())) await c.digitar(desc, "Transferência", "descrição");
      await c.digitar("[data-campo-valor]", dado.replace(".", ","), "valor");
      await c.clicar("[data-salvar-transferencia]", "Salvar");
    },
  },
  {
    n: "12", tarefa: "Importar o extrato do banco (OFX)",
    ca: { cliques: 7, campos: 1, telas: 4, caminho: "Financeiro > Contas financeiras > Importar > Importar extrato > arquivo > Confirmar o valor > Confirmar valor > Conciliar minhas movimentações", fonte: AJUDA + "46018992256397", base: "ajuda (telas depois do arquivo: falta print)" },
    preparar: ({ marca }) => ofx([{ valor: "-" + centavos(), descricao: marca }]),
    conferir: ({ marca }) => linhaDoBanco(marca, 1),
    frivo: async (c, { dado }) => {
      await c.menu("Contas financeiras", "/financeiro/contas-financeiras");
      await c.clicar(`[data-importar-extrato="${conta(c)}"]`, "Importar", new RegExp(conta(c)));
      await c.campo("arquivo", (pg) => pg.locator("[data-arquivo-ofx]").setInputFiles({ name: "extrato.ofx", mimeType: "application/x-ofx", buffer: Buffer.from(dado) }));
      await c.clicar("[data-importar]", "Importar"); await c.clicar("[data-ver-pendentes]", "Ver conciliações pendentes");
    },
  },
  {
    n: "13", tarefa: "Conciliar uma linha que já tem sugestão",
    ca: { cliques: 2, campos: 0, telas: 1, caminho: "Conciliações pendentes (Visão geral) > Conciliar", fonte: AJUDA + "46019679912973", base: "ajuda e print" },
    preparar: async (x) => { const v = centavos(); await despesa(x, x.marca, { valorTotal: Number(v), contaBancariaId: conta(x) }); await importar(x, [{ valor: "-" + v, descricao: x.marca }]); },
    conferir: ({ marca }) => linhaDoBanco(marca, 1, "conciliado"),
    frivo: async (c, { marca }) => { await pendentes(c); await c.clicar(par(c, marca).locator("[data-conciliar]"), "Conciliar"); },
  },
  {
    n: "14", tarefa: "Conciliar 3 linhas com sugestão de uma vez",
    ca: { cliques: 4, campos: 0, telas: 1, caminho: "Conciliações pendentes (Visão geral) > Selecionar lançamentos > todos > Conciliar", fonte: AJUDA + "31787335272333", base: "ajuda (menu aberto: falta print)" },
    preparar: async (x) => { const l = []; for (const i of [1, 2, 3]) { const v = centavos(); await despesa(x, `${x.marca} ${i}`, { valorTotal: Number(v), contaBancariaId: conta(x) }); l.push({ valor: "-" + v, descricao: `${x.marca} ${i}` }); } await importar(x, l); },
    conferir: ({ marca }) => linhaDoBanco(marca, 3, "conciliado"),
    frivo: async (c) => { await pendentes(c); await c.clicar("[data-selecionar-todos]", "Selecionar lançamentos"); await c.clicar("[data-lote-conciliar]", "Conciliar"); },
  },
  {
    n: "15", tarefa: "Criar o lançamento pela linha do banco",
    ca: { cliques: 2, campos: 1, telas: 1, caminho: "Conciliações pendentes (Visão geral) > categoria > Conciliar", fonte: AJUDA + "46019936474637", base: "ajuda e print" },
    preparar: (x) => importar(x, [{ valor: "-" + centavos(), descricao: x.marca }]),
    conferir: ({ marca }) => linhaDoBanco(marca, 1, "conciliado"),
    frivo: async (c, { marca }) => { await pendentes(c); const l = par(c, marca); await c.escolher(l.locator("[data-seletor-categoria]"), "Aluguel", "categoria"); await c.clicar(l.locator("[data-conciliar]"), "Conciliar"); },
  },
  {
    n: "16", tarefa: "Buscar o lançamento e conciliar",
    ca: { cliques: 4, campos: 0, telas: 2, caminho: "Conciliações pendentes (Visão geral) > Buscar lançamento > marcar > Conciliar", fonte: AJUDA + "46019879893133", base: "ajuda e print" },
    // A pessoa abre a busca mesmo havendo sugestão: o caminho é o mesmo, e o robô fica sem depender de não haver sugestão
    preparar: async (x) => { const v = centavos(); await despesa(x, x.marca, { valorTotal: Number(v), contaBancariaId: conta(x) }); await importar(x, [{ valor: "-" + v, descricao: x.marca + " bco" }]); },
    conferir: ({ marca }) => linhaDoBanco(marca, 1, "conciliado"),
    frivo: async (c, { marca }) => {
      await pendentes(c); await c.clicar(par(c, marca).locator("[data-buscar-lancamento],[data-buscar-outro]"), "Buscar lançamento");
      await c.clicar(c.pg.locator("[data-candidato]", { hasText: marca }).locator('input, button').or(c.pg.locator("[data-candidato]", { hasText: marca })), "marcar"); await c.clicar("[data-buscar-conciliar]", "Conciliar");
    },
  },
  {
    n: "17", tarefa: "Desfazer uma conciliação",
    ca: { cliques: 6, campos: 0, telas: 2, caminho: "conta (Visão geral) > Movimentações > dia > Ações > Desfazer conciliação > Apenas desfazer", fonte: AJUDA + "46019973361421", base: "ajuda e print" },
    preparar: async (x) => { await importar(x, [{ valor: "-" + centavos(), descricao: x.marca }]); const [[id]] = sql(`select id from extrato_itens where descricao like '${semAcento(x.marca)}%'`); await x.api("POST", `/api/financeiro/conciliacao/${id}/novo-lancamento`, { descricao: x.marca, categoriaId: process.env.E2E_CAT_DESPESA }); },
    conferir: ({ marca }) => linhaDoBanco(marca, 1, "pendente"),
    frivo: async (c, { marca }) => { await c.menu("Extrato", "/financeiro/extrato"); await c.acoes(await c.achar(marca)); await c.item("desfazer-conciliacao", "Desfazer conciliação"); await c.clicar("[data-confirmar-desfazer]", "Só desfazer"); },
  },
  {
    n: "18", lote: "lote 4: Emitir na lista Em aberto", tarefa: "Emitir a NFS-e de uma venda",
    ca: { cliques: 5, campos: 0, telas: 2, caminho: "Serviços > Vendas de serviços > Emitir NFS-e > Salvar > Emitir nota", fonte: AJUDA + "7878730421261", base: "ajuda (telas da nota: falta print)" },
    preparar: (x) => fatura(x),
    conferir: ({ dado }) => { const l = sql(`select status::text from notas_fiscais where medicao_id='${dado.id}'`); if (l.length !== 1) throw new Error(`Notas: ${l.length}`); },
    frivo: async (c, { dado }) => {
      await c.menu("Notas fiscais", "/financeiro/notas-fiscais");
      const aberta = c.pg.locator("[data-emitir-em-aberto]");
      await c.clicar(c.pg.locator('[data-card="aberto"], a', { hasText: "Em aberto" }), "Em aberto");
      await c.pg.locator(`[data-emitir-em-aberto="${dado.id}"], main a[href*="${dado.id}"]`).filter({ visible: true }).first().waitFor();
      if (await aberta.count()) await c.clicar(c.pg.locator(`[data-emitir-em-aberto="${dado.id}"]`), "Emitir NFS-e");
      else { await c.clicar(`main a[href*="${dado.id}"]`, "abrir a fatura", new RegExp(dado.id)); await c.clicar('[data-acao="emitir-nfse"]', "Emitir NFS-e"); }
      await c.pg.locator("[data-emitir-nfse]").waitFor(); await c.clicar(c.pg.locator('[role="dialog"] button', { hasText: /^\s*Emitir/ }).last(), "Emitir");
    },
  },
  {
    n: "19", lote: "lote 1: Nova fatura no gráfico de vendas", tarefa: "Lançar a venda de um serviço",
    ca: { cliques: 2, campos: 2, telas: 2, caminho: "Nova venda (Visão geral) > cliente, item > Salvar", fonte: AJUDA + "13824060824973", base: "ajuda e print" },
    conferir: ({ dado }) => { const [[n]] = sql("select count(*) from medicoes"); if (Number(n) <= dado.antes) throw new Error("Nenhuma fatura nova"); },
    preparar: () => ({ antes: Number(sql("select count(*) from medicoes")[0][0]) }),
    frivo: async (c) => {
      const direto = c.pg.locator('main a[href="/financeiro/faturas/nova"]');
      if (await direto.count()) await c.clicar(direto, "Nova fatura", "/financeiro/faturas/nova");
      else { await c.menu("Notas fiscais", "/financeiro/notas-fiscais"); await c.clicar(c.pg.locator("main a", { hasText: "Em aberto" }), "Em aberto", "/financeiro/faturas"); await c.clicar('main a[href="/financeiro/faturas/nova"]', "Nova fatura", "/financeiro/faturas/nova"); }
      await c.escolher(c.pg.locator('[role="dialog"] [role="combobox"], [role="dialog"] input').first(), process.env.E2E_CLIENTE_NOME, "cliente");
      await c.campo("serviço", async (pg) => { const i = pg.locator('input[placeholder*="Pesquisar serviço"]').first(); await i.click(); await i.fill("Manutenção preventiva"); await pg.getByText("Manutenção preventiva", { exact: false }).filter({ visible: true }).last().click(); });
      await c.clicar(c.pg.locator("button", { hasText: "Criar fatura" }), "Criar fatura");
    },
  },
  {
    n: "20", tarefa: "Gerar o boleto e mandar para o cliente",
    ca: { cliques: 7, campos: 0, telas: 4, caminho: "Financeiro > Contas a receber > Ações > Gerar cobrança > Boleto > Emitir cobrança > Enviar", fonte: AJUDA + "44960280110349", base: "ajuda e print" },
    // Só medida: a emissão do boleto não é mexida aqui (docs/financeiro/boleto-inter-correcao.md). O banco é um servidor falso local
    preparar: (x) => receita(x, x.marca, { formaPagamento: "BOLETO", dataVencimento: daqui(7), contaBancariaId: process.env.E2E_CONTA_INTER }),
    conferir: ({ marca }) => { const [[c]] = sql(`select coalesce(boleto_status::text,'') from contas_receber where descricao='${marca}'`); if (!/EMITIDO|REGISTR|A_RECEBER|ABERTO/.test(c)) throw new Error(`Boleto ${c}`); },
    frivo: async (c, { marca }) => { await c.menu("Contas a receber", "/financeiro/contas-receber"); await c.acoes(await c.achar(marca)); await c.item("boleto", "Emitir boleto"); await c.clicar("[data-emitir-boleto]", "Emitir (o e-mail vai junto)"); },
  },
  {
    n: "21", tarefa: "Mandar o boleto de novo",
    ca: { cliques: 5, campos: 0, telas: 2, caminho: "Financeiro > Contas a receber > Ações > Enviar cobrança > Enviar", fonte: AJUDA + "44907942911629", base: "ajuda e print" },
    preparar: async (x) => { const r = await receita(x, x.marca, { formaPagamento: "BOLETO", dataVencimento: daqui(7), contaBancariaId: process.env.E2E_CONTA_INTER }); await x.api("POST", `/api/contas-receber/${r.id ?? r.conta?.id}/boleto`, {}); },
    conferir: async ({ pg }) => { if (!(await pg.getByText(/enviad/i).filter({ visible: true }).count())) throw new Error("Sem o aviso de enviado"); },
    frivo: async (c, { marca }) => { await c.menu("Contas a receber", "/financeiro/contas-receber"); await c.acoes(await c.achar(marca)); await c.item("boleto", "Acessar cobrança"); await c.clicar("[data-enviar-boleto]", "Enviar por e-mail"); },
  },
  {
    n: "22", tarefa: "Ver quem está atrasado",
    ca: { cliques: 2, campos: 0, telas: 1, caminho: "Financeiro > Inadimplentes", fonte: AJUDA + "27138393954189", base: "ajuda (clique no Vencidos da Visão geral: falta print)" },
    conferir: ({ pg }) => { if (!/card=VENCIDO/.test(pg.url())) throw new Error("Não abriu as vencidas"); },
    frivo: async (c) => c.clicar(c.pg.locator('[data-bloco="receber"] a', { hasText: "Vencidos" }), "Vencidos", "/financeiro/contas-receber"),
  },
  {
    n: "23", tarefa: "Renegociar uma dívida atrasada",
    ca: { cliques: 6, campos: 4, telas: 5, caminho: "Financeiro > Inadimplentes > Renegociar > Continuar > Continuar > Renegociar e emitir (cliente, forma, condição, vencimento)", fonte: AJUDA + "44908131449101", base: "ajuda e print" },
    preparar: (x) => receita(x, x.marca, { dataVencimento: daqui(-10), dataCompetencia: daqui(-10) }),
    conferir: ({ marca }) => { const l = sql(`select status::text from contas_receber where descricao like '${marca}%'`).map((x) => x[0]); if (!l.some((x) => /RENEGOCIAD/.test(x))) throw new Error(`Ficou ${l}`); },
    frivo: async (c, { marca }) => {
      await c.clicar(c.pg.locator('[data-bloco="receber"] a', { hasText: "Vencidos" }), "Vencidos", "/financeiro/contas-receber");
      await c.acoes(await c.achar(marca)); await c.item("renegociar", "Renegociar"); await c.pg.locator("[data-tabela-renegociaveis], [data-renegociavel]").first().waitFor();
      await c.clicar("[data-confirmar-renegociar]", "Renegociar");
    },
  },
  {
    n: "24", tarefa: "Trocar o vencimento de uma conta",
    ca: { cliques: 5, campos: 1, telas: 2, caminho: "Financeiro > Contas a pagar > Ações > Editar > vencimento > Salvar", fonte: AJUDA + "44910693383309", base: "ajuda (Editar parcela inteira: falta print)" },
    preparar: (x) => despesa(x, x.marca),
    conferir: ({ marca }) => { const [[d]] = sql(`select data_vencimento::date from contas_pagar where descricao='${marca}'`); if (d !== daqui(3)) throw new Error(`Vencimento ${d}`); },
    frivo: async (c, { marca }) => { await c.menu("Contas a pagar", "/financeiro/contas-pagar"); await c.acoes(await c.achar(marca)); await c.item("editar", "Editar"); await c.data("Vencimento", br(daqui(3)), "vencimento"); await c.clicar("[data-salvar]", "Salvar"); },
  },
  {
    n: "25", tarefa: "Trocar a conta bancária de 3 contas em lote",
    ca: { cliques: 8, campos: 1, telas: 2, caminho: "Financeiro > Contas a pagar > marcar 3 > Ações em lote > Alterar conta > conta > Confirmar", fonte: AJUDA + "46017854156429", base: "ajuda e print" },
    preparar: async (x) => { for (const i of [1, 2, 3]) await despesa(x, `${x.marca} ${i}`); },
    conferir: ({ marca }) => { const l = sql(`select c.nome from contas_pagar p join contas_bancarias c on c.id=p.conta_bancaria_id where descricao like '${marca}%'`); if (l.filter((x) => x[0] === "Caixa da empresa").length !== 3) throw new Error(`Contas: ${l}`); },
    frivo: async (c, { marca }) => {
      await c.menu("Contas a pagar", "/financeiro/contas-pagar"); await lote(c, marca, 3); await c.clicar('[data-acao-lote="conta"]', "Alterar conta");
      await c.campo("conta", async (pg) => { const s = pg.locator('[data-form-lote] select'); if (await s.count()) await s.first().selectOption({ label: (await s.first().locator("option").allTextContents()).find((t) => t.includes("Caixa da empresa")) }); else { await pg.locator('[data-form-lote] [role="combobox"], [data-form-lote] input').first().click(); await pg.locator('[role="option"]', { hasText: "Caixa da empresa" }).first().click(); } });
      await c.clicar("[data-confirmar-lote]", "Confirmar");
    },
  },
  {
    n: "26", tarefa: "Anexar um comprovante",
    ca: { cliques: 5, campos: 1, telas: 2, caminho: "Financeiro > Contas a pagar > lançamento > Anexo > arquivo > Salvar", fonte: AJUDA + "15210496708621", base: "ajuda (Anexo pelo detalhe: falta print)" },
    preparar: (x) => despesa(x, x.marca),
    conferir: ({ marca }) => { const [[n]] = sql(`select count(*) from conta_pagar_anexos a join contas_pagar p on p.id=a.conta_pagar_id where p.descricao='${marca}'`); if (n !== "1") throw new Error(`Anexos: ${n}`); },
    frivo: async (c, { marca }) => {
      await c.menu("Contas a pagar", "/financeiro/contas-pagar"); const l = await c.achar(marca); await c.clicar(l.locator("[data-abrir-detalhes], button[aria-label^='Ver detalhes']"), "abrir o lançamento"); await c.clicar(c.pg.locator("[role=dialog] button", { hasText: /^\s*(Inserir|Adicionar) anexos?/ }), "Inserir anexos");
      await c.campo("arquivo", (pg) => pg.locator("[data-input-anexos]").first().setInputFiles({ name: "comprovante.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF") }));
      await c.clicar("[data-concluir-anexos]", "Concluir");
    },
  },
  {
    n: "27", lote: "lote 2: pesquisa por valor", tarefa: "Achar um lançamento pelo valor",
    ca: { cliques: 2, campos: 1, telas: 1, caminho: "Financeiro > Extrato de movimentações > pesquisar o valor", fonte: AJUDA + "44910677494797", base: "ajuda e print" },
    preparar: async (x) => { const v = centavos(); await despesa(x, x.marca, { valorTotal: Number(v) }); return v; },
    conferir: async ({ pg, marca }) => { const n = await pg.locator("main").getByText(marca).filter({ visible: true }).count(); if (!n) throw new Error("O valor não achou o lançamento"); },
    frivo: async (c, { dado }) => {
      await c.menu("Extrato", "/financeiro/extrato"); const v = Number(dado).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
      await c.campo("valor", async (pg) => { const i = pg.locator('main input[placeholder*="esquis"]').filter({ visible: true }).first(); await i.fill(v); await i.press("Enter"); await pg.waitForTimeout(900); });
    },
  },
  {
    n: "28", tarefa: "Clonar um lançamento",
    ca: { cliques: 5, campos: 1, telas: 2, caminho: "Financeiro > Contas a pagar > Ações > Clonar lançamento > data > Salvar", fonte: AJUDA + "33385621808909", base: "ajuda e print" },
    preparar: (x) => despesa(x, x.marca),
    conferir: confere("pagar", 2),
    frivo: async (c, { marca }) => {
      await c.menu("Contas a pagar", "/financeiro/contas-pagar"); await c.acoes(await c.achar(marca));
      const aqui = c.pg.locator('[role=menu] [data-item="clonar"], [role=menu] [data-item="clonar-lancamento"]');
      if (await aqui.count()) await c.clicar(aqui, "Clonar lançamento");
      else { // Sem o item no Contas a pagar: pelo Extrato
        c.cliques = 0; c.telas = 0; c.passos = []; c.vistas = new Set(["/financeiro"]); await c.pg.goto(new URL("/financeiro", c.pg.url()).href); await c.assentar(); c.espera = 0;
        await c.menu("Extrato", "/financeiro/extrato"); await c.acoes(await c.achar(marca)); await c.item("clonar-lancamento", "Clonar lançamento");
      }
      await c.data("Vencimento", br(daqui(5)), "vencimento"); await c.clicar("[data-salvar]", "Salvar");
    },
  },
  {
    n: "29", tarefa: "Excluir 2 contas em lote",
    ca: { cliques: 8, campos: 0, telas: 2, caminho: "Financeiro > Contas a pagar > marcar 2 > Ações em lote > Excluir > Concordo > Excluir", fonte: AJUDA + "46017836726541", base: "ajuda e print" },
    preparar: async (x) => { for (const i of [1, 2]) await despesa(x, `${x.marca} ${i}`); },
    conferir: confere("pagar", 0),
    frivo: async (c, { marca }) => { await c.menu("Contas a pagar", "/financeiro/contas-pagar"); await lote(c, marca, 2); await c.clicar('[data-acao-lote="cancelar"]', "Cancelar"); const m = c.pg.locator("[data-motivo-lote], [data-form-lote] textarea"); if (await m.count()) await c.digitar(m, "Lançado em dobro", "motivo"); await c.clicar("[data-confirmar-lote]", "Confirmar"); },
  },
  {
    n: "30", tarefa: "Exportar os lançamentos do mês para o contador",
    ca: { cliques: 4, campos: 0, telas: 1, caminho: "Financeiro > Extrato de movimentações > Exportar > Excel", fonte: AJUDA + "115008276507", base: "print do Extrato (Exportar aberto: falta print)" },
    conferir: ({ dado }) => { if (!dado.arquivo) throw new Error("Nenhum arquivo baixado"); }, preparar: () => ({}),
    frivo: async (c, { dado, pg }) => { await c.menu("Extrato", "/financeiro/extrato"); const d = pg.waitForEvent("download", { timeout: 10000 }).catch(() => null); await c.clicar("[data-exportar-extrato]", "Exportar"); dado.arquivo = (await d)?.suggestedFilename(); },
  },
];

async function lote(c, marca, n) {
  await c.achar(marca); // a pesquisa uma vez só, por todas
  for (let i = 1; i <= n; i++) { const l = await c.achar(`${marca} ${i}`); await c.clicar(l.locator('input[type="checkbox"]'), `marcar ${i}`); }
  await c.clicar("button[data-acoes-lote]", "Ações em lote");
}
