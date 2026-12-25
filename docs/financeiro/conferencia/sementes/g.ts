// Dados fictícios de Compras, Notas de compras e Inventários para o robô. Rodar de novo não duplica: cada registro nasce uma vez só.
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { EMPRESA, cnpjFicticio, telefone } from "@/scripts/vendas/demo-dados";
import { proximoNumeroPedido, registrarEventoPedido } from "@/lib/compras/pedido-server";
import { colunasDaCompra, lancarCompra, type CompraEscolhida } from "@/lib/compras/compra-server";
import { modulosDaCompra } from "@/lib/compras/recebimento-server";
import { salvarRecorrencia } from "@/lib/compras/recorrencia-server";
import { conciliar, importarNota, lancarNota } from "@/lib/compras/notas";
import { dvChave } from "@/lib/compras/nfe";
import { abrirContagem, cancelarContagem, concluirContagem, registrarContagem } from "@/lib/estoque/contagem-server";
import { diaCivilDeChave } from "@/lib/fuso";

exigirBancoLocal();

const hoje = chaveDiaBR(new Date());
const somar = (dias: number) => { const d = new Date(`${hoje}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); };
/** Um dia deste mês que já passou (a lista abre no mês) */
const nesteMes = (atras: number) => (somar(-atras).slice(0, 7) === hoje.slice(0, 7) ? somar(-atras) : `${hoje.slice(0, 7)}-01`);
const digitos = (s: string) => s.replace(/\D/g, "");

async function semear() {
  const empresa = await prisma.empresa.findFirstOrThrow({ where: { cnpj: { in: [EMPRESA.cnpj, digitos(EMPRESA.cnpj)] } }, select: { id: true, cnpj: true, nome: true } });
  const empresaId = empresa.id;
  const usuario = await prisma.usuario.findFirstOrThrow({ where: { empresaId, email: "marina@polarclima.exemplo" }, select: { id: true, role: true } });
  const usuarioId = usuario.id;
  const ator = { empresaId, usuarioId, role: usuario.role };
  const modulos = await modulosDaCompra(empresaId);

  /* ── cadastros ── */
  const fornecedor = async (nome: string, raiz: string, n: number) => {
    const documento = digitos(cnpjFicticio(raiz));
    return await prisma.fornecedor.findFirst({ where: { empresaId, documento } })
      ?? await prisma.fornecedor.create({ data: { empresaId, nome, documento, email: `vendas${n}@fornecedor.exemplo`, telefone: telefone(700 + n) } });
  };
  const frio = await fornecedor("Frio Norte Distribuidora Ltda", "410200310001", 1);
  const arcel = await fornecedor("Arcel Oficina de Equipamentos Ltda", "420300410001", 2);
  const grupo = await prisma.categoriaProduto.findFirst({ where: { empresaId, nome: "Peças de reposição da conferência" } })
    ?? await prisma.categoriaProduto.create({ data: { empresaId, nome: "Peças de reposição da conferência" } });
  const produto = async (nome: string, custo: number) => {
    const ja = await prisma.produto.findFirst({ where: { empresaId, nome } });
    if (ja) return ja;
    const maior = await prisma.produto.aggregate({ where: { empresaId }, _max: { codigo: true } });
    return prisma.produto.create({ data: { empresaId, nome, codigo: (maior._max.codigo ?? 100) + 1, unidade: "un", valorPadrao: custo * 1.6, categoriaProdutoId: grupo.id } });
  };
  const valvula = await produto("Válvula de serviço 1/4\"", 19.9);
  const fusivel = await produto("Fusível térmico 10 A", 12.35);
  const rele = await produto("Relé de partida 1/2 HP", 57.1);
  const categoriaId = (await prisma.categoriaFinanceira.findFirst({ where: { empresaId, nome: "Materiais e peças" } })
    ?? await prisma.categoriaFinanceira.create({ data: { empresaId, nome: "Materiais e peças" } })).id;
  const centroCustoId = (await prisma.centroCusto.findFirst({ where: { empresaId, nome: "Almoxarifado central" } })
    ?? await prisma.centroCusto.create({ data: { empresaId, nome: "Almoxarifado central" } })).id;

  /* ── compras: o mesmo caminho da tela (app/api/pedidos-compra) ── */
  const item = (p: { id: string; nome: string }, quantidade: number, valorEstimado: number) => ({ produtoId: p.id, descricao: p.nome, quantidade, unidade: "un", valorEstimado });
  async function compra(codigoReferencia: string, d: Partial<CompraEscolhida> & Pick<CompraEscolhida, "movimento" | "itens">, fornecedorId: string | null = frio.id) {
    if (await prisma.pedidoCompraInterno.findFirst({ where: { empresaId, codigoReferencia } })) return;
    const dados: CompraEscolhida = {
      tipoCompra: "PRODUTO", dataCompra: hoje, prazoNecessario: somar(5), codigoReferencia, categoriaId, centroCustoId, formaPagamento: "BOLETO",
      gerarFinanceiro: true, parcelas: [], motivo: "Reposição de estoque", ...d,
    };
    await prisma.$transaction(async (tx) => {
      const p = await tx.pedidoCompraInterno.create({
        data: {
          empresaId, numero: await proximoNumeroPedido(empresaId, tx), solicitanteId: usuarioId, fornecedorId, motivo: dados.motivo,
          status: d.movimento === "CANCELADA" ? "CANCELADO" : d.movimento === "COTACAO" ? "COTANDO" : "SOLICITADO",
          ...colunasDaCompra(dados), prazoNecessario: diaCivilDeChave(dados.prazoNecessario), itens: { create: dados.itens },
        },
        select: { id: true },
      });
      await registrarEventoPedido({ empresaId, pedidoId: p.id, tipo: "CRIADO", usuarioId, detalhe: "1 item" }, tx);
      if (d.movimento === "CANCELADA") await registrarEventoPedido({ empresaId, pedidoId: p.id, tipo: "CANCELADO", usuarioId, detalhe: "Comprado em outro lugar" }, tx);
      if (d.movimento === "COMPRA") await lancarCompra(tx, { empresaId, usuarioId, pedidoId: p.id, dados, modulos });
    }, { timeout: 30_000 });
  }
  const parcelas = (...ps: [number, number][]) => ps.map(([dias, valor]) => ({ vencimento: somar(dias), valor }));
  for (let i = 1; i <= 16; i++) await compra(`COT-ROLAGEM-${i}`, { movimento: "COTACAO", dataCompra: nesteMes(i % 6), itens: [item(valvula, i, 21)] });
  await compra("COT-CONF", { movimento: "COTACAO", itens: [item(rele, 3, 61.4)] });
  await compra("PED-CONF", { movimento: "PEDIDO", frete: 25, parcelas: parcelas([20, 211.5], [50, 211.5]), itens: [item(valvula, 20, 19.9)] });
  await compra("CMP-CONF", { movimento: "COMPRA", dataCompra: nesteMes(3), dataRecebimento: nesteMes(3), parcelas: parcelas([10, 41.17], [40, 41.17], [70, 41.16]), itens: [item(fusivel, 10, 12.35)] });
  await compra("SRV-CONF", { movimento: "COMPRA", tipoCompra: "SERVICO", dataCompra: nesteMes(2), dataRecebimento: nesteMes(2), parcelas: parcelas([12, 385]), itens: [{ produtoId: null, descricao: "Revisão da bomba de vácuo", quantidade: 1, unidade: "un", valorEstimado: 385 }] }, arcel.id);
  await compra("CAN-CONF", { movimento: "CANCELADA", itens: [item(rele, 2, 60)] });
  await compra("PNF-CONF", { movimento: "PEDIDO", parcelas: parcelas([30, 228.4]), itens: [item(rele, 4, 57.1)] });
  // A nota só casa com pedido anterior a ela: sem isto, a semente dependia da hora em que rodava
  await prisma.pedidoCompraInterno.updateMany({ where: { empresaId, codigoReferencia: "PNF-CONF" }, data: { criadoEm: new Date(`${nesteMes(1)}T09:00:00Z`) } });
  if (!(await prisma.pedidoCompraRecorrencia.findFirst({ where: { empresaId, nome: "Válvulas do mês" } })))
    await salvarRecorrencia(empresaId, usuarioId, {
      nome: "Válvulas do mês", fornecedorId: frio.id, compradorId: null, motivo: null, observacao: null, frequencia: "MENSAL", intervalo: 1, proximaEm: somar(25), fimEm: null, ativo: true,
      itens: [item(valvula, 10, 19.9)],
    } as Parameters<typeof salvarRecorrencia>[2]);

  /* ── notas de compra: importadas pelo XML, como na tela ── */
  const chaveDe = (cnpj: string, n: number) => { const c = `52${hoje.slice(2, 4)}${hoje.slice(5, 7)}${cnpj}55001${String(n).padStart(9, "0")}1${String(n).padStart(8, "0")}`; return c + dvChave(c); };
  const xmlDe = (n: number, codigo: string, nome: string, q: number, v: number) => {
    const total = (q * v).toFixed(2), chave = chaveDe(frio.documento!, n);
    return `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${chave}" versao="4.00">`
      + `<ide><cUF>52</cUF><natOp>VENDA DE MERCADORIA</natOp><mod>55</mod><serie>1</serie><nNF>${n}</nNF><dhEmi>${nesteMes(1)}T10:00:00-03:00</dhEmi><tpNF>1</tpNF><tpAmb>1</tpAmb><finNFe>1</finNFe></ide>`
      + `<emit><CNPJ>${frio.documento}</CNPJ><xNome>${frio.nome}</xNome><enderEmit><xLgr>RUA UM</xLgr><nro>10</nro><xBairro>CENTRO</xBairro><cMun>5208707</cMun><xMun>GOIANIA</xMun><UF>GO</UF><CEP>74000000</CEP></enderEmit><IE>100000000</IE><CRT>3</CRT></emit>`
      + `<dest><CNPJ>${digitos(empresa.cnpj)}</CNPJ><xNome>${empresa.nome}</xNome></dest>`
      + `<det nItem="1"><prod><cProd>${codigo}</cProd><cEAN>SEM GTIN</cEAN><xProd>${nome}</xProd><NCM>85369090</NCM><CFOP>5102</CFOP><uCom>UN</uCom><qCom>${q}.0000</qCom><vUnCom>${v.toFixed(4)}</vUnCom><vProd>${total}</vProd><uTrib>UN</uTrib><qTrib>${q}.0000</qTrib><vUnTrib>${v.toFixed(4)}</vUnTrib><indTot>1</indTot></prod>`
      + `<imposto><ICMS><ICMS00><orig>0</orig><CST>00</CST><vBC>${total}</vBC><pICMS>0</pICMS><vICMS>0.00</vICMS></ICMS00></ICMS></imposto></det>`
      + `<total><ICMSTot><vBC>${total}</vBC><vICMS>0.00</vICMS><vST>0.00</vST><vProd>${total}</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>0.00</vDesc><vIPI>0.00</vIPI><vOutro>0.00</vOutro><vNF>${total}</vNF></ICMSTot></total>`
      + `<cobr><dup><nDup>001</nDup><dVenc>${somar(30)}</dVenc><vDup>${total}</vDup></dup></cobr><pag><detPag><tPag>15</tPag><vPag>${total}</vPag></detPag></pag>`
      + `</infNFe></NFe><protNFe versao="4.00"><infProt><chNFe>${chave}</chNFe><nProt>152260000000000</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></nfeProc>`;
  };
  const xmlNome = (s: string) => s.replace(/"/g, "&quot;");
  /** 9102 casa com o pedido PNF-CONF e vincula sozinha; 9103 fica sem pedido; 9104 espera a conferência */
  for (const [n, p, q, v, lancar] of [[9102, rele, 4, 57.1, true], [9103, fusivel, 6, 13.2, true], [9104, valvula, 8, 20.45, false]] as const) {
    if (await prisma.notaCompra.findFirst({ where: { empresaId, fornecedorId: frio.id, numero: String(n) } })) continue;
    const { nota } = await importarNota({ empresaId, usuarioId, xml: xmlDe(n, `FN-${n}`, xmlNome(p.nome), q, v) });
    if (!lancar) continue;
    const itens = await prisma.notaCompraItem.findMany({ where: { notaId: nota.id }, select: { id: true } });
    await conciliar({ empresaId, notaId: nota.id, escolhas: itens.map((i) => ({ itemId: i.id, produtoId: p.id })) });
    await lancarNota({ empresaId, usuarioId, notaId: nota.id, financeiro: { categoriaId, centroCustoId } as never });
  }
  /** As que chegam da SEFAZ e da prefeitura e ainda não viraram compra */
  const recebida = async (tipo: "NFE" | "NFSE", n: number, f: typeof frio, valor: number, chave: string, xml: string | null, descricao: string) => {
    if (await prisma.notaRecebida.findFirst({ where: { empresaId, tipo, numero: String(n) } })) return;
    await prisma.notaRecebida.create({
      data: { empresaId, tipo, chave, ambiente: "PRODUCAO", emitenteCnpj: f.documento!, emitenteNome: f.nome, numero: String(n), serie: "1", dataEmissao: new Date(`${nesteMes(1)}T13:00:00Z`), valor, descricao, xml },
    });
  };
  await recebida("NFE", 9105, frio, 95.5, chaveDe(frio.documento!, 9105), xmlDe(9105, "FN-9105", "RELE DE PARTIDA", 5, 19.1), "Venda de mercadoria");
  await recebida("NFSE", 771, arcel, 385, `52${arcel.documento}${"771".padStart(34, "0")}`, null, "Revisão da bomba de vácuo");

  /* ── inventários ── */
  const contagem = async (descricao: string, produtos: { id: string }[], fim: "nada" | "contar" | "concluir" | "cancelar") => {
    if (await prisma.contagemEstoque.findFirst({ where: { empresaId, descricao } })) return;
    const c = await abrirContagem(ator, { descricao, dataInventario: hoje, localTipo: "ALMOXARIFADO", responsavelId: usuarioId, produtoIds: produtos.map((p) => p.id) } as Parameters<typeof abrirContagem>[1]);
    if (fim === "nada") return;
    const atuais = await prisma.produto.findMany({ where: { id: { in: produtos.map((p) => p.id) } }, select: { id: true, saldo: true } });
    // O primeiro com uma unidade a mais; os outros batem com o saldo; o último de três fica sem contar
    const saldo = (id: string) => Number(atuais.find((a) => a.id === id)!.saldo);
    await registrarContagem(ator, c.id, produtos.slice(0, 2).map((p, i) => ({ produtoId: p.id, quantidade: saldo(p.id) + (i === 0 && produtos.length > 1 ? 1 : 0) })));
    if (fim === "concluir") await concluirContagem(ator, c.id);
    if (fim === "cancelar") await cancelarContagem(ator, c.id, "Contagem repetida");
  };
  for (let i = 1; i <= 14; i++) await contagem(`Conferência semanal ${String(i).padStart(2, "0")}`, [valvula], "concluir");
  await contagem("Peças da bancada", [valvula, fusivel], "nada");
  await contagem("Peças do carrinho", [valvula, fusivel, rele], "contar");
  await contagem("Peças do almoxarifado", [fusivel, valvula, rele], "concluir");
  await contagem("Peças da prateleira", [valvula, fusivel], "cancelar");
  console.log("Semente G: compras, notas de compras e inventários prontos.");
}

semear().then(() => prisma.$disconnect()).catch((e) => { console.error(e); process.exit(1); });
