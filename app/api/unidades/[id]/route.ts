import { juntarConfig, lerEnvio } from "@/lib/ao-mesmo-tempo/config";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { contatoDoCliente } from "@/lib/clientes/local-server";
import { registrarAlteracaoLocal } from "@/lib/localizacoes/alteracoes-server";
import { prisma } from "@/lib/prisma";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { dadosParciais, unidadeContextoSchema, unidadeSchema } from "@/lib/validations";
import { impactoEndereco } from "@/lib/inativacao-server";
import { enderecoDoLocal, enderecoDoLocalMudou, enderecosIguais } from "@/lib/clientes/endereco-principal";
import { origemAoEditarPosicao } from "@/lib/tecnico/chegada-gps";
import { comCodigoIbge } from "@/lib/municipios/municipios-server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["clientes", "visualizar"], ["ordens", "visualizar"], ["equipamentos", "visualizar"], ["contratos", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const unidade = await prisma.unidade.findFirst({
    where: { id, empresaId },
    include: { _count: { select: { equipamentos: true } } },
  });
  if (!unidade) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(unidade);
}

const ROTULOS = {
  nome: "Nome", cnpj: "CNPJ", razaoSocial: "Razão social", nomeFantasia: "Nome fantasia", contatoResponsavelId: "Contato responsável", telefone: "Telefone", observacoes: "Observações",
  exigePedido: "Exige pedido", cep: "CEP", logradouro: "Endereço", numero: "Número", complemento: "Complemento", bairro: "Bairro", cidade: "Cidade", estado: "Estado",
};

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const existente = await prisma.unidade.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json();

  // Se é uma operação de marcar como principal
  if (body._marcarPrincipal) {
    await prisma.$transaction([
      prisma.unidade.updateMany({
        where: { clienteId: existente.clienteId, empresaId, principal: true },
        data: { principal: false },
      }),
      prisma.unidade.update({ where: { id }, data: { principal: true } }),
    ]);
    const atualizado = await prisma.unidade.findUnique({ where: { id } });
    await registrarAlteracaoLocal(id, "ATUALIZADO", session.user!, existente, { principal: true });
    return NextResponse.json(atualizado);
  }

  // PJ4.2 (decisão 12): "Atualizar também o endereço principal?" — só com o "sim" (a tela pergunta)
  const envio = lerEnvio(body);
  const { atualizarEnderecoCliente, ...dados } = (envio.corpo && typeof envio.corpo === "object" ? envio.corpo : {}) as Record<string, unknown>;
  const parsed = unidadeSchema.safeParse(dados);
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }

  // Não permite reatribuir a unidade a outro cliente nesta rota (evita mover entre clientes/tenants)
  // 41ª volta: duas pessoas no mesmo local: o que esta não mexeu fica como está gravado; o que as duas mudaram pergunta
  const { dados: conferido, mudou } = juntarConfig({
    envio, lido: parsed.data, antesLido: unidadeSchema.safeParse(envio.antes).data, gravado: existente, rotulos: ROTULOS,
    juntos: [["cep", "logradouro", "numero", "complemento", "bairro", "cidade", "estado", "latitude", "longitude"]],
  });
  if (mudou) return NextResponse.json(mudou, { status: 409 });
  const { clienteId: _clienteId, ...semCliente } = conferido;
  // O código IBGE da cidade vai junto com o endereço (lista nacional de municípios)
  const dadosAtualizacao = await comCodigoIbge(semCliente, existente);
  // Locais (07/12): o contato responsável é um contato ativo deste cliente
  // Só quando muda: o responsável que foi inativado depois não trava a edição do resto do local
  if (dadosAtualizacao.contatoResponsavelId && dadosAtualizacao.contatoResponsavelId !== existente.contatoResponsavelId && !(await contatoDoCliente(dadosAtualizacao.contatoResponsavelId, existente.clienteId, empresaId)))
    return erroNoCampo("contatoResponsavelId", "Escolha um contato deste cliente.");
  const atualizado = await prisma.$transaction(async (tx) => {
    // Chegada pelo GPS: o escritório mudou a posição — a origem "chegada pelo app" (quem/quando) deixa de valer
    const u = await tx.unidade.update({ where: { id }, data: { ...dadosAtualizacao, ...origemAoEditarPosicao(existente, dadosAtualizacao) } });
    // Com o "sim": o endereço principal do cliente acompanha — só do local Principal, e só se o cliente tinha
    // EXATAMENTE o endereço de antes do local (nunca sincroniza sozinho; as OS já criadas não mudam)
    if (atualizarEnderecoCliente === true && existente.principal && enderecoDoLocalMudou(existente, u)) {
      const cliente = await tx.cliente.findFirst({ where: { id: existente.clienteId, empresaId } });
      if (cliente && enderecosIguais(existente, cliente)) await tx.cliente.update({ where: { id: cliente.id }, data: { ...enderecoDoLocal(u), codigoIbge: u.codigoIbge } });
    }
    return u;
  });
  await registrarAlteracaoLocal(id, "ATUALIZADO", session.user!, existente, atualizado);
  return NextResponse.json(atualizado);
}

/**
 * PATCH: edição no contexto (de dentro da OS e do orçamento) — nome e endereço, e só o que mudou.
 * Mesma permissão da edição completa; o cliente, a marcação de principal e o resto não são tocados.
 * Com { ativo: true }: reativa o endereço inativado (o botão padrão dos cadastros).
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;

  const existente = await prisma.unidade.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json().catch(() => null);
  // Reativar (botão padrão dos cadastros): { ativo: true } — o endereço volta às listas e seletores
  if (body?.ativo === true) {
    const reativado = await prisma.unidade.update({ where: { id }, data: { ativo: true } });
    if (!existente.ativo) await registrarAlteracaoLocal(id, "DESARQUIVADO", guard.session.user!, existente, { ativo: true });
    return NextResponse.json(reativado);
  }
  const parsed = unidadeContextoSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const dados = dadosParciais(parsed.data);
  if (!Object.keys(dados).length) return NextResponse.json({ erro: "Nada para alterar." }, { status: 400 });
  // Mudou a cidade ou a UF: o código IBGE acompanha (o que não veio é o que está gravado)
  const atualizado = await prisma.unidade.update({ where: { id }, data: await comCodigoIbge(dados, existente) });
  await registrarAlteracaoLocal(id, "ATUALIZADO", guard.session.user!, existente, atualizado);
  return NextResponse.json(atualizado);
}

export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const existente = await prisma.unidade.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  // A mesma regra do modal (GET …/impacto): principal e equipamentos ativos bloqueiam; o resto só avisa
  const impacto = await impactoEndereco(id, empresaId);
  if (impacto?.bloqueio) return NextResponse.json({ erro: impacto.bloqueio }, { status: 409 });

  await prisma.unidade.update({ where: { id }, data: { ativo: false } });
  await registrarAlteracaoLocal(id, "ARQUIVADO", session.user!, existente, { ativo: false });
  await registrarTrilha({ empresaId, usuarioId: session.user!.id, grupo: "CLIENTE", acao: "Excluiu o endereço do cliente", nome: existente.nome });
  return NextResponse.json({ ok: true });
}
