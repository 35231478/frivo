import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { NextRequest, NextResponse } from "next/server";
import { idsManter } from "@/lib/cadastros/manter";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { contatoDoCliente } from "@/lib/clientes/local-server";
import { registrarAlteracaoLocal } from "@/lib/localizacoes/alteracoes-server";
import { prisma } from "@/lib/prisma";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { unidadeSchema } from "@/lib/validations";
import { comCodigoIbge } from "@/lib/municipios/municipios-server";

export async function GET(req: NextRequest) {
  // PMOC: o editor do plano escolhe a unidade do cliente (quem cria ou edita PMOC precisa dela)
  const guard = await exigirAlgumaPermissao([["clientes", "visualizar"], ["ordens", "visualizar"], ["equipamentos", "visualizar"], ["contratos", "visualizar"], ["pmoc", "criar"], ["pmoc", "editar"], ["projetos", "criar"], ["projetos", "editar"]]);
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { session } = guard;

  const empresaId = session.user!.empresaId;
  const { searchParams } = new URL(req.url);
  const clienteId = searchParams.get("clienteId");
  const manter = idsManter(searchParams);

  const unidades = await prisma.unidade.findMany({
    where: {
      empresaId,
      // manter=: o local que o registro em edição já usa vem junto, mesmo inativo
      ...(manter.length ? { OR: [{ ativo: true }, { id: { in: manter } }] } : { ativo: true }),
      ...(clienteId && { clienteId }),
    },
    orderBy: { nome: "asc" },
  });

  return NextResponse.json(unidades);
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;

  const empresaId = session.user!.empresaId;
  const body = await req.json();
  const parsed = unidadeSchema.safeParse(body);

  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }

  // Garante que o cliente pertence à empresa
  const cliente = await prisma.cliente.findFirst({
    where: { id: parsed.data.clienteId, empresaId },
  });
  if (!cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  // Locais (07/12): o contato responsável é um contato ativo deste cliente
  if (parsed.data.contatoResponsavelId && !(await contatoDoCliente(parsed.data.contatoResponsavelId, cliente.id, empresaId)))
    return erroNoCampo("contatoResponsavelId", "Escolha um contato deste cliente.");

  // O código IBGE da cidade vai junto com o endereço (lista nacional de municípios)
  const unidade = await prisma.unidade.create({
    data: { ...(await comCodigoIbge(parsed.data)), empresaId },
  });

  await registrarAlteracaoLocal(unidade.id, "CRIADO", session.user!, null, unidade);

  return NextResponse.json(unidade, { status: 201 });
}
