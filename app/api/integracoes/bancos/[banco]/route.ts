import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { criptografar, descriptografar } from "@/lib/crypto";
import { chaveDoCertificado, motivoCertificadoRecusado, situacaoDoCertificadoPem, textoCertificadoBanco } from "@/lib/financeiro/certificado-banco";
import { bancoCobranca } from "@/lib/bancos/registro";
import { situacaoDoItau } from "@/lib/bancos/situacao-server";
import { bancoDaConta } from "@/lib/financeiro/bancos";
import { faltasDoItau, juntar } from "@/lib/bancos/registro";
import { TIPOS_AVISO_ITAU, carregarConfigItau, registrarAvisoItau, testarConexaoItau, tiposDoAvisoNoItau } from "@/lib/bancos/itau-api";
import { semRotulo } from "@/lib/bancos/itau-regras";
import { registrarConversaComBanco } from "@/lib/financeiro/integracao-avisos-server";
import { randomBytes } from "node:crypto";
import { itauSimulado, TEXTO_ITAU_SIMULADO } from "@/lib/bancos/itau-simulado";
import { deduzirTipo, normalizarChavePix } from "@/lib/reembolso/pagamento";

/** A chave Pix como o Pix espera (CPF/CNPJ só números, e-mail, celular +55, aleatória); null = inválida */
function chavePixNormalizada(chave: string): string | null {
  const tipo = deduzirTipo(chave) ?? (normalizarChavePix("TELEFONE", chave) ? "TELEFONE" : null);
  return tipo ? normalizarChavePix(tipo, chave) : null;
}

type Params = { params: Promise<{ banco: string }> };

