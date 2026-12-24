import { NextRequest, NextResponse } from "next/server";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { poderesDeLancar } from "@/lib/financeiro/conciliacao-permissao";
import { importarExtrato } from "@/lib/financeiro/conciliacao-server";
import { conciliarSozinho } from "@/lib/financeiro/conciliacao-automatica-server";
import { recusaVirarFolha, semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { comLoteDePush } from "@/lib/push/eventos";
import { MAX_BYTES_OFX, MSG_OFX } from "@/lib/financeiro/ofx";

/** A importação espera a conciliação automática (até 40 s; o resto fica pendente) */
export const maxDuration = 60;

/**
 * POST — Importar extrato (.OFX) numa conta da empresa (docs/fluxo-extrato/proposta.md, Parte 7). Formulário com
 * `contaId` e `arquivo`. Pede Financeiro › Fluxo de caixa e Conciliar extrato. Devolve quantas linhas entraram, quantas
 * a conta já tinha, quantas repetidas foram para os arquivados e, com a conciliação automática ligada, quantas já
 * entraram conciliadas (`conciliados`; `importacaoId` é o que o Desfazer usa).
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
  // O extrato já entrou: se a conciliação automática falhar, as linhas ficam pendentes, como sempre
  // A Confirmação de pagamento das contas quitadas sai depois da resposta, um e-mail por cliente
  const conciliados = r.novos ? await comLoteDePush(() => conciliarSozinho({
    empresaId: u.empresaId, usuarioId: u.id ?? null, importacaoId: r.importacaoId, semFolha: semFolhaPara(u), ...poderesDeLancar(u),
    recusaCategoria: async (categoriaId) => !!(await recusaVirarFolha(u, { categoriaId })),
  })).catch((e) => { console.error("[conciliacao] automática", e); return 0; }) : 0;
  return NextResponse.json({ importacaoId: r.importacaoId, novos: r.novos, repetidos: r.repetidos, arquivados: r.arquivados, conciliados, inicio: r.inicio, fim: r.fim }, { status: 201 });
}
