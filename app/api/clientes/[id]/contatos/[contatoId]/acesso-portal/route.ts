import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { acessoPortalSchema } from "@/lib/validations";
import { gerarSenhaProvisoria } from "@/lib/portal/gerar-senha";
import { emailDePortalEmUso, MSG_EMAIL_PORTAL_EM_USO } from "@/lib/acesso/email-unico";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { enviarConvitePortal, VALIDADE_CONVITE_PORTAL_HORAS } from "@/lib/portal/recuperacao";
import { cabeMaisUm, locaisEscolhidos, msgLimiteAtingido } from "@/lib/portal/limite-acessos";
import { gravarLocais, limiteDoCliente, locaisDoCliente, outroAdministrador } from "@/lib/portal/limite-acessos-server";
import { papelELocais, registrarNoAcesso } from "@/lib/portal/historico-acesso-server";
import { mudancasDoAcesso, type AcaoDoAcesso } from "@/lib/portal/historico-acesso";

type Params = { params: Promise<{ id: string; contatoId: string }> };

/*
 * Senha do portal: a equipe NÃO define a senha de ninguém. Ao liberar o acesso (e em "Gerar nova senha
 * provisória") o sistema gera uma provisória, grava SÓ o hash (bcrypt), marca a troca obrigatória
 * (`trocarSenha`) e devolve a senha em texto UMA vez, nesta resposta, para quem liberou repassar ao contato.
 * A coluna antiga `senha_provisoria` (texto legível) não é mais lida nem gravada com valor: só é zerada.
 */

