import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ORIGENS_ANEXO, type OrigemAnexo } from "@/lib/anexos-excluidos";
import { anexosExcluidos, recuperarAnexo } from "@/lib/anexos-excluidos-server";
import { exigirAnexosFornecedor, fornecedorDaEmpresa } from "@/lib/cadastros/fornecedor-anexos-server";
import { exigirAnexosPedido } from "@/lib/compras/anexos-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { contaPagarParaAnexos } from "@/lib/financeiro/anexos-pagar-server";
import { contaParaAnexos } from "@/lib/financeiro/anexos-receber-server";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { recusaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { MAX_ANEXOS_ORCAMENTO, MSG_LIMITE_ANEXOS, MSG_SO_RASCUNHO, orcamentoParaAnexos } from "@/lib/orcamentos/anexos-server";
import { ehImagem } from "@/lib/os/galeria";
import { documentoDeAnexo, fotoDeAnexo, SELECT_ANEXO_GALERIA } from "@/lib/os/galeria-server";
import { osDaEmpresa } from "@/lib/os-server";

const NAO_ENCONTRADO = () => NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
const alvo = z.object({ origem: z.enum(ORIGENS_ANEXO), dono: z.string().min(1).max(60) });

/** As mesmas portas de excluir em cada lugar: quem pode excluir pode recuperar; de outra empresa, 404 */
async function autorizar(origem: OrigemAnexo, dono: string, gravar: boolean): Promise<{ resposta: NextResponse } | { empresaId: string; usuarioId: string }> {
  if (origem === "FORNECEDOR") {
    const g = await exigirAnexosFornecedor("gravar");
    if ("resposta" in g) return { resposta: g.resposta as NextResponse };
    if (!(await fornecedorDaEmpresa(g.sessao.user.empresaId, dono))) return { resposta: NAO_ENCONTRADO() };
    return { empresaId: g.sessao.user.empresaId, usuarioId: g.sessao.user.id };
  }
  if (origem === "PEDIDO_COMPRA") {
    const g = await exigirAnexosPedido(dono, "gravar");
    return "resposta" in g ? { resposta: g.resposta } : { empresaId: g.empresaId, usuarioId: g.usuarioId };
  }
  const [modulo, acao] = ({
    CLIENTE: ["clientes", "editar"], UNIDADE: ["clientes", "editar"], CONTRATO: ["contratos", "editar"], ORCAMENTO: ["orcamentos", "editar"], OS: ["ordens", "editar"],
    CONTA_PAGAR: ["financeiro", "fluxoCaixa"], CONTA_RECEBER: ["financeiro", "contasReceber"],
  } as const)[origem];
  const g = await exigirPermissao(modulo, acao);
  if (g.erro) return { resposta: g.resposta as NextResponse };
  const u = g.session.user!, empresaId = u.empresaId;
  if (origem === "ORCAMENTO" || origem === "OS") {
    const fora = await escopoBarra(origem === "OS" ? "ordem" : "orcamento", dono); // COM-1: "Ver só os próprios" → 404
    if (fora) return { resposta: fora as NextResponse };
  }
  if (origem === "CONTA_PAGAR") {
    const folha = await recusaFolha(u, dono);
    if (folha) return { resposta: folha as NextResponse };
  }
  const existe = origem === "CLIENTE" ? await prisma.cliente.findFirst({ where: { id: dono, empresaId }, select: { id: true } })
    : origem === "UNIDADE" ? await prisma.unidade.findFirst({ where: { id: dono, empresaId }, select: { id: true } })
    : origem === "CONTRATO" ? await prisma.contrato.findFirst({ where: { id: dono, empresaId }, select: { id: true } })
    : origem === "OS" ? await osDaEmpresa(dono, empresaId)
    : origem === "CONTA_PAGAR" ? await contaPagarParaAnexos(empresaId, dono)
    : origem === "CONTA_RECEBER" ? await contaParaAnexos(empresaId, dono)
    : await orcamentoParaAnexos(empresaId, dono);
  if (!existe) return { resposta: NAO_ENCONTRADO() };
  if (origem === "ORCAMENTO" && gravar) {
    const orc = existe as NonNullable<Awaited<ReturnType<typeof orcamentoParaAnexos>>>;
    if (orc.status !== "RASCUNHO") return { resposta: NextResponse.json({ erro: MSG_SO_RASCUNHO }, { status: 409 }) };
    if (orc._count.anexos >= MAX_ANEXOS_ORCAMENTO) return { resposta: NextResponse.json({ erro: MSG_LIMITE_ANEXOS }, { status: 400 }) };
  }
  return { empresaId, usuarioId: u.id };
}

/** Os anexos excluídos deste cadastro, OS ou conta nos últimos 30 dias (sem o arquivo) */
export async function GET(req: NextRequest) {
  const p = alvo.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!p.success) return NAO_ENCONTRADO();
  const a = await autorizar(p.data.origem, p.data.dono, false);
  if ("resposta" in a) return a.resposta;
  return NextResponse.json(await anexosExcluidos(p.data.origem, a.empresaId, p.data.dono), { headers: { "Cache-Control": "private, no-store" } });
}

/** Recupera um deles: volta ao lugar com o mesmo id. A OS e as contas a receber e a pagar registram no histórico */
export async function POST(req: NextRequest) {
  const p = alvo.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  const corpo = z.object({ id: z.string().min(1).max(60) }).safeParse(await req.json().catch(() => null));
  if (!p.success || !corpo.success) return NAO_ENCONTRADO();
  const { origem, dono } = p.data;
  const a = await autorizar(origem, dono, true);
  if ("resposta" in a) return a.resposta;
  const r = await recuperarAnexo({ origem, empresaId: a.empresaId, donoId: dono, id: corpo.data.id });
  if (!r) return NextResponse.json({ erro: "Anexo já recuperado ou com mais de 30 dias. Atualize a página." }, { status: 404 });
  if (origem === "CONTA_RECEBER") await registrarEventoCR({ empresaId: a.empresaId, contaReceberId: dono, tipo: "ANEXO_ADICIONADO", detalhe: `${r.nome} (recuperado)`, usuarioId: a.usuarioId });
  if (origem === "CONTA_PAGAR") await registrarEventoCP({ empresaId: a.empresaId, contaPagarId: dono, tipo: "ANEXO_ADICIONADO", detalhe: `${r.nome} (recuperado)`, usuarioId: a.usuarioId });
  if (origem === "OS") {
    const foto = ehImagem(r.tipo);
    const x = await prisma.osAnexo.findUniqueOrThrow({ where: { id: r.id }, select: SELECT_ANEXO_GALERIA });
    await prisma.osHistorico.create({ data: { ordemServicoId: dono, usuarioId: a.usuarioId, acao: foto ? "Foto recuperada" : "Documento recuperado", detalhes: x.legenda ?? r.nome } });
    return NextResponse.json(foto ? { tipo: "foto", foto: fotoDeAnexo(dono, x) } : { tipo: "documento", documento: documentoDeAnexo(dono, x) });
  }
  return NextResponse.json(r);
}
