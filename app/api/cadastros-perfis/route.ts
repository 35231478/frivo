import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { podePerfilFornecedor } from "@/lib/clientes/perfis";
import { desfazerTroca, trocarPerfil, type Desfazer, type ResultadoTroca } from "@/lib/clientes/perfis-server";

/**
 * Tela única Clientes e fornecedores (22/12): marca ou desmarca a etiqueta Cliente ou Fornecedor de uma linha ou de
 * vários cadastros (em lote), e o Desfazer. Tudo numa transação, só na empresa da sessão, com a permissão de cada
 * etiqueta conferida por cadastro (lib/clientes/perfis-server). Tirar uma etiqueta com conta em aberto sem
 * `confirmar` não grava nada: volta 409 com os avisos para a tela perguntar.
 */
const MAX = 500;
const alvo = z.object({ tipo: z.enum(["cliente", "fornecedor"]), id: z.string().min(1).max(64) });
const troca = z.object({
  itens: z.array(alvo).min(1).max(MAX),
  perfil: z.enum(["cliente", "fornecedor"]),
  marcar: z.boolean(),
  confirmar: z.boolean().optional(),
});
const desfazer = z.object({
  desfazer: z.array(z.discriminatedUnion("op", [
    z.object({ op: z.literal("perfil-cliente"), clienteId: z.string().min(1).max(64), valor: z.boolean() }),
    z.object({ op: z.literal("perfil-fornecedor"), fornecedorId: z.string().min(1).max(64), valor: z.boolean() }),
    z.object({ op: z.literal("desligar"), fornecedorId: z.string().min(1).max(64) }),
  ])).min(1).max(MAX),
});

class ComAviso extends Error { constructor(readonly avisos: { nome: string; aviso: string }[]) { super("aviso"); } }

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user;
  const p = (m: string, a: Parameters<typeof pode>[2]) => pode(u.permissoes, m, a, u.role);
  const permite = { clienteEditar: p("clientes", "editar"), clienteCriar: p("clientes", "criar"), fornecedor: podePerfilFornecedor(p) };
  if (!permite.clienteEditar && !permite.clienteCriar && !permite.fornecedor) return NextResponse.json({ erro: "Sem permissão para mudar etiquetas. Fale com o administrador." }, { status: 403 });
  const quem = { empresaId: u.empresaId, usuarioId: u.id, usuarioNome: u.name };
  const corpo = await req.json().catch(() => null);

  const d = desfazer.safeParse(corpo);
  if (d.success) {
    // Desfazer: as mesmas permissões da troca (uma etiqueta Cliente pede Clientes; Fornecedor, quem grava fornecedores)
    const negado = d.data.desfazer.some((x) => (x.op === "perfil-cliente" ? !permite.clienteEditar : !permite.fornecedor));
    if (negado) return NextResponse.json({ erro: "Sem permissão para desfazer esta troca. Fale com o administrador." }, { status: 403 });
    const n = await prisma.$transaction(async (tx) => {
      let feitos = 0;
      for (const x of d.data.desfazer as Desfazer[]) if (await desfazerTroca(tx, quem, x)) feitos++;
      return feitos;
    });
    return NextResponse.json({ desfeitos: n });
  }

  const t = troca.safeParse(corpo);
  if (!t.success) return NextResponse.json({ erro: "Dados inválidos. Atualize a página e tente de novo." }, { status: 400 });
  const { itens, perfil, marcar, confirmar } = t.data;
  try {
    const resultados = await prisma.$transaction(async (tx) => {
      const rs: ResultadoTroca[] = [];
      for (const it of itens) rs.push(await trocarPerfil(tx, quem, it, perfil, marcar, permite, !!confirmar));
      const avisos = rs.flatMap((r) => (r.status === "aviso" ? [{ nome: r.nome, aviso: r.aviso }] : []));
      // Algum pede confirmação: nada é gravado (desfaz a transação) e a tela pergunta
      if (avisos.length) throw new ComAviso(avisos);
      return rs;
    }, { timeout: 30_000 });
    return NextResponse.json({
      feitos: resultados.filter((r) => r.status === "feito").length,
      desfazer: resultados.flatMap((r) => (r.status === "feito" ? [r.desfazer] : [])),
      recusados: resultados.flatMap((r) => (r.status === "recusado" ? [{ nome: r.nome, motivo: r.motivo }] : [])),
    });
  } catch (e) {
    if (e instanceof ComAviso) return NextResponse.json({ precisaConfirmar: true, avisos: e.avisos }, { status: 409 });
    throw e;
  }
}
