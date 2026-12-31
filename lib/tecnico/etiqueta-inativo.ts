/**
 * A ETIQUETA QR DE UM CADASTRO INATIVO, lida no app (31/12, caso real: o cadastro estava em dobro e a etiqueta colada no
 * aparelho ficou no que o escritório inativou). Módulo PURO (aparelho e testes).
 *
 * O retrato da OS leva as etiquetas dos equipamentos inativos do local, para o aparelho reconhecer a leitura também sem
 * sinal. Quem já pode vincular etiqueta em campo (Equipamentos › Editar ou Criar: lib/tecnico/qr-na-ficha › podeColarQr)
 * passa a etiqueta para um equipamento ATIVO do mesmo local ("passarEtiquetaQr"); quem não pode avisa o escritório
 * ("avisarEtiquetaInativa", nas Pendências). O servidor confere tudo de novo (lib/qrcodes/passar-etiqueta-server).
 */
import { qrConfere } from "@/lib/tecnico/qr-campo";
import type { EquipamentoUnidade, EtiquetaInativa, EtiquetaPassada, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

export const TITULO_INATIVO = "Cadastro inativo";
export const ESCOLHER_ATIVO = "Escolher o equipamento que fica com a etiqueta.";
export const ROTULO_SEM_ETIQUETA = "Sem etiqueta";
export const MSG_ESCRITORIO_AVISADO = "Escritório avisado para corrigir a etiqueta.";
export const MSG_AVISO_GUARDADO = "Aviso guardado no celular. Sobe quando houver sinal.";
export const MSG_PASSAGEM_GUARDADA = "Troca guardada no celular. Sobe quando houver sinal.";
export const textoInativo = (codigo: string) => `A etiqueta ${codigo} está em um cadastro inativo.`;
export const msgPassada = (codigo: string, titulo: string) => `Etiqueta ${codigo} vinculada a ${titulo}.`;
/** Ao cadastrar um equipamento novo em campo: a etiqueta não troca por ali */
export const msgInativoNoCadastro = (titulo: string) => `Etiqueta do cadastro inativo ${titulo}. Salvar sem QR e, na OS, escanear a etiqueta para trocar.`;

type Local = Pick<RetratoAtividade, "equipamentosUnidade" | "etiquetasInativas">;

/** Sem sinal, a etiqueta que acabou de passar neste aparelho já é do equipamento novo */
export function ativoDaPassagem(r: Local, passadas: readonly EtiquetaPassada[] | null | undefined, valorLido: string): EquipamentoUnidade | null {
  const i = r.etiquetasInativas?.find((e) => qrConfere(e.qr, valorLido));
  const p = i && passadas?.find((q) => q.de === i.id);
  return (p && r.equipamentosUnidade.find((u) => u.id === p.para)) ?? null;
}

/** A etiqueta lida é de um equipamento inativo do local (e ainda não passou para outro neste aparelho)? */
export function etiquetaInativaDoQr(r: Local, passadas: readonly EtiquetaPassada[] | null | undefined, valorLido: string): EtiquetaInativa | null {
  return r.etiquetasInativas?.find((e) => qrConfere(e.qr, valorLido) && !passadas?.some((p) => p.de === e.id)) ?? null;
}

/** A etiqueta que o equipamento tem agora, no que o aparelho sabe (a que passou por último vale) */
export function etiquetaAtual(r: Local, passadas: readonly EtiquetaPassada[] | null | undefined, equipamentoId: string): { tokenPublico: string; codigo: string } | null {
  const p = passadas?.filter((q) => q.para === equipamentoId).at(-1);
  return (p && r.etiquetasInativas?.find((i) => i.id === p.de)?.qr) ?? r.equipamentosUnidade.find((u) => u.id === equipamentoId)?.qr ?? null;
}

const chave = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
/** Os equipamentos ativos do mesmo local que podem ficar com a etiqueta: primeiro os da mesma sala (o cadastro em dobro) */
export function ativosParaEtiqueta(r: Local, i: EtiquetaInativa): EquipamentoUnidade[] {
  const lista = r.equipamentosUnidade.filter((e) => e.id !== i.id && (!i.alvos || i.alvos.includes(e.id)));
  const naSala = (e: EquipamentoUnidade) => !!chave(i.ambiente) && chave(e.ambiente) === chave(i.ambiente);
  return [...lista.filter(naSala), ...lista.filter((e) => !naSala(e))];
}

/** A confirmação: a etiqueta que o equipamento já tem é dita antes de trocar */
export function perguntaPassar(i: Pick<EtiquetaInativa, "titulo" | "qr">, titulo: string, atual: string | null): { titulo: string; mensagem: string; confirmarTexto: string } {
  return atual
    ? { titulo: "Trocar a etiqueta", mensagem: `${titulo} já tem a etiqueta ${atual}. Ela sai do equipamento e entra a ${i.qr.codigo}.`, confirmarTexto: "Trocar etiqueta" }
    : { titulo: "Passar a etiqueta", mensagem: `A etiqueta ${i.qr.codigo} sai do cadastro inativo ${i.titulo} e passa para ${titulo}.`, confirmarTexto: "Passar etiqueta" };
}
