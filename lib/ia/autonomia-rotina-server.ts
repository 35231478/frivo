/**
 * Frivo IA, Fase 6: a ROTINA do nível 3 ("Fazer e avisar"). Hoje só um tipo chega ao 3: gerar as OS do PMOC, pelo
 * mesmo "criar" que roda ao salvar o cronograma (só cria o que falta; nunca muda data nem cancela). Para cada empresa
 * com o tipo no nível 3:
 *  - os módulos Frivo IA e PMOC têm de estar ligados;
 *  - roda em nome de quem pôs o nível 3, que tem de continuar ativo na empresa e com "PMOC › Editar";
 *  - o que fez fica em ia_uso (origem "ia_automatica"), e aparece em Sua semana como feito pela rotina.
 * Dinheiro, nota, boleto e mensagem ao cliente nunca passam por aqui (o teto deles é 2, no código e no banco).
 */
import { acertoNaRotina, falhaNaRotina } from "@/lib/rotinas/servidor";
import { enquantoDerTempo, ficouParaDepois, temTempo } from "@/lib/rotinas/tempo";
import { prisma } from "@/lib/prisma";
import { pode, permissoesDoUsuario } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { soEmUso } from "@/lib/rotinas/servidor";
import { empresasNoNivel } from "@/lib/ia/autonomia-server";
import { carregarCronograma, executarCronograma } from "@/lib/pmoc-cronograma-server";
import { planejarCronograma } from "@/lib/pmoc-cronograma";
import { chaveDiaBR } from "@/lib/fuso";

export const ORIGEM_AUTOMATICA = "ia_automatica";
/** O id do módulo (o mesmo de lib/ia/ferramentas › MODULO_IA, sem importar o registro das ferramentas) */
const MODULO_IA = "frivoIa";

export interface ResumoRotinaIA { empresas: number; criadas: number; puladas: { empresaId: string; motivo: string }[] }

export async function rodarAutonomiaNivel3(agora = new Date()): Promise<ResumoRotinaIA> {
  const resumo: ResumoRotinaIA = { empresas: 0, criadas: 0, puladas: [] };
  const noNivel = await empresasNoNivel("gerar_os_pmoc", 3);
  const ativas = new Set(await soEmUso(noNivel.map((e) => e.empresaId)));
  for (const { empresaId, atualizadoPor } of noNivel) {
    if (!ativas.has(empresaId)) { resumo.puladas.push({ empresaId, motivo: "empresa inativa ou em somente leitura" }); continue; }
    try {
      if (!(await temModulo(empresaId, MODULO_IA))) { resumo.puladas.push({ empresaId, motivo: "módulo desligado" }); continue; }
      // PMOC desligado em Configurações › Módulos: nada de OS nova do plano
      if (!(await temModulo(empresaId, "pmoc"))) { resumo.puladas.push({ empresaId, motivo: "PMOC desligado" }); continue; }
      if (!temTempo()) { ficouParaDepois(); continue; }
      const u = atualizadoPor ? await prisma.usuario.findFirst({
        where: { id: atualizadoPor, empresaId, ativo: true },
        select: { id: true, role: true, perfilAcesso: { select: { permissoes: true, ativo: true, tipo: true } } },
      }) : null;
      if (!u || !pode(permissoesDoUsuario(u), "pmoc", "editar", u.role)) { resumo.puladas.push({ empresaId, motivo: "quem ligou não pode mais" }); continue; }
      resumo.empresas++;
      const planos = await prisma.pmoc.findMany({
        where: { empresaId, status: "PUBLICADO", dataExpiracao: { gte: new Date(`${chaveDiaBR(agora)}T00:00:00Z`) } },
        select: { id: true, nome: true }, orderBy: { id: "asc" },
      });
      const feitos: string[] = [];
      let criadas = 0;
      const inicio = Date.now();
      for (const p of enquantoDerTempo(planos)) {
        const c = await carregarCronograma(prisma, p.id, empresaId);
        if (!c) continue;
        const plano = planejarCronograma(c.estado, agora);
        if (!plano.criar.length && !plano.incluir.length) continue;
        const r = await executarCronograma(p.id, { empresaId, usuarioId: u.id, podeCancelarOs: false }, "criar", agora);
        if (!r || (!r.criadas.length && !r.incluidos)) continue;
        criadas += r.criadas.length;
        feitos.push(`${p.nome}: ${r.criadas.length}`);
      }
      await acertoNaRotina(empresaId);
      if (!feitos.length) continue;
      resumo.criadas += criadas;
      await prisma.iaUso.create({
        data: {
          empresaId, usuarioId: u.id, modelo: "rotina", origem: ORIGEM_AUTOMATICA, duracaoMs: Date.now() - inicio,
          pergunta: `Feito pela rotina (nível 3): ${criadas === 1 ? "1 OS do PMOC gerada" : `${criadas} OS do PMOC geradas`} · ${feitos.join(" · ")}`.slice(0, 300),
          ferramentas: ["acao:gerar_os_pmoc", "nivel:3"],
        },
      });
    } catch (e) {
      console.error("[frivo-ia] rotina do nível 3 falhou na empresa", empresaId, e);
      resumo.puladas.push({ empresaId, motivo: "erro" });
      await falhaNaRotina(empresaId, e);
    }
  }
  return resumo;
}

/** O que a rotina fez nos últimos 7 dias (Sua semana mostra a linha mais recente) */
export async function ultimoFeitoPelaRotina(empresaId: string, agora = new Date()) {
  return prisma.iaUso.findFirst({
    where: { empresaId, origem: ORIGEM_AUTOMATICA, criadoEm: { gte: new Date(agora.getTime() - 7 * 86_400_000) } },
    orderBy: { criadoEm: "desc" }, select: { pergunta: true, criadoEm: true },
  });
}
