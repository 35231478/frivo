import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import type { ContextoIA } from "@/lib/ia/base";
import type { FeitoIA } from "@/lib/ia/proposta";
import type { Execucao } from "@/app/api/ia/acoes/executar-banco";
import { contasDoLembrete, contatosDoLembrete, totalDoLembrete, type LembreteSelado } from "@/lib/ia/lembrete-server";
import { inadimplentesDaEmpresa } from "@/lib/financeiro/inadimplentes-server";
import { mensagemLembreteCliente, URL_INADIMPLENTES, type ParcelaVencida } from "@/lib/financeiro/inadimplentes";
import { mensagemCobranca } from "@/lib/financeiro/mensagem-cobranca";
import { descricaoParaCobranca } from "@/lib/financeiro/parcelas";
import { SELECT_SERIE_RECEBER, serieDaConta } from "@/lib/financeiro/serie";
import { diaBR } from "@/lib/ia/base";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { formatarMoeda, whatsappLink } from "@/lib/utils";

const cent = (n: number) => Math.round(n * 100);

/**
 * Uma conta só: a mesma mensagem do Enviar cobrança da conta ("venceu em 01/12/2026 e está em aberto"), com a mesma regra
 * do vencimento: o boleto que caiu em dia sem banco segue no prazo. Do boleto, só lê.
 */
const SELECT_CONTA = { id: true, descricao: true, boletoStatus: true, boletoLinhaDigitavel: true, boletoPixCopiaECola: true, ...SELECT_SERIE_RECEBER } as const;
function mensagemDeUmaConta(p: ParcelaVencida, c: Prisma.ContaReceberGetPayload<{ select: typeof SELECT_CONTA }>, o: { cliente: string; pix?: string | null; empresa?: string }): string {
  const emitido = c.boletoStatus === "EMITIDO";
  return mensagemCobranca({
    cliente: o.cliente, descricao: descricaoParaCobranca({ descricao: c.descricao, ...serieDaConta(c) }), valor: formatarMoeda(p.saldo), vencimento: diaBR(p.vencimento) ?? "—",
    linhaDigitavel: emitido ? c.boletoLinhaDigitavel : null, pixBoleto: emitido ? c.boletoPixCopiaECola : null, linkBoleto: p.linkBoleto, pix: o.pix, empresa: o.empresa, vencida: !p.semJuros,
  });
}

/**
 * O Confirmar do lembrete de cobrança, cliente por cliente, pela rota do "Enviar lembrete" da tela. Antes de cada um, o
 * valor e o destinatário são conferidos de novo: se mudaram desde o cartão, aquele não sai. O que já saiu não sai de novo:
 * com um envio feito, o cartão fica confirmado e diz quem faltou.
 */
