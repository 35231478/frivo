/**
 * O limite de tentativas dos links públicos (orçamento, fatura, relatório, obra, cotação, pedido de compra, PMOC, QR,
 * boleto), como nos links da admissão e da documentação. Só LINK QUE NÃO EXISTE conta, por IP: quem tem o link bom, ou um
 * vencido, abre quantas vezes precisar. Passou do limite, a resposta sai antes de procurar o documento, igual para link
 * bom e ruim. Um limite só para todas as portas: trocar de porta não recomeça a conta.
 */
import { cache, type ReactNode } from "react";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import type { Metadata } from "next";
import { LinkIndisponivel } from "@/components/public/link-indisponivel";
import { paginaIndisponivel } from "@/lib/publico/indisponivel";
import { conferirBloqueio, ipDaRequisicao, registrarTentativa } from "@/lib/acesso/limite";

const TIPO = "LINK_PUBLICO";
export const textoMuitasTentativas = (min: number) => `Muitas tentativas. Tente de novo em ${min} min.`;

async function espera(ip: string | null): Promise<number | null> {
  if (!ip) return null;
  const b = await conferirBloqueio(TIPO, { ip });
  return b.bloqueado ? b.minutos : null;
}

/** O IP de quem abre a página. Fora de uma requisição (rotina, teste) não há o que limitar */
async function ipDaPagina(): Promise<string | null> {
  try { return ipDaRequisicao(await headers()); } catch { return null; }
}

/** Em quantos minutos tentar de novo; null = pode abrir. Uma consulta por página (o título e o corpo usam a mesma) */
export const esperaDoLink = cache(async () => espera(await ipDaPagina()));

/** O título da página enquanto o limite vale: nada do documento, exista ele ou não. null = o título de sempre */
export const tituloDoLimite = async (): Promise<Metadata | null> => ((await esperaDoLink()) ? { title: { absolute: "Muitas tentativas" } } : null);

/** O erro do `notFound()` do Next */
const ehNaoEncontrado = (e: unknown) => String((e as { digest?: unknown } | null)?.digest ?? "").endsWith(";404");

/** A página de um link público: `export default paginaDoLink(Pagina)` */
export function paginaDoLink<P>(Pagina: (props: P) => Promise<ReactNode>) {
  return async function PaginaDoLink(props: P): Promise<ReactNode> {
    const min = await esperaDoLink();
    if (min) return <LinkIndisponivel aguardeMin={min} />;
    try { return await Pagina(props); }
    catch (e) {
      if (ehNaoEncontrado(e)) await registrarTentativa(TIPO, { ip: await ipDaPagina() });
      throw e;
    }
  };
}

/**
 * A rota de um link público: `export const POST = rotaDoLink(responder)`. O 404 conta; `soConfere` é para a imagem e o
 * arquivo DENTRO de um documento (uma foto que falta não é tentativa) e para a tela que se atualiza sozinha.
 */
export function rotaDoLink<R extends Request, C>(responder: (req: R, ctx: C) => Promise<Response>, { soConfere = false } = {}) {
  return async function rota(req: R, ctx: C): Promise<Response> {
    const ip = ipDaRequisicao(req?.headers);
    const min = await espera(ip);
    if (min && req.headers.get("accept")?.includes("text/html")) return paginaIndisponivel("Muitas tentativas", `Tente de novo em ${min} min.`, 429);
    if (min) return NextResponse.json({ erro: textoMuitasTentativas(min) }, { status: 429, headers: { "Cache-Control": "private, no-store", "Retry-After": String(min * 60) } });
    const r = await responder(req, ctx);
    if (!soConfere && r.status === 404) await registrarTentativa(TIPO, { ip });
    return r;
  };
}
