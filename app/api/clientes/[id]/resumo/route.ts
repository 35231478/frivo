import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode, type Acao } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { OS_EM_ABERTO } from "@/lib/whatsapp/cliente";
import { calcularStatusFinanceiroDetalhado } from "@/lib/status-financeiro";
import { aPagarDoCadastro } from "@/lib/clientes/a-pagar-server";
import { etiquetasDoTopo, valoresDoCabecalho, veFinanceiroDoCliente } from "@/lib/clientes/cabecalho";

type Params = { params: Promise<{ id: string }> };

/** Quantos contatos e locais a visualização rápida mostra (o resto fica na ficha) */
const NA_VISUALIZACAO = 3;

/**
 * A visualização rápida da lista de clientes: o que se consulta sem abrir a ficha. Cada parte respeita a
 * permissão de quem vê: OS (com "Ver só os próprios"), contratos e valores do financeiro só para quem os vê
 * (os outros recebem só se há atraso, como no cabeçalho da ficha).
 */
export async function GET(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user!;
  const podeVer = (modulo: string, acao: Acao) => pode(u.permissoes, modulo, acao, u.role);
  if (!podeVer("clientes", "visualizar")) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = u.empresaId;

  const cliente = await prisma.cliente.findFirst({
    where: { id, empresaId },
    select: {
      id: true, nome: true, nomeFantasia: true, cpfCnpj: true, ativo: true, perfilCliente: true, fornecedor: { select: { id: true, perfilFornecedor: true } },
      contatosCliente: {
        where: { ativo: true }, orderBy: [{ principal: "desc" }, { nome: "asc" }], take: NA_VISUALIZACAO,
        select: { id: true, nome: true, cargo: true, telefone: true, whatsapp: true, email: true, principal: true },
      },
      unidades: {
        where: { ativo: true }, orderBy: [{ principal: "desc" }, { nome: "asc" }], take: NA_VISUALIZACAO,
        select: { id: true, nome: true, cidade: true, estado: true, principal: true },
      },
      _count: { select: { contatosCliente: { where: { ativo: true } }, unidades: { where: { ativo: true } } } },
    },
  });
  if (!cliente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const veOrdens = podeVer("ordens", "visualizar");
  const veContratos = podeVer("contratos", "visualizar");
  const [osEmAberto, contratosAtivos, financeiro, aPagar] = await Promise.all([
    veOrdens
      ? prisma.ordemServico.count({ where: { AND: [{ empresaId, clienteId: id, status: { in: [...OS_EM_ABERTO] } }, filtroOrdens(u)] } })
      : null,
    veContratos ? prisma.contrato.count({ where: { empresaId, clienteId: id, status: "ATIVO" } }) : null,
    calcularStatusFinanceiroDetalhado(id, empresaId),
    aPagarDoCadastro(u, cliente.fornecedor?.id),
  ]);

  const { _count, contatosCliente, unidades, perfilCliente, fornecedor, ...dados } = cliente;
  return NextResponse.json({
    ...dados,
    contatos: contatosCliente, totalContatos: _count.contatosCliente,
    locais: unidades, totalLocais: _count.unidades,
    osEmAberto, contratosAtivos, aPagar,
    etiquetas: etiquetasDoTopo({ cliente: perfilCliente !== false, fornecedor: !!fornecedor?.perfilFornecedor }),
    financeiro: valoresDoCabecalho(financeiro, veFinanceiroDoCliente(podeVer)),
  });
}