export async function executarLembrete(c: ConteudoProposta, ctx: ContextoIA, a: { registrar: (dados: unknown) => Promise<Response>; erroDa: (r: Response) => Promise<string>; linkValido: (url: string) => boolean }): Promise<Execucao> {
  const pedidos = Array.isArray(c.dados.clientes) ? c.dados.clientes as LembreteSelado[] : [];
  if (!pedidos.length) return { ok: false, erro: "Esta proposta não vale mais. Peça de novo no chat.", status: 410 };
  const [{ clientes }, empresa] = await Promise.all([
    inadimplentesDaEmpresa(ctx.empresaId),
    prisma.empresa.findUnique({ where: { id: ctx.empresaId }, select: { nome: true, nomeFantasia: true, pixChave: true } }),
  ]);
  const { porEmpresa, de } = await contatosDoLembrete(ctx.empresaId, clientes.filter((x) => pedidos.some((p) => p.clienteId === x.clienteId)));

  // Lidas antes do primeiro envio: uma falha de leitura não para a lista no meio
  const contas = new Map((await prisma.contaReceber.findMany({
    where: { empresaId: ctx.empresaId, id: { in: clientes.filter((x) => pedidos.some((p) => p.clienteId === x.clienteId)).flatMap((x) => x.parcelas.map((y) => y.id)) } }, select: SELECT_CONTA,
  })).map((x) => [x.id, x]));
  const quem = { pix: empresa?.pixChave, empresa: empresa ? nomeExibido(empresa) : undefined };

  const linhas: string[] = [], mensagens: { rotulo: string; url: string }[] = [], enviados: string[] = [], erros: string[] = [];
  let abertos = 0, incertos = 0;
  for (const p of pedidos) {
    const cli = clientes.find((x) => x.clienteId === p.clienteId), parcelas = cli ? contasDoLembrete(cli, p.contas) : [];
    const ficou = (motivo: string) => { erros.push(motivo); linhas.push(`${p.nome}: não enviado. ${motivo}`); };
    if (!cli || !parcelas.length) { ficou("Nenhuma conta vencida em aberto."); continue; }
    if (cent(totalDoLembrete(parcelas)) !== cent(p.valor)) { ficou("O valor mudou depois do cartão."); continue; }
    if (de.get(p.clienteId)?.[p.canal] !== p.para) { ficou("O contato mudou depois do cartão."); continue; }
    const enviar = p.canal === "email" && porEmpresa;
    const conta = parcelas.length === 1 ? contas.get(parcelas[0].id) : undefined;
    const msg = conta ? mensagemDeUmaConta(parcelas[0], conta, { cliente: cli.nome, ...quem }) : mensagemLembreteCliente({ parcelas, formatar: formatarMoeda, ...quem });
    const url = p.canal === "whatsapp" ? whatsappLink(cli.whatsapp, msg)
      : `mailto:${cli.email}?subject=${encodeURIComponent(parcelas.length === 1 ? `Pendência financeira — ${parcelas[0].numero}` : "Pendências financeiras")}&body=${encodeURIComponent(msg)}`;
    if (!enviar && !a.linkValido(url)) { ficou("A mensagem não coube no link. O envio é em Análise de inadimplentes."); continue; }
    try {
      const r = await a.registrar({ clienteId: p.clienteId, contas: parcelas.map((x) => x.id), canal: p.canal, ...(enviar && { enviar: true }) });
      if (!r.ok) { ficou(await a.erroDa(r)); continue; }
      if (enviar) {
        const para = ((await r.json().catch(() => null)) as { para?: string } | null)?.para ?? p.para;
        enviados.push(para);
        linhas.push(`${p.nome}: ${formatarMoeda(p.valor)}, e-mail enviado para ${para}`);
        continue;
      }
      abertos++;
      const por = p.canal === "whatsapp" ? "WhatsApp" : "e-mail";
      linhas.push(`${p.nome}: ${formatarMoeda(p.valor)}, ${por} ${p.para}, falta enviar`);
      mensagens.push({ rotulo: `${p.canal === "whatsapp" ? "Abrir o WhatsApp" : "Abrir o e-mail"}${pedidos.length > 1 ? `: ${p.nome}` : ""}`, url });
    } catch (e) {
      // Pode ter saído: o cartão não pode ser confirmado de novo
      console.error("[frivo-ia] lembrete de cobrança falhou no meio:", e);
      incertos++;
      linhas.push(`${p.nome}: sem resposta do envio. Confira o histórico de cobranças antes de repetir.`);
    }
  }
  if (!enviados.length && !abertos && !incertos) return { ok: false, erro: pedidos.length === 1 ? erros[0] : `Nenhum lembrete saiu. ${linhas.slice(0, 3).join(" ")}`, status: 409 };

  const um = pedidos.length === 1;
  const texto = [
    enviados.length ? (um ? `Lembrete enviado para ${enviados[0]}.` : `${enviados.length === 1 ? "1 e-mail enviado" : `${enviados.length} e-mails enviados`}.`) : "",
    abertos ? (um ? "Lembrete registrado nas contas. A mensagem sai quando for enviada." : `${abertos === 1 ? "1 mensagem pronta" : `${abertos} mensagens prontas`}: cada uma sai quando for enviada.`) : "",
    erros.length ? `${erros.length === 1 ? "1 não saiu" : `${erros.length} não saíram`}.` : "",
    incertos ? "Envio sem resposta: confira o histórico de cobranças antes de repetir." : "",
  ].filter(Boolean).join(" ");
  // Com várias mensagens por abrir, só os links delas: as contas de cada cliente já têm link no cartão
  const feito: FeitoIA = !um && mensagens.length ? { texto, linhas, mensagens }
    : { texto, href: URL_INADIMPLENTES, ...(!um && { linhas }), ...(mensagens[0] && { abrir: mensagens[0] }) };
  return { ok: true, feito, registro: pedidos.map((p) => p.clienteId).join(",").slice(0, 200) };
}
