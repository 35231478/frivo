import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { FALA_MAX, type LeituraFala } from "@/lib/os/ja-feita/leitura";
import { completarPeloCadastro, equipamentosLidos, lerFala, montarCartao } from "@/lib/os/ja-feita/ler-server";
import { SEM_CACHE, anotarUso, portaDaLeitura } from "@/lib/os/ja-feita/guarda";

export const maxDuration = 60;

const texto = z.string().trim().min(1).max(500);
const dito = z.object({ valor: z.string().max(FALA_MAX), trecho: z.string().max(FALA_MAX) }).strict();
const leituraSchema = z.object({ cliente: dito, local: dito, equipamentos: z.array(dito).max(20), tipo: dito, servico: dito, tecnico: dito, outros: z.array(dito).max(20), equipe: dito, dia: dito, inicio: dito, fim: dito }).partial().strict();
const corpoSchema = z.object({
  fala: z.string().trim().max(FALA_MAX, "Relato longo demais: até 4.000 caracteres."),
  qrs: z.array(texto).max(20).default([]),
  series: z.array(texto).max(20).default([]),
  escolhas: z.object({ cliente: texto, local: texto, equipamentos: texto, tipo: texto, executor: texto }).partial().strict().default({}),
  /** A leitura que esta rota já devolveu: a escolha de uma opção não pede a IA de novo */
  leitura: leituraSchema.optional(),
}).strict();

/**
 * OS do que já foi feito: a fala e os equipamentos lidos viram o cartão que a pessoa confere. Nada é gravado aqui: a OS
 * nasce em POST /api/ordens, com as conferências da tela.
 */
export async function POST(req: NextRequest) {
  const porta = await portaDaLeitura();
  if ("resposta" in porta) return porta.resposta;
  const { ctx, comModelo } = porta;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: corpo.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { fala, qrs, series, escolhas } = corpo.data;
  const inicio = Date.now();
  const ler = async (): Promise<LeituraFala> => {
    if (corpo.data.leitura) return corpo.data.leitura;
    const { leitura, uso, erro } = await lerFala(fala, new Date(), { comModelo });
    if (fala) await anotarUso(ctx, "ler", fala, inicio, uso, erro);
    return uso ? leitura : completarPeloCadastro(leitura, fala, ctx);
  };
  const [leitura, lidos] = await Promise.all([ler(), equipamentosLidos(ctx.empresaId, { qrs, series })]);
  const lido = await montarCartao({ fala, leitura, escolhas, lidos: lidos.equipamentos, avisosDaLeitura: lidos.avisos, soEu: porta.app }, { ...ctx, agora: new Date() });
  return NextResponse.json(lido, { headers: SEM_CACHE });
}
