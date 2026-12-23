import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { criptografar } from "@/lib/crypto";
import { hashVerifyToken, novaChaveWebhook, novoVerifyToken } from "@/lib/whatsapp/assinatura";
import { appDoFrivoConfigurado, contaDaEmpresa, contaParaTela, embeddedSignup } from "@/lib/whatsapp/conta-server";

/**
 * Configurações › WhatsApp — o número da empresa na WhatsApp Cloud API (configuração manual).
 * Só "Atendimento pelo WhatsApp › Gerenciar" (o administrador tem sempre), e só com o módulo ligado (exigirPermissao).
 *
 *  - GET: a conta SEM segredos (token só "…1234"), a URL do webhook, se o app do Frivo está disponível e, com ele, os
 *    ids públicos do Embedded Signup (o botão "Conectar WhatsApp", PR 5; null = o botão não aparece).
 *  - PUT: cria ou atualiza. Token e segredo do app são CIFRADOS e só mudam quando vêm preenchidos. O verify token é
 *    gerado aqui e volta UMA vez (no banco, só o hash), na criação ou quando pedem um novo.
 *  - DELETE: desconecta (para de receber e enviar). Nada é apagado; salvar de novo reconecta.
 */
const ID_META = z.string().trim().regex(/^\d{5,30}$/, "Só números, como aparece no painel da Meta.");

const schema = z.object({
  phoneNumberId: ID_META,
  wabaId: ID_META,
  token: z.string().trim().min(20, "Token curto demais: copie o token inteiro do painel da Meta.").max(2000).regex(/^\S+$/, "O token não tem espaços.").optional().or(z.literal("")),
  appSecret: z.string().trim().regex(/^[A-Za-z0-9]{16,128}$/, "O segredo do app (App Secret) tem só letras e números.").optional().or(z.literal("")),
  /** true = os avisos são assinados pelo app do Frivo (não pelo app da empresa): apaga o segredo do app próprio */
  usarAppDoFrivo: z.boolean().optional(),
  gerarVerifyToken: z.boolean().optional(),
});

const base = (req: NextRequest) => (process.env.NEXTAUTH_URL ?? req.nextUrl.origin).replace(/\/$/, "");

export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const conta = await contaDaEmpresa(guard.session.user.empresaId);
  return NextResponse.json({ conta: contaParaTela(conta, base(req)), appDoFrivo: appDoFrivoConfigurado(), embeddedSignup: embeddedSignup() });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { empresaId, id: usuarioId } = guard.session.user;

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    const [campo, msgs] = Object.entries(parsed.error.flatten().fieldErrors)[0] ?? [];
    return NextResponse.json({ erro: msgs?.[0] ?? "Dados inválidos. Confira os campos e tente de novo.", campo }, { status: 400 });
  }
  const d = parsed.data;
  const atual = await contaDaEmpresa(empresaId);

  if (!atual && !d.token) return NextResponse.json({ erro: "Informe o token de acesso.", campo: "token" }, { status: 400 });
  if (d.usarAppDoFrivo && !appDoFrivoConfigurado()) {
    return NextResponse.json({ erro: "O app do Frivo na Meta ainda não está disponível: informe o segredo do app da empresa.", campo: "appSecret" }, { status: 400 });
  }
  // Quem assina os avisos: o app da empresa (segredo dela) ou o do Frivo. Sem nenhum dos dois o webhook não confere.
  const ficaComAppProprio = d.usarAppDoFrivo ? false : !!d.appSecret || !!atual?.appSecretCifrado;
  if (!ficaComAppProprio && !appDoFrivoConfigurado()) {
    return NextResponse.json({ erro: "Informe o segredo do app (App Secret) da Meta: é ele que confere os avisos do webhook.", campo: "appSecret" }, { status: 400 });
  }

  const verifyToken = !atual || d.gerarVerifyToken || !atual.verifyTokenHash ? novoVerifyToken() : null;
  const mudouCredencial = !atual || !!d.token || atual.phoneNumberId !== d.phoneNumberId || atual.wabaId !== d.wabaId;
  const data = {
    phoneNumberId: d.phoneNumberId,
    wabaId: d.wabaId,
    ativo: true,
    ...(d.token ? { tokenCifrado: criptografar(d.token) } : {}),
    ...(d.usarAppDoFrivo ? { appSecretCifrado: null } : d.appSecret ? { appSecretCifrado: criptografar(d.appSecret) } : {}),
    ...(verifyToken ? { verifyTokenHash: hashVerifyToken(verifyToken) } : {}),
    // Credencial nova: o teste anterior não vale mais
    ...(mudouCredencial ? { ultimoTesteEm: null, ultimoTesteOk: null, ultimoTesteErro: null, numeroExibicao: null, nomeVerificado: null } : {}),
  };

  let conta;
  try {
    conta = atual
      ? await prisma.whatsappConta.update({ where: { id: atual.id }, data })
      : await prisma.whatsappConta.create({
          data: { ...data, empresaId, tokenCifrado: data.tokenCifrado!, chaveWebhook: novaChaveWebhook(), origem: "MANUAL", criadoPorId: usuarioId },
        });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return NextResponse.json({ erro: "Este número já está conectado em outra empresa do Frivo.", campo: "phoneNumberId" }, { status: 409 });
    }
    throw e;
  }
  return NextResponse.json({ ok: true, conta: contaParaTela(conta, base(req)), verifyToken });
}

export async function DELETE() {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const conta = await contaDaEmpresa(guard.session.user.empresaId);
  if (!conta) return NextResponse.json({ erro: "Nenhum número conectado." }, { status: 404 });
  await prisma.whatsappConta.update({ where: { id: conta.id }, data: { ativo: false } });
  return NextResponse.json({ ok: true });
}
