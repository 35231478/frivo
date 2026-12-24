/**
 * NF-e de produto › Ações › Enviar NF-e ao contador: as notas do período da tela (emitidas e canceladas), com o XML, o
 * DANFE e o XML do cancelamento, num ZIP por e-mail para cada contador com acesso. O pacote do mês (Configurações ›
 * Contador) não muda. Nada sai sem a pessoa confirmar o período, a quantidade e quem recebe.
 *
 * Faltou um arquivo, não envia: o contador não recebe um pacote incompleto sem saber.
 */
import { prisma } from "@/lib/prisma";
import { emailConfigAtiva, enviarEmail } from "@/lib/email";
import { listarContadores } from "@/lib/contador/acessos-server";
import { LIMITE_ANEXO_BYTES, MSG_SEM_EMAIL, tamanhoLegivel } from "@/lib/contador/pacote";
import { ErroPacote } from "@/lib/contador/pacote-server";
import type { ParamsUrl } from "@/lib/listagem";
import { arquivoNfe } from "@/lib/nfe/arquivos-nfe-server";
import type { TipoArquivoNfe } from "@/lib/nfe/arquivos-nfe";
import { lerFiltrosNfe } from "@/lib/nfe/central-nfe-server";
import { ErroNfe } from "@/lib/nfe/erro-nfe";
import { rotuloSerieNf } from "@/lib/nfe/nota-nfe";
import { wherePeriodo } from "@/lib/nfse/central";
import { montarZip, type ArquivoZip } from "@/lib/zip";

/** Notas por envio: cada uma baixa dois ou três arquivos do PlugNotas na hora */
export const MAXIMO_NOTAS_CONTADOR = 100;
const JUNTOS = 8;

async function notasDoPeriodo(empresaId: string, sp: ParamsUrl, agora: Date) {
  const { periodo } = lerFiltrosNfe(sp, agora);
  const notas = await prisma.notaFiscalProduto.findMany({
    where: { empresaId, status: { in: ["CONCLUIDO", "CANCELADO"] }, plugnotasId: { not: null }, AND: [wherePeriodo(periodo)] },
    select: { id: true, status: true, serie: true, numero: true, ambiente: true }, orderBy: [{ serie: "asc" }, { numero: "asc" }], take: MAXIMO_NOTAS_CONTADOR + 1,
  });
  return { notas, periodo: periodo.rotulo };
}

/** O que a confirmação mostra, e o que impede */
export async function resumoParaContador(empresaId: string, sp: ParamsUrl, agora = new Date()) {
  const [{ notas, periodo }, contadores, temEmail] = await Promise.all([notasDoPeriodo(empresaId, sp, agora), listarContadores(empresaId), emailConfigAtiva(empresaId)]);
  const canceladas = notas.filter((n) => n.status === "CANCELADO").length;
  const impede = !notas.length ? "Nenhuma NF-e emitida ou cancelada no período."
    : notas.length > MAXIMO_NOTAS_CONTADOR ? `São mais de ${MAXIMO_NOTAS_CONTADOR} notas. Escolha um período menor.`
      : !contadores.length ? "Nenhum contador com acesso. Convide em Configurações › Contador." : !temEmail ? MSG_SEM_EMAIL : null;
  return {
    periodo, emitidas: notas.length - canceladas, canceladas, homologacao: notas.some((n) => n.ambiente !== "PRODUCAO"),
    destinatarios: contadores.map((c) => ({ nome: c.nome, email: c.email })), impede,
  };
}
export type ResumoContadorNfe = Awaited<ReturnType<typeof resumoParaContador>>;

async function baixar(empresaId: string, notas: Awaited<ReturnType<typeof notasDoPeriodo>>["notas"]) {
  const pedidos = notas.flatMap((n) => (["xml", "pdf", ...(n.status === "CANCELADO" ? ["cancelamento-xml"] : [])] as TipoArquivoNfe[]).map((tipo) => ({ n, tipo })));
  const arquivos: ArquivoZip[] = [];
  const faltam = new Set<string>();
  for (let i = 0; i < pedidos.length; i += JUNTOS) {
    await Promise.all(pedidos.slice(i, i + JUNTOS).map(async ({ n, tipo }) => {
      try {
        const a = await arquivoNfe(empresaId, n.id, tipo);
        arquivos.push({ nome: `${n.status === "CANCELADO" ? "canceladas" : "emitidas"}/${a.nome}`, bytes: new Uint8Array(a.bytes) });
      } catch (e) {
        if (!(e instanceof ErroNfe)) throw e;
        faltam.add(rotuloSerieNf(n.serie, n.numero));
      }
    }));
  }
  return { arquivos: arquivos.sort((a, b) => (a.nome < b.nome ? -1 : 1)), faltam: [...faltam] };
}

export async function enviarNfeAoContador(empresaId: string, sp: ParamsUrl, agora = new Date()) {
  const r = await resumoParaContador(empresaId, sp, agora);
  if (r.impede) throw new ErroPacote(r.impede, 409);
  const { notas, periodo } = await notasDoPeriodo(empresaId, sp, agora);
  const { arquivos, faltam } = await baixar(empresaId, notas);
  if (faltam.length) throw new ErroPacote(`Não foi possível baixar os arquivos de ${faltam.slice(0, 5).join(", ")}${faltam.length > 5 ? ` e mais ${faltam.length - 5}` : ""}. Nada foi enviado. Tente de novo.`, 502);
  const zip = montarZip(arquivos, agora);
  if (zip.length > LIMITE_ANEXO_BYTES) throw new ErroPacote(`O arquivo ficou com ${tamanhoLegivel(zip.length)}, acima do que vai por e-mail. Escolha um período menor.`, 413);

  const contagem = [r.emitidas ? `${r.emitidas} ${r.emitidas === 1 ? "emitida" : "emitidas"}` : "", r.canceladas ? `${r.canceladas} ${r.canceladas === 1 ? "cancelada" : "canceladas"}` : ""].filter(Boolean).join(" e ");
  const mensagem = `<p>${contagem}. O arquivo segue em anexo (${tamanhoLegivel(zip.length)}).</p>${r.homologacao ? "<p>São notas de homologação, sem valor fiscal.</p>" : ""}`;
  const nome = `nfe-${periodo.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "periodo"}.zip`;
  const enviados: string[] = [];
  const falhas: string[] = [];
  for (const c of r.destinatarios) {
    const e = await enviarEmail(empresaId, {
      tipo: "NFE_CONTADOR", para: c.email, variaveis: { usuario_nome: c.nome, mes_referencia: periodo, mensagem_pacote: mensagem },
      referenciaTipo: "NFE_CONTADOR", anexos: [{ nome, conteudo: zip }],
    });
    if (e.ok) enviados.push(c.email); else falhas.push(`${c.email}: ${e.erro ?? "não enviado"}`);
  }
  if (!enviados.length) throw new ErroPacote(`O e-mail não saiu. ${falhas[0] ?? ""}`.trim(), 502);
  return { enviados, falhas, notas: notas.length };
}
