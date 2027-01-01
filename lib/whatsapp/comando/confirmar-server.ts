/**
 * COMANDO PELO WHATSAPP: confirmar um cartão, pelo botão da conversa ou pela página do link. Os dois trocam a situação do
 * cartão antes de gravar (quem chega segundo não grava) e passam pela MESMA rota do chat (app/api/ia/acoes), que confere
 * o selo, a pessoa, a empresa e a permissão e grava uma vez só. O selo nunca vai ao navegador nem à conversa.
 */
import { NextRequest } from "next/server";
import type { Prisma, WhatsappComando } from "@prisma/client";
import { baseUrl } from "@/lib/email";
import { feitoValido, propostaValida, type FeitoIA } from "@/lib/ia/proposta";
import { prisma } from "@/lib/prisma";
import { lerJaFeito } from "./ja-feito";
import { CONFIRMANDO_MS, MSG } from "./regras";

/** Os campos que a pessoa editou no cartão; a rota de ações confere cada um */
export interface DoCartao { edicao?: unknown; fechamento?: unknown; orcar?: unknown }
export type Resultado =
  | { ok: true; feito: FeitoIA; repetido?: boolean }
  /** `deMomento`: o mesmo cartão tenta de novo. `corrigir`: nada foi gravado, e dá para mudar o campo na página */
  | { ok: false; status: number; erro: string; href?: string; deMomento?: boolean; corrigir?: boolean };

const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const SITUACAO: Record<string, string> = { CANCELADO: MSG.cancelado, SUBSTITUIDO: MSG.substituido, VENCIDO: MSG.vencido, CONFIRMANDO: MSG.confirmando };
/** Por que o cartão não aceita mais o Confirmar */
export const motivoDaSituacao = (situacao: string): string => SITUACAO[situacao] ?? MSG.semCartao;
/** O serviço já feito que virou OS e parou antes de subir tudo: nenhum texto pode dizer que nada foi gravado */
export const motivoDoCartao = (c: { situacao: string; dados: unknown }): string => {
  const os = lerJaFeito(c.dados)?.envio?.os;
  return os && c.situacao !== "CONFIRMANDO" ? `${os.numero} registrada, com parte do envio pendente. ${c.situacao === "AGUARDANDO" ? "Tocar em Confirmar para concluir." : "Concluir pela OS."}` : motivoDaSituacao(c.situacao);
};

const doCartao = (c: WhatsappComando) => ({ id: c.id, empresaId: c.empresaId, usuarioId: c.usuarioId });
const gravar = (c: WhatsappComando, data: Prisma.WhatsappComandoUpdateManyMutationInput) => prisma.whatsappComando.updateMany({ where: { ...doCartao(c), empresaId: c.empresaId }, data });

/** Só o cartão que espera muda de situação; o Confirmar que ficou pela metade (servidor reiniciado) vale de novo depois do prazo */
export async function cancelarCartao(c: WhatsappComando): Promise<boolean> {
  if (lerJaFeito(c.dados)?.envio?.os) return false;
  return (await prisma.whatsappComando.updateMany({ where: { ...doCartao(c), empresaId: c.empresaId, situacao: "AGUARDANDO" }, data: { situacao: "CANCELADO" } })).count > 0;
}

/** Quem troca a situação primeiro confirma. null = é quem chamou; senão, o que responder a quem chegou depois */
export async function assumirCartao(cartao: WhatsappComando): Promise<Resultado | null> {
  const parado = { situacao: "CONFIRMANDO", atualizadoEm: { lt: new Date(Date.now() - CONFIRMANDO_MS) } };
  const mudou = await prisma.whatsappComando.updateMany({ where: { ...doCartao(cartao), empresaId: cartao.empresaId, OR: [{ situacao: "AGUARDANDO" }, parado] }, data: { situacao: "CONFIRMANDO" } });
  if (!mudou.count) {
    const agora = await prisma.whatsappComando.findFirstOrThrow({ where: { ...doCartao(cartao), empresaId: cartao.empresaId }, select: { situacao: true, feito: true, dados: true } });
    const feito = agora.situacao === "CONFIRMADO" ? feitoValido(agora.feito) : null;
    if (feito) return { ok: true, feito, repetido: true };
    return { ok: false, status: agora.situacao === "VENCIDO" ? 410 : 409, erro: motivoDoCartao(agora) };
  }
  return null;
}

export async function confirmarCartao(cartao: WhatsappComando, campos: DoCartao = {}, pelaPagina = false): Promise<Resultado> {
  const outro = await assumirCartao(cartao);
  if (outro) return outro;
  const proposta = propostaValida(cartao.proposta);
  if (!proposta) { await gravar(cartao, { situacao: "FALHOU" }); return { ok: false, status: 409, erro: MSG.semCartao }; }

  let status = 500, j: { erro?: string; href?: string; jaConfirmada?: boolean; feito?: unknown } | null = null;
  try {
    const { POST } = await import("@/app/api/ia/acoes/route");
    const corpo = { token: proposta.token, ...(campos.edicao !== undefined && { edicao: campos.edicao }), ...(campos.fechamento !== undefined && { fechamento: campos.fechamento }), ...(campos.orcar !== undefined && { orcar: campos.orcar }) };
    const res = await POST(new NextRequest(`${baseUrl() || "http://localhost"}/api/ia/acoes`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) }));
    status = res.status;
    j = await res.json().catch(() => null);
  } catch (e) {
    console.error("[whatsapp-comando] o Confirmar falhou:", e instanceof Error ? e.message : e);
  }
  const feito = status === 200 ? feitoValido(j?.feito) : null;
  if (feito) {
    // Sem o Desfazer: o selo dele só existe na resposta a quem confirmou
    const guardado: FeitoIA = { texto: feito.texto, ...(feito.href && { href: feito.href }), ...(feito.linhas && { linhas: feito.linhas }), ...(feito.passos && { passos: feito.passos }) };
    await gravar(cartao, { situacao: "CONFIRMADO", feito: json(guardado) });
    return { ok: true, feito };
  }
  const erro = j?.erro ?? MSG.falhou;
  if (status === 409 && j?.jaConfirmada) { // a primeira confirmação gravou e a resposta se perdeu
    const perdido: FeitoIA = { texto: erro, ...(j.href && { href: j.href }) };
    await gravar(cartao, { situacao: "CONFIRMADO", feito: json(perdido) });
    return { ok: true, feito: perdido, repetido: true };
  }
  if (status === 410) { await gravar(cartao, { situacao: "VENCIDO" }); return { ok: false, status, erro: MSG.vencido }; }
  // Nada foi gravado. Falha de momento: tenta de novo. Campo recusado: a página deixa corrigir. Recusa da regra: o cartão não serve mais
  const deMomento = status >= 500 || status === 423, corrigir = pelaPagina && (status === 400 || status === 422);
  await gravar(cartao, { situacao: deMomento || corrigir ? "AGUARDANDO" : "FALHOU", erro: (j?.erro ?? `status ${status}`).slice(0, 300) });
  return { ok: false, status, erro, deMomento, corrigir };
}
