import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { criptografar, descriptografar } from "@/lib/crypto";
import { chaveDoCertificado, motivoCertificadoRecusado, situacaoDoCertificadoPem, textoCertificadoBanco } from "@/lib/financeiro/certificado-banco";
import { bancoCobranca } from "@/lib/bancos/registro";
import { situacaoDoItau } from "@/lib/bancos/situacao-server";
import { bancoDaConta } from "@/lib/financeiro/bancos";

type Params = { params: Promise<{ banco: string }> };

/** Só dígitos (o navegador põe e-mail e nome nesses campos sozinho) */
const digitos = (max: number) => z.string().trim().max(max).regex(/^\d*$/, "Use só números.").optional().nullable();
const schema = z.object({
  ambiente: z.enum(["SANDBOX", "PRODUCAO"]).optional(),
  clientId: z.string().trim().max(200).optional().nullable(),
  agencia: digitos(10),
  conta: digitos(20),
  carteira: digitos(10),
  contaBancariaId: z.string().max(40).nullable().optional(),
  // Segredos: só atualizam quando enviados (não vazios)
  clientSecret: z.string().max(500).optional().nullable(),
  certificado: z.string().max(50_000).optional().nullable(),
  chavePrivada: z.string().max(50_000).optional().nullable(),
  ativo: z.boolean().optional(),
}).strict();

const NAO_EMITE = "A emissão por este banco ainda não está liberada no Frivo: a configuração fica salva.";

/**
 * Configuração dos bancos de cobrança além do Inter (integracoes_bancarias; o Itaú primeiro), por empresa. Mesmas
 * regras da do Inter: ler = Configurações › visualizar; gravar = gerenciar; segredos cifrados e nunca devolvidos; a
 * conta de recebimento só da empresa, ativa e do mesmo banco; certificado conferido no envio. Banco sem adaptador
 * liberado (`emite: false`) não liga nem testa: nada sai por ele.
 */
async function bancoDaRota(params: Params["params"]) {
  const { banco } = await params;
  const b = bancoCobranca(banco.toUpperCase());
  return b && b.disponivel && b.id !== "INTER" ? b : null;
}

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  const b = await bancoDaRota(params);
  if (!b) return NextResponse.json({ erro: "Banco não encontrado." }, { status: 404 });
  const empresaId = guard.session.user.empresaId;
  const [reg, contas] = await Promise.all([
    prisma.integracaoBancaria.findUnique({ where: { empresaId_banco: { empresaId, banco: b.id } } }),
    prisma.contaBancaria.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, banco: true, codigoBanco: true }, orderBy: [{ padrao: "desc" }, { nome: "asc" }] }),
  ]);
  let cert: ReturnType<typeof situacaoDoCertificadoPem> = null;
  try { cert = situacaoDoCertificadoPem(descriptografar(reg?.certificado ?? null)); } catch { cert = null; }
  return NextResponse.json({
    banco: b.id, nome: b.nome, compe: b.compe, emite: b.emite,
    ativo: reg?.ativo ?? false,
    ambiente: reg?.ambiente === "PRODUCAO" ? "PRODUCAO" : "SANDBOX",
    clientId: reg?.clientId ?? "",
    agencia: reg?.agencia ?? "", conta: reg?.conta ?? "", carteira: reg?.carteira ?? "",
    temClientSecret: !!reg?.clientSecret, temCertificado: !!reg?.certificado, temChavePrivada: !!reg?.chavePrivada,
    certificadoValidoAte: cert?.validoAte.toISOString() ?? null,
    certificadoTexto: cert ? textoCertificadoBanco(cert) : null,
    certificadoTom: cert ? (cert.vencido ? "atrasado" : cert.vencendo ? "atencao" : "ok") : null,
    contaBancariaId: reg?.contaBancariaId ?? null,
    situacaoBanco: situacaoDoItau(reg ?? null, b.emite),
    contas: contas.filter((c) => c.codigoBanco === b.compe).map((c) => ({ id: c.id, nome: c.nome, banco: bancoDaConta(c), codigoBanco: c.codigoBanco })),
  });
}

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const b = await bancoDaRota(params);
  if (!b) return NextResponse.json({ erro: "Banco não encontrado." }, { status: 404 });
  const empresaId = guard.session.user.empresaId;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  const d = parsed.data;
  if (d.ativo === true && !b.emite) return NextResponse.json({ erro: NAO_EMITE }, { status: 409 });

  if (d.contaBancariaId) {
    const conta = await prisma.contaBancaria.findFirst({ where: { id: d.contaBancariaId, empresaId }, select: { ativo: true, codigoBanco: true } });
    if (!conta) return NextResponse.json({ erro: "Conta bancária não encontrada." }, { status: 404 });
    if (!conta.ativo) return NextResponse.json({ erro: "Conta inativa não recebe boleto: reative antes." }, { status: 400 });
    if (conta.codigoBanco !== b.compe) return NextResponse.json({ erro: `Escolha uma conta do ${b.nome} (${b.compe}).` }, { status: 400 });
  }

  const atual = await prisma.integracaoBancaria.findUnique({ where: { empresaId_banco: { empresaId, banco: b.id } } });
  // Certificado ilegível, vencido ou com a chave de outro par: recusa no envio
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

  const vazio = (v: string | null | undefined) => (v === undefined ? undefined : v?.trim() || null);
  const data = {
    ...(d.ambiente ? { ambiente: d.ambiente } : {}),
    ...(d.clientId !== undefined ? { clientId: vazio(d.clientId) } : {}),
    ...(d.agencia !== undefined ? { agencia: vazio(d.agencia) } : {}),
    ...(d.conta !== undefined ? { conta: vazio(d.conta) } : {}),
    ...(d.carteira !== undefined ? { carteira: vazio(d.carteira) } : {}),
    ...(d.contaBancariaId !== undefined ? { contaBancariaId: d.contaBancariaId } : {}),
    ...(d.ativo !== undefined ? { ativo: d.ativo } : {}),
    ...(d.clientSecret ? { clientSecret: criptografar(d.clientSecret) } : {}),
    ...(d.certificado ? { certificado: criptografar(d.certificado) } : {}),
    ...(d.chavePrivada ? { chavePrivada: criptografar(d.chavePrivada) } : {}),
  };
  await prisma.integracaoBancaria.upsert({
    where: { empresaId_banco: { empresaId, banco: b.id } },
    create: { empresaId, banco: b.id, ...data },
    update: data,
  });
  return NextResponse.json({ ok: true });
}

/** Testar conexão: só com o adaptador do banco liberado */
export async function POST(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const b = await bancoDaRota(params);
  if (!b) return NextResponse.json({ erro: "Banco não encontrado." }, { status: 404 });
  if (!b.emite) return NextResponse.json({ ok: false, erro: NAO_EMITE }, { status: 409 });
  return NextResponse.json({ ok: false, erro: "Teste de conexão indisponível." }, { status: 501 });
}
