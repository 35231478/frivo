import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { criptografar, descriptografar } from "@/lib/crypto";
import { motivoCertificadoRecusado, situacaoDoCertificadoPem } from "@/lib/financeiro/certificado-banco";
import { gerarChaveECsrItau } from "@/lib/bancos/itau-certificado";
import { solicitarCertificadoItau } from "@/lib/bancos/itau-api";
import { motivoNaoPedirCertificado } from "@/lib/bancos/itau-passos";
import { semRotulo } from "@/lib/bancos/itau-regras";
import { registrarConversaComBanco } from "@/lib/financeiro/integracao-avisos-server";

/** O banco pode levar até 45 s: a função não pode parar antes e perder o certificado */
export const maxDuration = 60;

const schema = z.object({
  clientId: z.string().max(300).transform(semRotulo).pipe(z.string().min(1, "Informe o Client ID que veio no e-mail do Itaú.").max(200)),
  tokenTemporario: z.string().max(6000).transform(semRotulo).pipe(z.string().min(8, "Cole o token temporário que veio no e-mail do Itaú.").max(5000)),
}).strict();

/** O certificado e a chave de hoje, abertos, se ainda valem (vencido não renova: o pedido é o da primeira vez) */
function parEmDia(r: { certificado: string | null; chavePrivada: string | null }) {
  try {
    const certificado = descriptografar(r.certificado), chavePrivada = descriptografar(r.chavePrivada);
    return certificado && chavePrivada && situacaoDoCertificadoPem(certificado)?.vencido === false ? { certificado, chavePrivada } : null;
  } catch { return null; }
}

/**
 * Integrações bancárias › Itaú › "Gerar certificado": só quem gerencia Configurações. Gera a chave e o pedido no
 * servidor, pede o certificado ao Itaú com o token temporário e grava cifrados o certificado, a chave e o Client
 * Secret (e o Client ID). Nada disso volta na resposta nem vai para o log; o token não é guardado. O token vale uma vez
 * só: o que dá para conferir aqui (formato, validade, dados da empresa, a cifragem) é conferido antes de falar com o banco.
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
  const naoPedir = motivoNaoPedirCertificado({ clientId, token: tokenTemporario, cidade: empresa.cidade, uf: empresa.estado });
  if (naoPedir) return NextResponse.json({ erro: naoPedir }, { status: 400 });
  const { chavePrivada, csr } = gerarChaveECsrItau({ clientId, empresa: nomeExibido(empresa), cidade: empresa.cidade, uf: empresa.estado });
  const chaveCifrada = criptografar(chavePrivada);

  const atual = await prisma.integracaoBancaria.findUnique({
    where: { empresaId_banco: { empresaId, banco: "ITAU" } }, select: { clientId: true, clientSecret: true, certificado: true, chavePrivada: true },
  });
  let resposta: Awaited<ReturnType<typeof solicitarCertificadoItau>>;
  try {
    resposta = await solicitarCertificadoItau(tokenTemporario, clientId, csr, atual?.clientId === clientId && atual.clientSecret ? parEmDia(atual) : null);
  } catch (e) {
    const erro = (e as Error)?.message || "O Itaú não respondeu.";
    await registrarConversaComBanco(empresaId, `Certificado não emitido: ${erro}`, new Date(), "ITAU");
    return NextResponse.json({ erro }, { status: 502 });
  }
  const motivo = motivoCertificadoRecusado(resposta.certificado, chavePrivada);
  if (motivo) return NextResponse.json({ erro: `O certificado que o Itaú devolveu não serve: ${motivo}` }, { status: 502 });

  const data = {
    clientId,
    // Sem o segredo na resposta: o de antes só vale para o mesmo Client ID
    ...(resposta.clientSecret ? { clientSecret: criptografar(resposta.clientSecret) } : atual?.clientId === clientId ? {} : { clientSecret: null }),
    certificado: criptografar(resposta.certificado), chavePrivada: chaveCifrada,
    certificadoPedidoEm: new Date(),
  };
  const gravar = () => prisma.integracaoBancaria.upsert({
    where: { empresaId_banco: { empresaId, banco: "ITAU" } },
    create: { empresaId, banco: "ITAU", ...data },
    update: data,
  });
  // O banco já emitiu e o token acabou: uma falha passageira daqui não pode perder o certificado
  await gravar().catch(() => new Promise((ok) => setTimeout(ok, 1_000)).then(gravar));
  await registrarConversaComBanco(empresaId, null, new Date(), "ITAU");
  const cert = situacaoDoCertificadoPem(resposta.certificado);
  return NextResponse.json({ ok: true, validoAte: cert?.validoAte.toISOString() ?? null });
}