// Concede/atualiza acesso ao portal para um contato do cliente.
export async function PUT(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id, contatoId } = await params;
  const empresaId = session.user!.empresaId;
  // Loja de Módulos: com o Portal do cliente desligado, os acessos ficam como estão (guardados) até religar
  const semPortal = await exigirModuloNaApi(empresaId, "portal");
  if (semPortal) return semPortal;

  const contato = await prisma.contatoCliente.findFirst({ where: { id: contatoId, clienteId: id, empresaId }, include: { locaisPortal: { select: { unidadeId: true } } } });
  if (!contato) return NextResponse.json({ erro: "Contato não encontrado. Atualize a página." }, { status: 404 });

  const parsed = acessoPortalSchema.safeParse(await req.json());
  if (!parsed.success) {
    // A mensagem do campo (ex.: "E-mail inválido"), não um "Dados inválidos" genérico
    return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.", detalhes: parsed.error.flatten() }, { status: 400 });
  }
  const d = parsed.data;

  // E-mail de acesso único entre os contatos com portal de TODAS as empresas: o login do portal procura em
  // todas (lib/auth-portal) — lib/acesso/email-unico. O próprio contato não conflita consigo.
  if (await emailDePortalEmUso(d.email, contatoId)) return NextResponse.json({ erro: MSG_EMAIL_PORTAL_EM_USO }, { status: 409 });

  // Acessos por local (#607, PR 3). O limite: só quem ainda não tem acesso ocupa vaga nova. Dar papel agora já liga o limite
  if (!contato.senha) {
    const s = await limiteDoCliente(empresaId, id);
    if (s && !cabeMaisUm({ ...s, valendo: s.valendo || !!d.papel })) return NextResponse.json({ erro: msgLimiteAtingido(s.limite), limite: s.limite }, { status: 409 });
  }
  // O papel: sem `papel` no pedido, fica o que está gravado (o contato de hoje continua sem papel)
  const papel = d.papel ?? (contato.papelPortal as "ADMINISTRADOR" | "LOCAL" | null);
  const locaisDoContato = d.papel === "LOCAL"
    ? locaisEscolhidos(d.locais ?? [], (await locaisDoCliente(empresaId, id)).map((u) => u.id), d.localPadrao)
    : null;
  if (d.papel === "LOCAL" && !locaisDoContato) return NextResponse.json({ erro: "Escolha ao menos um local.", campo: "locais" }, { status: 400 });
  // Um Administrador por cliente: o atual passa a Usuário de local ou tem o acesso revogado, à escolha de quem troca
  const anterior = papel === "ADMINISTRADOR" ? await outroAdministrador(empresaId, id, contatoId) : null;
  if (anterior && !d.administradorAnterior) {
    return NextResponse.json({ erro: `${anterior.nome} é o Administrador deste cliente.`, administradorAtual: anterior }, { status: 409 });
  }
  const todosOsLocais = anterior && d.administradorAnterior === "LOCAL" ? (await locaisDoCliente(empresaId, id)).map((u) => u.id) : [];
  if (anterior && d.administradorAnterior === "LOCAL" && !todosOsLocais.length) {
    return NextResponse.json({ erro: "Este cliente não tem locais ativos: revogue o acesso do Administrador anterior." }, { status: 400 });
  }

  // Acesso novo (sem senha ainda): o sistema gera a provisória. Já com acesso: muda e-mail e permissões, a senha fica.
  const data: Record<string, unknown> = { email: d.email, permissoes: d.permissoes, senhaProvisoria: null };
  if (d.papel) data.papelPortal = d.papel;
  const senhaGerada = contato.senha ? null : gerarSenhaProvisoria();
  // Acesso novo: um bloqueio antigo (de antes de revogar) não volta junto
  if (senhaGerada) { data.senha = await bcrypt.hash(senhaGerada, 12); data.trocarSenha = true; data.acessoBloqueadoEm = null; }
  if (!contato.acessoConcedidoEm) data.acessoConcedidoEm = new Date();

  const atualizado = await prisma.$transaction(async (tx) => {
    if (anterior && d.administradorAnterior === "LOCAL") {
      await tx.contatoCliente.update({ where: { id: anterior.id }, data: { papelPortal: "LOCAL" } });
      await gravarLocais(tx, empresaId, anterior.id, todosOsLocais, todosOsLocais[0]);
    } else if (anterior) {
      // Revogar = o mesmo do "Revogar acesso" (a sessão dele cai); o papel sai para não haver dois Administradores
      await tx.contatoCliente.update({ where: { id: anterior.id }, data: { senha: null, senhaProvisoria: null, trocarSenha: false, papelPortal: null, acessoBloqueadoEm: null } });
      await gravarLocais(tx, empresaId, anterior.id, [], null);
    }
    if (d.papel) await gravarLocais(tx, empresaId, contatoId, locaisDoContato?.locais ?? [], locaisDoContato?.padrao ?? null);
    return tx.contatoCliente.update({
      where: { id: contatoId },
      data,
      select: { id: true, email: true, permissoes: true, senha: true, acessoConcedidoEm: true, papelPortal: true, locaisPortal: { select: { unidadeId: true, padrao: true } } },
    });
  });

  // Conceder acesso ativa automaticamente o portal do cliente.
  if (atualizado.senha) {
    await prisma.cliente.update({ where: { id }, data: { portalAtivo: true } });
  }

  // CLI-07: acesso novo vai com o convite por e-mail (link de criar a senha). Sem e-mail configurado na empresa, o
  // acesso fica liberado do mesmo jeito e a tela mostra o motivo, com a senha provisória e o WhatsApp como alternativa.
  const convite = senhaGerada && atualizado.senha && atualizado.email
    ? await enviarConvitePortal(
      { id: atualizado.id, nome: contato.nome, email: atualizado.email, senha: atualizado.senha, empresaId },
      urlBasePublica(req.nextUrl.origin),
    )
    : null;

  // O histórico do acesso (#607, item e): o que esta gravação fez, neste contato e no Administrador anterior
  const autor = { usuarioId: session.user!.id, nome: session.user!.name };
  const alvo = { empresaId, clienteId: id };
  if (anterior) {
    const virouLocal = d.administradorAnterior === "LOCAL";
    await registrarNoAcesso({ ...alvo, contato: anterior }, autor, [{ acao: virouLocal ? "TROCOU_PAPEL" : "INATIVOU", detalhe: virouLocal ? await papelELocais(empresaId, anterior.id) : null }]);
  }
  const acoes: AcaoDoAcesso[] = senhaGerada
    ? [contato.acessoConcedidoEm ? "REATIVOU" : "LIBEROU", ...(convite?.ok ? ["CONVIDOU" as const] : [])]
    : mudancasDoAcesso(
      { papel: contato.papelPortal, locais: contato.locaisPortal.map((l) => l.unidadeId), permissoes: contato.permissoes },
      { papel: atualizado.papelPortal, locais: atualizado.locaisPortal.map((l) => l.unidadeId), permissoes: atualizado.permissoes },
    );
  const situacaoAgora = acoes.length ? await papelELocais(empresaId, contatoId) : null;
  await registrarNoAcesso({ ...alvo, contato }, autor, acoes.map((acao) => ({ acao, detalhe: acao === "CONVIDOU" ? atualizado.email : acao === "TROCOU_PERMISSOES" ? null : situacaoAgora })));

  return NextResponse.json({
    conviteEnviado: convite?.ok ?? false,
    conviteErro: convite && !convite.ok ? convite.erro : null,
    validadeConviteHoras: VALIDADE_CONVITE_PORTAL_HORAS,
    id: atualizado.id,
    email: atualizado.email,
    permissoes: atualizado.permissoes,
    papelPortal: atualizado.papelPortal,
    locaisPortal: atualizado.locaisPortal,
    administradorAnterior: anterior ? { ...anterior, passouA: d.administradorAnterior } : null,
    temAcesso: !!atualizado.senha,
    // Só a senha gerada nesta requisição (nunca a gravada): aparece uma vez, para repassar
    senhaProvisoria: senhaGerada,
    acessoConcedidoEm: atualizado.acessoConcedidoEm,
    portalAtivado: !!atualizado.senha,
  });
}

