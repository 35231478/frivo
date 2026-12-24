/**
 * O relatório do montador pronto para a tela, o Exportar e o Agendador: os registros da fonte, as pílulas, a receita do
 * endereço e o quadro. Um caminho só: o arquivo tem os números da tela.
 */
import { hojeBR } from "@/lib/periodo";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { camposDaFonte, CAMPOS_DE_CUSTO, juntarCaixa } from "@/lib/relatorios/fontes";
import { registrosDaFonte, type QuemPede } from "@/lib/relatorios/fontes-server";
import { baseDaUrl, ROTULO_BASE, type ModeloRelatorio } from "@/lib/relatorios/modelos";
import {
  ajustarReceita, chaveDoGrupo, ehGrupo, filtrar, filtrosEmTexto, marcadosDaUrl, montarQuadro, receitaDaUrl, tabelaDoQuadro,
} from "@/lib/relatorios/montador";
import type { RelatorioTabela } from "@/lib/relatorios/tabela";

export async function relatorioMontado(empresaId: string, modelo: ModeloRelatorio, sp: Record<string, string | undefined>, quem: QuemPede, agora: Date = new Date()) {
  const base = baseDaUrl(sp.base);
  const campos = camposDaFonte(modelo.fonte, usuarioVeCustoDeCompra(quem));
  const receita = ajustarReceita(campos, receitaDaUrl(sp, modelo.receita), modelo.receita);
  const f = await registrosDaFonte(modelo.fonte, { empresaId, sp, quem, agora, base, periodoPadrao: modelo.periodo });
  // O recorte do próprio relatório (só serviços, só produtos) não vira pílula
  const fixos = Object.entries(modelo.fixos ?? {});
  const doModelo = fixos.length ? f.registros.filter((r) => fixos.every(([campo, valores]) => { const c = campos.find((x) => x.id === campo); return ehGrupo(c) && valores.includes(chaveDoGrupo(r, c)); })) : f.registros;
  const { registros: passam, filtros } = filtrar(campos.filter((c) => !modelo.fixos?.[c.id]), doModelo, marcadosDaUrl(sp));
  const registros = modelo.fonte === "caixa" ? juntarCaixa(passam, receita) : passam;
  const mostraCusto = receita.colunas.some((c) => CAMPOS_DE_CUSTO.includes(c));
  return {
    modelo, base, campos, receita, periodo: f.periodo, filtros, quadro: montarQuadro(campos, registros, receita),
    avisos: [...f.avisos, ...(mostraCusto && f.semCusto ? [`${f.semCusto} ${f.semCusto === 1 ? "produto sem custo" : "produtos sem custo"} no estoque: fora do custo total.`] : [])],
    hoje: hojeBR(agora),
  };
}
export type RelatorioMontado = Awaited<ReturnType<typeof relatorioMontado>>;

export function arquivoMontado(nome: string, dias: { de: string | null; ate: string | null } | null | undefined, mes?: string | null): string {
  const base = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (mes) return `${base}-${mes}`;
  if (!dias?.de || !dias.ate) return base;
  return dias.de.endsWith("-01-01") && dias.ate === `${dias.de.slice(0, 4)}-12-31` ? `${base}-${dias.de.slice(0, 4)}` : `${base}-${dias.de}-a-${dias.ate}`;
}
/** `nome`: o do relatório personalizado, no título e no arquivo */
export function tabelaDoMontado(r: RelatorioMontado, nome: string = r.modelo.nome): RelatorioTabela {
  const rotulo = r.modelo.fonte === "lancamentos" ? ROTULO_BASE[r.base] : r.modelo.rotuloPeriodo ?? "Competência";
  return tabelaDoQuadro(r.quadro, {
    titulo: nome, filtros: [`${rotulo}: ${r.periodo.rotulo}`, ...filtrosEmTexto(r.filtros), ...r.avisos],
    arquivo: arquivoMontado(nome, r.periodo.dias, r.periodo.mes),
  });
}
