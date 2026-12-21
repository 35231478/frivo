import { NextRequest, NextResponse } from "next/server";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { importarExtrato } from "@/lib/financeiro/conciliacao-server";
import { MAX_BYTES_OFX, MSG_OFX } from "@/lib/financeiro/ofx";

/**
 * POST — Importar extrato (.OFX) numa conta da empresa (docs/fluxo-extrato/proposta.md, Parte 7). Formulário com
 * `contaId` e `arquivo`. Pede Financeiro › Fluxo de caixa e Conciliar extrato. Devolve quantas linhas entraram e
 * quantas a conta já tinha.
 */
export async function POST(req: NextRequest) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const form = await req.formData().catch(() => null);
  const contaId = form?.get("contaId");
  const arquivo = form?.get("arquivo");
  if (typeof contaId !== "string" || !contaId) return NextResponse.json({ erro: "Escolha a conta." }, { status: 400 });
  if (!arquivo || typeof arquivo === "string") return NextResponse.json({ erro: "Escolha o arquivo OFX." }, { status: 400 });
  if (arquivo.size > MAX_BYTES_OFX) return NextResponse.json({ erro: MSG_OFX.grande }, { status: 400 });
  const u = g.session.user!;
  const r = await importarExtrato({ empresaId: u.empresaId, contaId, usuarioId: u.id ?? null, arquivoNome: arquivo.name, bytes: new Uint8Array(await arquivo.arrayBuffer()) });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ novos: r.novos, repetidos: r.repetidos, inicio: r.inicio, fim: r.fim }, { status: 201 });
}
