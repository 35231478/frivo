import { prisma } from "@/lib/prisma";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { descricaoParaApp } from "@/lib/tecnico/cartao";
import { tecnicoDoUsuario } from "@/lib/tecnico/escopo";
import { ehTecnico, type ContextoIA } from "@/lib/ia/base";

/**
 * O que a Frivo IA mostra a quem está no app de campo é o que o app mostra (lib/tecnico/cartao › aplicarPrivacidade):
 *  - telefone, e-mail e CPF/CNPJ do cliente nunca saem, nem o rodapé do chamado do QR Code com os dados de quem pediu;
 *  - com "Exibir dados do cliente" desligado, também não saem o nome, o local e o endereço.
 * É a última passagem de TODO resultado (executarFerramenta): a ferramenta nova já nasce coberta.
 */

const CONTATO = new Set(["telefone", "celular", "email", "documento", "documentoCliente", "cpfCnpj"]);
const LOCAL = new Set(["cliente", "local", "endereco", "unidade", "lugar", "locais"]);
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Pura: `nomes` = os nomes de cliente e de local a esconder (null = os dados do cliente aparecem no app) */
export function resultadoParaApp(dados: unknown, nomes: string[] | null): unknown {
  const texto = nomes && JSON.stringify(dados ?? null);
  const presentes = nomes?.filter((n) => n.trim().length > 2 && texto!.includes(JSON.stringify(n).slice(1, -1))).sort((a, b) => b.length - a.length) ?? [];
  const re = presentes.length ? new RegExp(`(?<![\\p{L}\\d])(?:${presentes.map(escapar).join("|")})(?![\\p{L}\\d])`, "gu") : null;
  const config = { exibirDadosCliente: !nomes, exibirContatosCliente: false };
  const andar = (v: unknown): unknown => {
    if (typeof v === "string") { const s = descricaoParaApp(v, config); return re ? s.replace(re, "Cliente") : s; }
    if (Array.isArray(v)) return v.map(andar);
    if (!v || typeof v !== "object") return v;
    return Object.fromEntries(Object.entries(v).filter(([k]) => !CONTATO.has(k) && !(nomes && LOCAL.has(k))).map(([k, x]) => [k, andar(x)]));
  };
  return andar(dados);
}

/** Os nomes que o app não mostra nesta empresa (null = mostra) */
async function nomesEscondidos(empresaId: string): Promise<string[] | null> {
  if ((await carregarConfigApp(empresaId)).exibirDadosCliente) return null;
  const [clientes, unidades] = await Promise.all([
    prisma.cliente.findMany({ where: { empresaId }, select: { nome: true, nomeFantasia: true } }),
    prisma.unidade.findMany({ where: { empresaId }, select: { nome: true } }),
  ]);
  return [...new Set([...clientes.flatMap((c) => [c.nome, c.nomeFantasia]), ...unidades.map((u) => u.nome)].filter((n): n is string => !!n))];
}

export async function paraQuemPergunta(dados: unknown, ctx: ContextoIA): Promise<unknown> {
  return ehTecnico(ctx) ? resultadoParaApp(dados, await nomesEscondidos(ctx.empresaId)) : dados;
}

/** O contexto com o colaborador do login: quem montou sem informar não abre a empresa toda nem fica sem as próprias OS */
export async function comTecnico(ctx: ContextoIA): Promise<ContextoIA> {
  if (ctx.tecnicoId !== undefined || !ehTecnico(ctx)) return ctx;
  const u = await prisma.usuario.findFirst({ where: { id: ctx.usuarioId, empresaId: ctx.empresaId }, select: { email: true } });
  return { ...ctx, tecnicoId: (u && (await tecnicoDoUsuario(ctx.empresaId, u.email))?.id) ?? null };
}