// "Gerar nova senha provisória": nova senha gerada, só o hash gravado, troca obrigatória marcada; o texto
// vai só nesta resposta. As sessões abertas do contato caem (a senha mudou).
export async function POST(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id, contatoId } = await params;
  const empresaId = session.user!.empresaId;
  // Loja de Módulos: com o Portal do cliente desligado, os acessos ficam como estão (guardados) até religar
  const semPortal = await exigirModuloNaApi(empresaId, "portal");
  if (semPortal) return semPortal;

  const contato = await prisma.contatoCliente.findFirst({ where: { id: contatoId, clienteId: id, empresaId } });
  if (!contato) return NextResponse.json({ erro: "Contato não encontrado. Atualize a página." }, { status: 404 });
  if (!contato.email) return NextResponse.json({ erro: "Contato sem e-mail de acesso" }, { status: 400 });
  // Bloqueado (#607, item e): uma senha nova não desbloqueia; primeiro "Desbloquear"
  if (contato.acessoBloqueadoEm) return NextResponse.json({ erro: "Este acesso está bloqueado. Desbloqueie antes de gerar uma senha." }, { status: 409 });
  // Sem acesso ainda, a senha nova LIBERA o acesso: o e-mail não pode ser acesso de outro contato do Frivo
  if (!contato.senha && await emailDePortalEmUso(contato.email, contatoId))
    return NextResponse.json({ erro: MSG_EMAIL_PORTAL_EM_USO }, { status: 409 });
  // Acessos por local (#607, PR 3): liberar pela senha provisória também respeita o limite e o Administrador único
  if (!contato.senha) {
    const s = await limiteDoCliente(empresaId, id);
    if (s && !cabeMaisUm(s)) return NextResponse.json({ erro: msgLimiteAtingido(s.limite), limite: s.limite }, { status: 409 });
    const outro = contato.papelPortal === "ADMINISTRADOR" ? await outroAdministrador(empresaId, id, contatoId) : null;
    if (outro) return NextResponse.json({ erro: `${outro.nome} é o Administrador deste cliente. Troque o papel e use Salvar acesso.` }, { status: 409 });
  }

  const novaSenha = gerarSenhaProvisoria();
  const atualizado = await prisma.contatoCliente.update({
    where: { id: contatoId },
    data: {
      senha: await bcrypt.hash(novaSenha, 12),
      senhaProvisoria: null,
      trocarSenha: true,
      acessoConcedidoEm: contato.acessoConcedidoEm ?? new Date(),
    },
    select: { id: true, email: true, acessoConcedidoEm: true },
  });
  await prisma.cliente.update({ where: { id }, data: { portalAtivo: true } });
  await registrarNoAcesso({ empresaId, clienteId: id, contato }, { usuarioId: session.user!.id, nome: session.user!.name }, [
    ...(contato.senha ? [] : [{ acao: contato.acessoConcedidoEm ? "REATIVOU" as const : "LIBEROU" as const, detalhe: await papelELocais(empresaId, contatoId) }]),
    { acao: "NOVA_SENHA" },
  ]);

  return NextResponse.json({
    id: atualizado.id,
    email: atualizado.email,
    temAcesso: true,
    senhaProvisoria: novaSenha,
    acessoConcedidoEm: atualizado.acessoConcedidoEm,
  });
}

// Revoga o acesso ao portal (apaga hash e qualquer senha em texto antiga). Revogar também tira o bloqueio: a vaga volta.
export async function DELETE(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id, contatoId } = await params;
  const empresaId = session.user!.empresaId;
  // Loja de Módulos: com o Portal do cliente desligado, os acessos ficam como estão (guardados) até religar
  const semPortal = await exigirModuloNaApi(empresaId, "portal");
  if (semPortal) return semPortal;

  const contato = await prisma.contatoCliente.findFirst({ where: { id: contatoId, clienteId: id, empresaId } });
  if (!contato) return NextResponse.json({ erro: "Contato não encontrado. Atualize a página." }, { status: 404 });

  await prisma.contatoCliente.update({ where: { id: contatoId }, data: { senha: null, senhaProvisoria: null, trocarSenha: false, acessoBloqueadoEm: null } });
  if (contato.senha) await registrarNoAcesso({ empresaId, clienteId: id, contato }, { usuarioId: session.user!.id, nome: session.user!.name }, [{ acao: "INATIVOU" }]);
  return NextResponse.json({ ok: true });
}
