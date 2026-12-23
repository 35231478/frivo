import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { criptografar } from "@/lib/crypto";
import { motivoCertificadoRecusado, situacaoDoCertificadoPem } from "@/lib/financeiro/certificado-banco";
import { gerarChaveECsrItau } from "@/lib/bancos/itau-certificado";
import { solicitarCertificadoItau } from "@/lib/bancos/itau-api";
import { registrarConversaComBanco } from "@/lib/financeiro/integracao-avisos-server";

const schema = z.object({
  clientId: z.string().trim().min(1, "Informe o Client ID que veio no e-mail do Itaú.").max(200),
  tokenTemporario: z.string().trim().min(8, "Cole o token temporário que veio no e-mail do Itaú.").max(5000),
}).strict();

/**
 * Integrações bancárias › Itaú › "Gerar certificado": só quem gerencia Configurações. Gera a chave e o pedido no
 * servidor, pede o certificado ao Itaú com o token temporário e grava cifrados o certificado, a chave e o Client
 * Secret (e o Client ID). Nada disso volta na resposta nem vai para o log; o token não é guardado.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  const { clientId, tokenTemporario } = parsed.data;

  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true, cidade: true, estado: true } });
  if (!empresa) return NextResponse.json({ erro: "Empresa não encontrada." }, { status: 404 });
  const { chavePrivada, csr } = gerarChaveECsrItau({ clientId, empresa: nomeExibido(empresa), cidade: empresa.cidade, uf: empresa.estado });

  let resposta: { clientSecret: string; certificado: string };
  try {
    resposta = await solicitarCertificadoItau(tokenTemporario, clientId, csr);
  } catch (e) {
    const erro = (e as Error)?.message || "O Itaú não respondeu.";
    await registrarConversaComBanco(empresaId, `Certificado não emitido: ${erro}`, new Date(), "ITAU");
    return NextResponse.json({ erro }, { status: 502 });
  }
  const motivo = motivoCertificadoRecusado(resposta.certificado, chavePrivada);
  if (motivo) return NextResponse.json({ erro: `O certificado que o Itaú devolveu não serve: ${motivo}` }, { status: 502 });

  const data = {
    clientId, clientSecret: criptografar(resposta.clientSecret), certificado: criptografar(resposta.certificado), chavePrivada: criptografar(chavePrivada),
    certificadoPedidoEm: new Date(),
  };
  await prisma.integracaoBancaria.upsert({
    where: { empresaId_banco: { empresaId, banco: "ITAU" } },
    create: { empresaId, banco: "ITAU", ...data },
    update: data,
  });
  await registrarConversaComBanco(empresaId, null, new Date(), "ITAU");
  const cert = situacaoDoCertificadoPem(resposta.certificado);
  return NextResponse.json({ ok: true, validoAte: cert?.validoAte.toISOString() ?? null });
}
