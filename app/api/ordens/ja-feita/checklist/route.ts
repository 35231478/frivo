import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { contarComIA } from "@/lib/ia/contar-server";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { FALA_MAX } from "@/lib/os/ja-feita/leitura";
import { contextoAntesDaOs, umPorEquipamento } from "@/lib/os/ja-feita/checklist-server";
import { SEM_CACHE, anotarUso, portaDaLeitura } from "@/lib/os/ja-feita/guarda";

export const maxDuration = 60;

const id = z.string().min(1).max(100);
const corpoSchema = z.object({ clienteId: id, tipoOsId: id, equipamentoIds: z.array(id).min(1).max(50), fala: z.string().trim().max(FALA_MAX) }).strict();

/** O checklist de cada equipamento do cartão, com o que a fala responde (a leitura do Contar o que foi feito). Só lê */
export async function POST(req: NextRequest) {
  const porta = await portaDaLeitura();
  if ("resposta" in porta) return porta.resposta;
  const { ctx, comModelo } = porta;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { fala, tipoOsId, equipamentoIds } = corpo.data, inicio = Date.now();
  const contexto = await contextoAntesDaOs(ctx.empresaId, { clienteId: clienteDaEscolha(corpo.data.clienteId), tipoOsId, equipamentoIds });
  if (!fala || !contexto.equipamentos.length) return NextResponse.json({ equipamentos: umPorEquipamento(contexto, { equipamentos: [], semEquipamento: [], origem: "regra" }), semEquipamento: [] }, { headers: SEM_CACHE });
  const { resultado, uso, erro } = await contarComIA(fala, contexto, { comModelo });
  await anotarUso(ctx, "checklist", fala, inicio, uso, erro);
  return NextResponse.json({ equipamentos: umPorEquipamento(contexto, resultado), semEquipamento: resultado.semEquipamento.map((p) => p.trecho) }, { headers: SEM_CACHE });
}
