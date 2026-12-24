import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import crypto from "crypto";
import { exigirPermissao } from "@/lib/permissoes-server";
import { criptografar, descriptografar } from "@/lib/crypto";
import { chaveDoCertificado, motivoCertificadoRecusado, situacaoDoCertificadoPem, textoCertificadoBanco } from "@/lib/financeiro/certificado-banco";
import { configurarWebhookInter, testarConexaoInter } from "@/lib/inter-api";
import { bancoDaConta } from "@/lib/financeiro/bancos";
import { situacaoBoletoDaIntegracao } from "@/lib/financeiro/contas-bancarias-server";
import { registrarConversaComBanco } from "@/lib/financeiro/integracao-avisos-server";
import { deveRegistrarAvisoNoBanco, faltasParaRegistrarAviso } from "@/lib/financeiro/inter-cobranca";
import { faltasDoInter, juntar } from "@/lib/bancos/registro";
import { situacaoDoInter } from "@/lib/bancos/situacao-server";
import { CODIGO_INTER as COMPE_INTER } from "@/lib/financeiro/bancos";

const schema = z.object({
  ativo: z.boolean().optional(),
  ambiente: z.enum(["SANDBOX", "PRODUCAO"]).optional(),
  clientId: z.string().optional().nullable(),
  contaCorrente: z.string().optional().nullable(),
  pixChave: z.string().optional().nullable(),
  // A conta do Frivo em que o dinheiro do boleto cai (só conta ativa do Inter); null solta a conta
  contaBancariaId: z.string().nullable().optional(),
  // Segredos: só atualizam quando enviados (não vazios)
  clientSecret: z.string().optional().nullable(),
  certificado: z.string().optional().nullable(),
  chavePrivada: z.string().optional().nullable(),
  // true = gira o segredo do webhook (o antigo para de valer na hora); a URL nova volta UMA vez
  regerarWebhook: z.boolean().optional(),
});

