import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { contaDaEmpresa } from "@/lib/whatsapp/conta-server";
import { enviarNaConversa } from "@/lib/whatsapp/enviar-server";
import { telefoneParaWhatsapp } from "@/lib/whatsapp/telefone";

/**
 * Configurações › WhatsApp › "Enviar mensagem de teste": manda o modelo de teste da Meta ("hello_world", que toda
 * conta nova já tem aprovado) para um número. Passa pelo caminho único de envio (lib/whatsapp/enviar-server): a
 * mensagem fica registrada na conversa daquele número, que nasce ENCERRADA (teste não é solicitação) — se a pessoa
 * responder, ela reabre e cai na caixa, como qualquer mensagem.
 */
const schema = z.object({
  para: z.string().trim().min(8).max(30),
  modelo: z.string().trim().regex(/^[a-z0-9_]{1,512}$/).default("hello_world"),
  idioma: z.string().trim().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/).default("en_US"),
});

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { empresaId, id: usuarioId } = guard.session.user;

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  const para = parsed.success ? telefoneParaWhatsapp(parsed.data.para) : null;
  if (!parsed.success || !para) return NextResponse.json({ erro: "Informe o celular com DDD (ex.: 62 99999-0000).", campo: "para" }, { status: 400 });

  const conta = await contaDaEmpresa(empresaId);
  if (!conta || !conta.ativo) return NextResponse.json({ erro: "Conecte o número antes de enviar o teste." }, { status: 404 });

  const conversa = await prisma.whatsappConversa.upsert({
    where: { contaId_telefone: { contaId: conta.id, telefone: para } },
    create: { empresaId, contaId: conta.id, telefone: para, situacao: "ENCERRADA", encerradaEm: new Date(), encerradaPorId: usuarioId, motivoEncerramento: "Mensagem de teste da conexão" },
    update: {},
    select: { id: true },
  });
  const r = await enviarNaConversa({
    empresaId, conversaId: conversa.id, autorId: usuarioId,
    conteudo: { tipo: "modelo", nome: parsed.data.modelo, idioma: parsed.data.idioma, textoExibido: `Modelo de teste "${parsed.data.modelo}"` },
  });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.codigo === "META" ? 502 : 400 });
  return NextResponse.json({ ok: true });
}