/** Só dígitos (o navegador põe e-mail e nome nesses campos sozinho) */
const digitos = (max: number) => z.string().trim().max(max).regex(/^\d*$/, "Use só números.").optional().nullable();
const schema = z.object({
  ambiente: z.enum(["SANDBOX", "PRODUCAO"]).optional(),
  clientId: z.string().max(300).transform(semRotulo).optional().nullable(),
  agencia: digitos(10),
  conta: digitos(20),
  carteira: digitos(10),
  contaBancariaId: z.string().max(40).nullable().optional(),
  // Segredos: só atualizam quando enviados (não vazios)
  clientSecret: z.string().max(500).transform(semRotulo).optional().nullable(),
  certificado: z.string().max(50_000).optional().nullable(),
  chavePrivada: z.string().max(50_000).optional().nullable(),
  ativo: z.boolean().optional(),
  /** Carteira 109: o próximo nosso número (só sobe; nunca volta para não repetir) */
  nossoNumeroProximo: z.number().int().min(1).max(99_999_999).optional(),
  /** Itaú: Pix no boleto (Bolecode) e a chave Pix que vai no QR */
  pixNoBoleto: z.boolean().optional(),
  pixChave: z.string().trim().max(77).optional().nullable(),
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
  if (!b) return NextResponse.json({ erro: "Banco não encontrado. Atualize a página." }, { status: 404 });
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
    nossoNumeroProximo: Number(reg?.nossoNumeroProximo ?? 1),
    avisoRegistradoEm: reg?.webhookRegistradoEm?.toISOString() ?? null,
    pixNoBoleto: reg?.pixNoBoleto ?? false,
    pixChave: reg?.pixChave ?? "",
    certificadoPedidoEm: reg?.certificadoPedidoEm?.toISOString() ?? null,
    // Banco simulado (ITAU_SIMULADO=1 fora da produção): a gaveta avisa que nada vai ao Itaú
    simulado: b.id === "ITAU" && itauSimulado() ? TEXTO_ITAU_SIMULADO : null,
    situacaoBanco: situacaoDoItau(reg ?? null, b.emite),
    contas: contas.filter((c) => c.codigoBanco === b.compe).map((c) => ({ id: c.id, nome: c.nome, banco: bancoDaConta(c), codigoBanco: c.codigoBanco })),
  });
}

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const b = await bancoDaRota(params);
  if (!b) return NextResponse.json({ erro: "Banco não encontrado. Atualize a página." }, { status: 404 });
  const empresaId = guard.session.user.empresaId;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const d = parsed.data;
  if (d.ativo === true && !b.emite) return NextResponse.json({ erro: NAO_EMITE }, { status: 409 });

  if (d.contaBancariaId) {
    const conta = await prisma.contaBancaria.findFirst({ where: { id: d.contaBancariaId, empresaId }, select: { ativo: true, codigoBanco: true } });
    if (!conta) return NextResponse.json({ erro: "Conta bancária não encontrada. Atualize a página." }, { status: 404 });
    if (!conta.ativo) return NextResponse.json({ erro: "Conta inativa não recebe boleto: reative antes." }, { status: 400 });
    if (conta.codigoBanco !== b.compe) return NextResponse.json({ erro: `Escolha uma conta do ${b.nome} (${b.compe}).` }, { status: 400 });
  }

  const atual = await prisma.integracaoBancaria.findUnique({ where: { empresaId_banco: { empresaId, banco: b.id } } });
  // O nosso número nunca volta: um número já usado no banco não pode sair de novo
  if (d.nossoNumeroProximo !== undefined && atual && BigInt(d.nossoNumeroProximo) < atual.nossoNumeroProximo) {
    return NextResponse.json({ erro: `O próximo nosso número não pode voltar: o atual é ${atual.nossoNumeroProximo}.` }, { status: 400 });
  }
  // Ligar só com tudo preenchido (o que falta, pelo nome)
  if (d.ativo === true) {
    const vale = <T,>(novo: T | undefined, velho: T) => (novo === undefined ? velho : novo);
    const faltas = faltasDoItau({
      clientId: vale(d.clientId, atual?.clientId ?? null), temSecret: !!(d.clientSecret || atual?.clientSecret),
      temCertificado: !!(d.certificado || atual?.certificado), temChave: !!(d.chavePrivada || atual?.chavePrivada),
      agencia: vale(d.agencia, atual?.agencia ?? null), conta: vale(d.conta, atual?.conta ?? null), carteira: vale(d.carteira, atual?.carteira ?? null),
    });
    if (faltas.length) return NextResponse.json({ erro: `Para ligar, falta ${juntar(faltas)}.` }, { status: 400 });
  }
  // Pix no boleto: a chave tem de ser uma chave Pix válida; ligar o Pix só com a chave
  let pixChave: string | null | undefined = undefined;
  if (d.pixChave !== undefined) {
    const k = d.pixChave?.trim() ?? "";
    pixChave = k ? chavePixNormalizada(k) : null;
    if (k && !pixChave) return NextResponse.json({ erro: "Chave Pix inválida: use o CNPJ, o e-mail, o celular ou a chave aleatória cadastrada no Itaú." }, { status: 400 });
  }
  if ((d.pixNoBoleto ?? atual?.pixNoBoleto) && !(pixChave === undefined ? atual?.pixChave : pixChave)) {
    return NextResponse.json({ erro: "Para o Pix no boleto, informe a chave Pix da empresa no Itaú." }, { status: 400 });
  }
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
    ...(d.nossoNumeroProximo !== undefined ? { nossoNumeroProximo: BigInt(d.nossoNumeroProximo) } : {}),
    ...(d.pixNoBoleto !== undefined ? { pixNoBoleto: d.pixNoBoleto } : {}),
    ...(pixChave !== undefined ? { pixChave } : {}),
  };
  const salvo = await prisma.integracaoBancaria.upsert({
    where: { empresaId_banco: { empresaId, banco: b.id } },
    create: { empresaId, banco: b.id, ...data },
    update: data,
  });

  // O aviso de pagamento do Itaú: registrado ao ligar em Produção, ao passar para Produção ligado, ao trocar a
  // credencial ou o beneficiário ligado, ou enquanto não estiver registrado. Modo teste não registra (nada é emitido).
  const mudouConexao = d.ambiente !== undefined && d.ambiente !== atual?.ambiente
    || !!d.clientSecret || !!d.certificado || !!d.chavePrivada
    || ["clientId", "agencia", "conta"].some((k) => (d as any)[k] !== undefined && (d as any)[k] !== (atual as any)?.[k]);
  const deveRegistrar = b.id === "ITAU" && salvo.ativo && salvo.ambiente === "PRODUCAO"
    && (d.ativo === true && !atual?.ativo || mudouConexao || !salvo.webhookRegistradoEm);
  if (!deveRegistrar) return NextResponse.json({ ok: true });
  const aviso = await registrarAvisoDoItau(empresaId, salvo.id, (process.env.NEXTAUTH_URL ?? req.nextUrl.origin).replace(/\/$/, ""));
  return NextResponse.json({ ok: true, avisoRegistrado: aviso.ok, avisoPendente: aviso.ok ? null : aviso.erro });
}

