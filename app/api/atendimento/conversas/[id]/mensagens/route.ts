import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirAtendimento } from "@/lib/whatsapp/rota-atendimento";
import { responder } from "@/lib/whatsapp/atendimento-server";
import { LIMITE_TEXTO, type Conteudo } from "@/lib/whatsapp/enviar-server";
import { LIMITE_ANEXO_TELA_BYTES } from "@/lib/whatsapp/midia";
import { envioModeloSchema } from "@/lib/whatsapp/modelos";
import { conteudoDoModelo } from "@/lib/whatsapp/modelos-server";

const STATUS: Record<string, number> = { NAO_ENCONTRADA: 404, DESCONECTADA: 409, JANELA_FECHADA: 409, INVALIDO: 400, META: 502 };

const texto = z.object({
  texto: z.string().min(1).max(LIMITE_TEXTO),
  respostaAWamid: z.string().max(200).nullable().optional(),
});

/**
 * Responder pela tela de Atendimento: texto (JSON), um MODELO (JSON { modeloId, variaveis }: o único que sai com a
 * janela de 24 h fechada) ou um anexo (multipart: "arquivo", "legenda"). Passa pelas regras de quem responde (dono / sem
 * dono → vira dono) e pelo envio único (janela de 24 h conferida no servidor).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  const { id } = await params;

  let conteudo: Conteudo;
  let respostaAWamid: string | null = null;
  if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const arquivo = form?.get("arquivo");
    if (!(arquivo instanceof File) || arquivo.size === 0) return NextResponse.json({ erro: "Escolha o arquivo." }, { status: 400 });
    if (arquivo.size > LIMITE_ANEXO_TELA_BYTES) {
      return NextResponse.json({ erro: `O anexo passa de ${LIMITE_ANEXO_TELA_BYTES / 1024 / 1024} MB. Mande um arquivo menor.` }, { status: 413 });
    }
    const legenda = String(form?.get("legenda") ?? "").slice(0, 1024);
    conteudo = { tipo: "midia", bytes: new Uint8Array(await arquivo.arrayBuffer()), mime: arquivo.type, nome: arquivo.name, legenda };
    respostaAWamid = (String(form?.get("respostaAWamid") ?? "") || null)?.slice(0, 200) ?? null;
  } else {
    const json = await req.json().catch(() => null);
    if (json && typeof json === "object" && "modeloId" in json) {
      const pedido = envioModeloSchema.safeParse(json);
      if (!pedido.success) return NextResponse.json({ erro: "Escolha o modelo." }, { status: 400 });
      const m = await conteudoDoModelo(g.empresaId, pedido.data.modeloId, pedido.data.variaveis);
      if (!m.ok) return NextResponse.json({ erro: m.erro }, { status: m.status });
      conteudo = m.conteudo;
    } else {
      const corpo = texto.safeParse(json);
      if (!corpo.success) return NextResponse.json({ erro: "Escreva a mensagem." }, { status: 400 });
      conteudo = { tipo: "texto", texto: corpo.data.texto };
      respostaAWamid = corpo.data.respostaAWamid ?? null;
    }
  }

  const r = await responder(g.empresaId, g.papel, id, conteudo, g.nome, respostaAWamid);
  if (r.ok) return NextResponse.json({ ok: true, mensagemId: r.mensagemId });
  const status = "status" in r ? r.status : STATUS[r.codigo] ?? 400;
  return NextResponse.json({ erro: r.erro, codigo: r.codigo, mensagemId: "mensagemId" in r ? r.mensagemId : undefined }, { status });
}
