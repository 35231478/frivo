/**
 * ROBÔ DE VARREDURA — um registro de cada tipo que a demonstração não tem.
 *
 * Sem eles, 17 telas de detalhe nunca eram abertas, em rodada nenhuma: a de fatura, licitação, projeto, pedido de
 * compra, contagem e nota de entrada (o caminho de cada uma está em tests/robo/registros.mjs).
 *
 * Roda depois do seed-robo.ts, só em banco local. Pode rodar de novo: o que já existe fica como está.
 */
import { prisma } from "@/lib/prisma";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste } from "./seguranca.mjs";

const MARCA = "ROBO";
const CHAVE_NFE = "52261211222333000181550010000090011000090010";

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const gestora = await prisma.usuario.findFirst({ where: { email: LOGIN_GESTORA.email }, select: { id: true, empresaId: true } });
  if (!gestora?.empresaId) throw new Error("A demonstração não está no banco. Rode antes scripts/vendas/seed-demo.ts.");
  const empresaId = gestora.empresaId;
  const cliente = await prisma.cliente.findFirstOrThrow({ where: { empresaId, ativo: true }, orderBy: { criadoEm: "asc" }, select: { id: true } });
  const produtos = await prisma.produto.findMany({ where: { empresaId }, orderBy: { criadoEm: "asc" }, take: 3, select: { id: true, nome: true } });

  const fornecedor =
    (await prisma.fornecedor.findFirst({ where: { empresaId, nome: "Fornecedor do robô" }, select: { id: true } })) ??
    (await prisma.fornecedor.create({ data: { empresaId, nome: "Fornecedor do robô" }, select: { id: true } }));

  const numero = `${MARCA}-1`;
  if (!(await prisma.medicao.findFirst({ where: { empresaId, numero }, select: { id: true } }))) {
    await prisma.medicao.create({
      data: { empresaId, clienteId: cliente.id, numero, tokenPublico: `robo-fatura-${empresaId}`, itens: { create: [{ descricao: "Manutenção preventiva", valorUnitario: 350, valorTotal: 350 }] } },
    });
  }
  if (!(await prisma.licitacao.findFirst({ where: { empresaId, numero }, select: { id: true } }))) {
    await prisma.licitacao.create({
      data: { empresaId, numero, orgao: "Prefeitura Exemplo", objeto: "Manutenção de ar-condicionado", itens: { create: [{ empresaId, descricao: "Manutenção de split 12.000 BTU/h" }] } },
    });
  }
  if (!(await prisma.projeto.findFirst({ where: { empresaId, numero }, select: { id: true } }))) {
    await prisma.projeto.create({
      data: { empresaId, numero, titulo: "Instalação de VRF no bloco A", clienteId: cliente.id, etapas: { create: [{ empresaId, ordem: 1, nome: "Infraestrutura" }, { empresaId, ordem: 2, nome: "Partida" }] } },
    });
  }
  if (!(await prisma.pedidoCompraInterno.findFirst({ where: { empresaId, numero }, select: { id: true } }))) {
    await prisma.pedidoCompraInterno.create({
      data: { empresaId, numero, solicitanteId: gestora.id, fornecedorId: fornecedor.id, itens: { create: [{ descricao: produtos[0]?.nome ?? "Filtro G4", produtoId: produtos[0]?.id, quantidade: 2 }] } },
    });
  }
  if (!(await prisma.contagemEstoque.findFirst({ where: { empresaId, responsavelId: gestora.id }, select: { id: true } }))) {
    const maior = await prisma.contagemEstoque.aggregate({ where: { empresaId }, _max: { numero: true } });
    await prisma.contagemEstoque.create({
      data: { empresaId, numero: (maior._max.numero ?? 0) + 1, responsavelId: gestora.id, itens: { create: produtos.map((p) => ({ empresaId, produtoId: p.id })) } },
    });
  }
  if (!(await prisma.notaCompra.findFirst({ where: { empresaId, chaveAcesso: CHAVE_NFE }, select: { id: true } }))) {
    await prisma.notaCompra.create({
      data: {
        empresaId, fornecedorId: fornecedor.id, chaveAcesso: CHAVE_NFE, numero: "9001", serie: "1", dataEmissao: new Date(), valorTotal: 120, xml: "<nfeProc/>",
        emitenteNome: "Fornecedor do robô", emitenteCnpj: "11222333000181",
        itens: { create: [{ numeroItem: 1, codigoFornecedor: "F-1", descricaoFornecedor: "Filtro G4", unidade: "UN", quantidade: 2, valorUnitario: 60, valorTotal: 120 }] },
      },
    });
  }
  console.log("Robô: fatura, licitação, projeto, pedido de compra, contagem e nota de entrada prontos.");
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