/**
 * Registra o aviso de pagamento no Itaú: só o que ainda não está lá para este endereço. O segredo é um por integração e
 * é gravado antes do pedido: se a resposta se perder, o aviso que o banco cadastrou já funciona. A falha fica no cartão até a próxima conversa com o banco dar certo; sem o aviso,
 * a conferência diária baixa os boletos pagos.
 */
async function registrarAvisoDoItau(empresaId: string, integracaoId: string, base: string): Promise<{ ok: boolean; erro?: string }> {
  let erro: string | null = null;
  // O banco simulado aceita o endereço local (http): é ele que chama o aviso, dentro do próprio servidor
  if (!base.startsWith("https://") && !itauSimulado()) erro = "o endereço do Frivo não é https";
  else {
    const { config } = await carregarConfigItau(empresaId);
    if (!config) erro = "integração incompleta";
    else {
      const gravar = (data: { webhookSecret?: string; webhookRegistradoEm?: Date }) => prisma.integracaoBancaria.update({ where: { id: integracaoId }, data });
      const urlAviso = `${base}/api/webhooks/itau`;
      try {
        const reg = await prisma.integracaoBancaria.findUnique({ where: { id: integracaoId, empresaId }, select: { webhookSecret: true, webhookRegistradoEm: true } });
        let segredo = descriptografar(reg?.webhookSecret);
        const tem = await tiposDoAvisoNoItau(config, urlAviso);
        // Sem o segredo dele, o aviso que está lá seria sempre recusado aqui
        if (tem.size && !segredo) throw new Error("já existe lá um aviso de um cadastro anterior. Peça ao gerente para excluir e salve de novo");
        const tipos = TIPOS_AVISO_ITAU.filter((t) => !tem.has(t));
        if (tipos.length) {
          if (!segredo) await gravar({ webhookSecret: criptografar(segredo = randomBytes(32).toString("hex")) });
          await registrarAvisoItau(config, { urlAviso, urlOauth: `${urlAviso}/token`, clientIdAviso: integracaoId, segredoAviso: segredo, tipos });
        }
        if (tipos.length || !reg?.webhookRegistradoEm) await gravar({ webhookRegistradoEm: new Date() });
      } catch (e) {
        erro = (e as Error)?.message || "erro desconhecido";
      }
    }
  }
  await registrarConversaComBanco(empresaId, erro ? `Aviso de pagamento não registrado no Itaú: ${erro}` : null, new Date(), "ITAU");
  return erro ? { ok: false, erro } : { ok: true };
}

/** Testar conexão: só com o adaptador do banco liberado */
export async function POST(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const b = await bancoDaRota(params);
  if (!b) return NextResponse.json({ erro: "Banco não encontrado. Atualize a página." }, { status: 404 });
  if (!b.emite) return NextResponse.json({ ok: false, erro: NAO_EMITE }, { status: 409 });
  const empresaId = guard.session.user.empresaId;
  const r = await testarConexaoItau(empresaId);
  // A tela mostra "Erro" com a causa até o próximo teste (ou conferência) dar certo
  await registrarConversaComBanco(empresaId, r.ok ? null : r.erro ?? "falha desconhecida", new Date(), "ITAU");
  return NextResponse.json(r);
}