/** Retorna a config mascarada (sem segredos). */
export async function GET() {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;

  const [reg, contas] = await Promise.all([
    prisma.integracaoInter.findUnique({ where: { empresaId } }),
    // As contas ativas da empresa (um cartão por conta na tela): a padrão primeiro
    prisma.contaBancaria.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, banco: true, codigoBanco: true }, orderBy: [{ padrao: "desc" }, { nome: "asc" }] }),
  ]);
  // A validade sai do próprio certificado (o arquivo nunca volta para a tela)
  let cert: ReturnType<typeof situacaoDoCertificadoPem> = null;
  try { cert = situacaoDoCertificadoPem(descriptografar(reg?.certificado ?? null)); } catch { cert = null; }
  return NextResponse.json({
    certificadoValidoAte: cert?.validoAte.toISOString() ?? null,
    certificadoTexto: cert ? textoCertificadoBanco(cert) : null,
    certificadoTom: cert ? (cert.vencido ? "atrasado" : cert.vencendo ? "atencao" : "ok") : null,
    ativo: reg?.ativo ?? false,
    ambiente: reg?.ambiente ?? "SANDBOX",
    clientId: reg?.clientId ?? "",
    contaCorrente: reg?.contaCorrente ?? "",
    pixChave: reg?.pixChave ?? "",
    temClientSecret: !!reg?.clientSecret,
    temCertificado: !!reg?.certificado,
    temChavePrivada: !!reg?.chavePrivada,
    // O segredo do webhook NUNCA volta na leitura (quem o tem consegue "baixar" boletos).
    // A URL completa só aparece uma vez, na resposta do PUT que a (re)gera.
    temWebhookSecret: !!reg?.webhookSecret,
    // Tela de integração bancária: a conta em que o boleto cai, a situação, o último aviso e o último erro
    contaBancariaId: reg?.contaBancariaId ?? null,
    situacao: situacaoBoletoDaIntegracao(reg ?? null),
    // Integrações bancárias (cartão e gaveta): Conectado / Pendente / Erro, com o motivo
    situacaoBanco: situacaoDoInter(reg ?? null),
    webhookRegistradoEm: reg?.webhookRegistradoEm?.toISOString() ?? null,
    ultimoAviso: reg?.ultimoAvisoEm ? { em: reg.ultimoAvisoEm.toISOString(), texto: reg.ultimoAvisoTexto } : null,
    ultimoErro: reg?.ultimoErro ? { em: reg.ultimoErroEm?.toISOString() ?? null, texto: reg.ultimoErro } : null,
    contas: contas.map((c) => ({ id: c.id, nome: c.nome, banco: bancoDaConta(c), codigoBanco: c.codigoBanco })),
  });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos" }, { status: 400 });
  const d = parsed.data;

  // A conta corrente vai no cabeçalho de toda chamada ao banco: só dígitos (o navegador já pôs um e-mail aqui)
  if (d.contaCorrente && !/^\d+$/.test(d.contaCorrente.trim())) {
    return NextResponse.json({ erro: "Conta corrente: use só os números da conta PJ no Inter, sem letras, pontos ou traço." }, { status: 400 });
  }

  const atual = await prisma.integracaoInter.findUnique({ where: { empresaId } });

  // A conta do Frivo: da empresa, ativa e do Inter (o dinheiro do boleto entra nela)
  if (d.contaBancariaId) {
    const conta = await prisma.contaBancaria.findFirst({ where: { id: d.contaBancariaId, empresaId }, select: { ativo: true, codigoBanco: true } });
    if (!conta) return NextResponse.json({ erro: "Conta bancária não encontrada." }, { status: 404 });
    if (!conta.ativo) return NextResponse.json({ erro: "Conta inativa não recebe boleto: reative antes." }, { status: 400 });
    if (conta.codigoBanco !== COMPE_INTER) return NextResponse.json({ erro: "Escolha uma conta do Banco Inter (077)." }, { status: 400 });
  }

  // Ligar só com tudo preenchido (o que falta, pelo nome), como no Itaú
  if (d.ativo === true) {
    const faltas = faltasDoInter({
      clientId: d.clientId ?? atual?.clientId, temSecret: !!(d.clientSecret || atual?.clientSecret),
      temCertificado: !!(d.certificado || atual?.certificado), temChave: !!(d.chavePrivada || atual?.chavePrivada),
      contaCorrente: d.contaCorrente ?? atual?.contaCorrente,
    });
    if (faltas.length) return NextResponse.json({ erro: `Para ligar, falta ${juntar(faltas)}.` }, { status: 400 });
  }

  // Certificado ilegível, vencido ou com a chave de outro par: recusa já no envio (antes, só falhava no banco)
  if (d.certificado || d.chavePrivada) {
    let certSalvo: string | null = null;
    try { certSalvo = d.certificado ? null : descriptografar(atual?.certificado ?? null); } catch { certSalvo = null; }
    const motivo = d.certificado
      ? motivoCertificadoRecusado(d.certificado, d.chavePrivada || null)
      : certSalvo && d.chavePrivada && !chaveDoCertificado(certSalvo, d.chavePrivada)
        ? "A chave privada não é a deste certificado: envie o par gerado junto no banco."
        : null;
    if (motivo) return NextResponse.json({ erro: motivo }, { status: 400 });
  }

  const regerou = d.regerarWebhook === true || !atual?.webhookSecret;
  const data: any = {
    ativo: d.ativo ?? atual?.ativo ?? false,
    ambiente: d.ambiente ?? atual?.ambiente ?? "SANDBOX",
    clientId: d.clientId ?? atual?.clientId ?? null,
    contaCorrente: d.contaCorrente ?? atual?.contaCorrente ?? null,
    pixChave: d.pixChave ?? atual?.pixChave ?? null,
    webhookSecret: regerou ? crypto.randomBytes(32).toString("hex") : atual!.webhookSecret,
    // Segredo novo: o banco ainda não conhece a URL nova (volta a valer quando o registro der certo)
    ...(regerou ? { webhookRegistradoEm: null } : {}),
    ...(d.contaBancariaId !== undefined ? { contaBancariaId: d.contaBancariaId } : {}),
  };
  // Segredos: criptografa apenas quando um novo valor é enviado
  if (d.clientSecret) data.clientSecret = criptografar(d.clientSecret);
  if (d.certificado) data.certificado = criptografar(d.certificado);
  if (d.chavePrivada) data.chavePrivada = criptografar(d.chavePrivada);

  await prisma.integracaoInter.upsert({
    where: { empresaId },
    create: { empresaId, ...data },
    update: data,
  });

  // O aviso de pagamento é registrado por aplicação e por ambiente no Inter: ao girar o segredo OU ao gravar a
  // conexão (ligar, ambiente, credenciais, certificado) com a integração ligada, ele é registrado de novo.
  // Antes só acontecia ao girar o segredo: trocar Sandbox por Produção deixava o banco sem a URL.
  if (!deveRegistrarAvisoNoBanco(d, data.ativo, regerou)) return NextResponse.json({ ok: true });

  const base = (process.env.NEXTAUTH_URL ?? req.nextUrl.origin).replace(/\/$/, "");
  const webhookUrl = `${base}/api/webhooks/inter?token=${data.webhookSecret}`;
  const faltas = faltasParaRegistrarAviso({
    ativo: data.ativo,
    clientId: data.clientId,
    temSecret: !!(d.clientSecret || atual?.clientSecret),
    temCertificado: !!(d.certificado || atual?.certificado),
    temChave: !!(d.chavePrivada || atual?.chavePrivada),
  });

  let registradoNoInter = false;
  let registroPendente: string | null = null;
  if (faltas.length > 0) {
    registroPendente = faltas.join(", ");
  } else {
    try {
      await configurarWebhookInter(empresaId, webhookUrl);
      registradoNoInter = true;
    } catch (e: any) {
      registroPendente = e?.message ?? "erro desconhecido ao chamar a API do Inter";
    }
    await prisma.integracaoInter.update({ where: { empresaId }, data: { webhookRegistradoEm: registradoNoInter ? new Date() : null } });
    // A falha fica no cartão ("Com erro" com a causa) até a próxima conversa com o banco dar certo
    await registrarConversaComBanco(empresaId, registradoNoInter ? null : `Aviso de pagamento não registrado no banco: ${registroPendente}`);
  }
  // A URL (com o segredo) só volta UMA vez, quando é gerada/girada
  return NextResponse.json({ ok: true, ...(regerou ? { webhookUrl } : {}), registradoNoInter, registroPendente });
}

/** Testa a conexão com as credenciais salvas. */
export async function POST() {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;
  const resultado = await testarConexaoInter(empresaId);
  // A tela mostra "Com erro" com a causa até o próximo teste (ou conferência) dar certo
  await registrarConversaComBanco(empresaId, resultado.ok ? null : resultado.erro ?? "falha desconhecida");
  return NextResponse.json(resultado);
}
