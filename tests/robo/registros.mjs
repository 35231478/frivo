// Um registro de cada tipo, direto do banco local, para as telas de detalhe a que nenhum link leva o robô (a linha que
// abre por clique, a lista que no celular vira cartão). O que o robô acha por link continua valendo primeiro.
import { createRequire } from "node:module";
import { PERFIS } from "./perfis.mjs";

/** padrão da rota → consulta que devolve o caminho de um registro que a tela aceita */
const CONSULTAS = {
  "/compras/pedidos/[id]": (p, w) => p.pedidoCompraInterno.findFirst({ where: w, select: { id: true } }).then((r) => r && `/compras/pedidos/${r.id}`),
  "/desempenho/colaborador/[id]": (p, w) => p.tecnico.findFirst({ where: { ...w, ativo: true }, select: { id: true } }).then((r) => r && `/desempenho/colaborador/${r.id}`),
  "/estoque/contagens/[id]": (p, w, u) => p.contagemEstoque.findFirst({ where: { ...w, responsavelId: u }, select: { id: true } }).then((r) => r && `/estoque/contagens/${r.id}`),
  "/estoque/contagens/[id]/contar": (p, w, u) => p.contagemEstoque.findFirst({ where: { ...w, responsavelId: u }, select: { id: true } }).then((r) => r && `/estoque/contagens/${r.id}/contar`),
  "/estoque/devolucao/[osId]": (p, w) => p.ordemServico.findFirst({ where: w, select: { id: true } }).then((r) => r && `/estoque/devolucao/${r.id}`),
  "/estoque/separacao/[osId]": (p, w) => p.ordemServico.findFirst({ where: w, select: { id: true } }).then((r) => r && `/estoque/separacao/${r.id}`),
  "/estoque/notas/[id]": (p, w) => p.notaCompra.findFirst({ where: w, select: { id: true } }).then((r) => r && `/estoque/notas/${r.id}`),
  "/financeiro/contas-financeiras/[id]/editar": (p, w) => p.contaBancaria.findFirst({ where: w, select: { id: true } }).then((r) => r && `/financeiro/contas-financeiras/${r.id}/editar`),
  "/financeiro/contas-pagar/[id]/editar": (p, w) => p.contaPagar.findFirst({ where: { ...w, status: "PENDENTE" }, select: { id: true } }).then((r) => r && `/financeiro/contas-pagar/${r.id}/editar`),
  "/financeiro/contas-receber/[id]/recibo": (p, w) => p.contaReceber.findFirst({ where: { ...w, status: "RECEBIDO" }, select: { id: true } }).then((r) => r && `/financeiro/contas-receber/${r.id}/recibo`),
  "/financeiro/faturas/[id]": (p, w) => p.medicao.findFirst({ where: w, select: { id: true } }).then((r) => r && `/financeiro/faturas/${r.id}`),
  "/financeiro/faturas/[id]/editar": (p, w) => p.medicao.findFirst({ where: { ...w, status: "RASCUNHO" }, select: { id: true } }).then((r) => r && `/financeiro/faturas/${r.id}/editar`),
  "/licitacoes/[id]": (p, w) => p.licitacao.findFirst({ where: w, select: { id: true } }).then((r) => r && `/licitacoes/${r.id}`),
  "/licitacoes/[id]/proposta": (p, w) => p.licitacao.findFirst({ where: w, select: { id: true } }).then((r) => r && `/licitacoes/${r.id}/proposta`),
  "/ordens/[id]/atividades/[atividadeId]/executar": (p, w) => p.atividadeOs.findFirst({ where: w, select: { id: true, ordemServicoId: true } }).then((r) => r && `/ordens/${r.ordemServicoId}/atividades/${r.id}/executar`),
  "/projetos/[id]": (p, w) => p.projeto.findFirst({ where: w, select: { id: true } }).then((r) => r && `/projetos/${r.id}`),
  "/tecnicos/[id]/editar": (p, w) => p.tecnico.findFirst({ where: w, select: { id: true } }).then((r) => r && `/tecnicos/${r.id}/editar`),
};

export const PADROES_COM_REGISTRO = Object.keys(CONSULTAS);

/** Os caminhos que existem para a empresa do administrador da rodada; o tipo sem registro fica de fora */
export async function caminhosDoBanco(email = PERFIS.find((x) => x.id === "admin").email) {
  const { PrismaClient } = createRequire(import.meta.url)("@prisma/client");
  const prisma = new PrismaClient({ log: [] });
  try {
    const u = await prisma.usuario.findFirst({ where: { email }, select: { id: true, empresaId: true } });
    if (!u?.empresaId) return [];
    const l = await Promise.all(Object.values(CONSULTAS).map((q) => q(prisma, { empresaId: u.empresaId }, u.id)));
    return l.filter(Boolean);
  } finally {
    await prisma.$disconnect();
  }
}
