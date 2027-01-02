import { NextRequest, NextResponse } from "next/server";
import { nomeDaEmpresa } from "@/lib/empresa/nome";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { chaveDiaBR, hojeDiaCivil } from "@/lib/fuso";
import { saudacao } from "@/lib/mensagens/saudacao";
import { buildPublicUrl } from "@/lib/orcamento-helpers";
import { travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { numeroFormalOrcamento } from "@/lib/orcamentos/proposta";
import { detalheDoRetorno, lerRetorno, mensagemDoRetorno } from "@/lib/orcamentos/retorno";
import { diasDoRetorno, whatsappDoOrcamento } from "@/lib/orcamentos/retorno-server";
import { whatsappLink } from "@/lib/utils";

const SEM_RETORNO = "Retorno só no orçamento enviado e sem resposta. Atualize a página.";
type Ctx = { params: Promise<{ id: string }> };

/** Quem edita orçamentos, no escopo dela ("Ver só os próprios" → 404), e o orçamento da empresa da sessão */
async function abrir(params: Ctx["params"]) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return { resposta: guard.resposta };
  const { id } = await params, u = guard.session.user!;
  const fora = await escopoBarra("orcamento", id);
  if (fora) return { resposta: fora };
  const o = await prisma.orcamento.findFirst({
    where: { id, empresaId: u.empresaId },
    include: {
      cliente: { select: { celular: true, telefone: true } },
      contatoCliente: { select: { nome: true, whatsapp: true, telefone: true, ativo: true } },
    },
  });
  if (!o) return { resposta: NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 }) };
  if (o.status !== "ENVIADO") return { resposta: NextResponse.json({ erro: SEM_RETORNO }, { status: 409 }) };
  return { o, u };
}

/** A data do próximo retorno e a anotação. Sem data, o orçamento sai da lista de retornos */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const a = await abrir(params);
  if (!a.o) return a.resposta;
  const lido = lerRetorno(await req.json().catch(() => null), new Date());
  if (!lido.ok) return NextResponse.json({ erro: Object.values(lido.campos)[0], campos: lido.campos }, { status: 400 });
  const detalhe = detalheDoRetorno(a.o, lido.dados);
  if (detalhe) {
    // O cliente pode ter respondido enquanto a janela estava aberta
    const { count } = await prisma.orcamento.updateMany({ where: { id: a.o.id, empresaId: a.u.empresaId, status: "ENVIADO" }, data: lido.dados });
    if (!count) return NextResponse.json({ erro: SEM_RETORNO }, { status: 409 });
    await registrarEvento({ empresaId: a.u.empresaId, orcamentoId: a.o.id, tipo: "RETORNO", detalhe, usuarioId: a.u.id });
  }
  return NextResponse.json({ ok: true });
}

/** O WhatsApp com a mensagem pronta. Nada é enviado: quem envia é a pessoa, no aparelho dela */
export async function POST(req: NextRequest, { params }: Ctx) {
  const a = await abrir(params);
  if (!a.o) return a.resposta;
  const trava = travaDoDesconto(a.o);
  if (trava) return NextResponse.json({ erro: trava }, { status: 409 });
  const agora = new Date();
  const [{ telefone, quemRecebe }, empresa, dias] = await Promise.all([whatsappDoOrcamento(a.o), nomeDaEmpresa(a.u.empresaId), diasDoRetorno(a.u.empresaId)]);
  const mensagem = mensagemDoRetorno({
    saudacao: saudacao(quemRecebe), numero: numeroFormalOrcamento(a.o.codigo), empresa, enviadoEm: a.o.enviadoEm, validadeEm: a.o.validadeEm,
    url: buildPublicUrl(a.o.tokenPublico, new URL(req.url).origin),
  }, agora);
  const whatsappUrl = telefone ? whatsappLink(telefone, mensagem) : null;
  if (!whatsappUrl) return NextResponse.json({ erro: "Cliente sem celular. Preencha o celular no cadastro." }, { status: 400 });
  await registrarEvento({ empresaId: a.u.empresaId, orcamentoId: a.o.id, tipo: "RETORNO_WHATSAPP", detalhe: quemRecebe ? `${quemRecebe}, ${telefone}` : telefone, usuarioId: a.u.id });
  return NextResponse.json({ whatsappUrl, proximo: hojeDiaCivil(agora, dias).toISOString().slice(0, 10), hoje: chaveDiaBR(agora) });
}
