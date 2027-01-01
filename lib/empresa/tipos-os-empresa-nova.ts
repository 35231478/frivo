import { corDado } from "@/lib/ui/tokens";
import { TIPOS_OS_PADRAO, type TipoOsPadrao } from "@/lib/empresa/padroes";

/**
 * Só na EMPRESA NOVA: a limpeza, que não cabia em nenhum dos seis tipos padrão. Fica fora de "Usar modelos sugeridos" e
 * do completar, para a empresa que já existe não ganhar tipo nenhum. Conclui sem equipamento; o que ficar sem atender, o
 * Concluir avisa.
 */
export const TIPO_OS_HIGIENIZACAO: TipoOsPadrao = {
  nome: "Higienização", descricao: "Limpeza completa dos equipamentos", cor: corDado.cinza, exigeEquipamento: false, pedirOrcamento: false, avisarNaoAtendidos: true,
};
export const TIPOS_OS_EMPRESA_NOVA: readonly TipoOsPadrao[] = [...TIPOS_OS_PADRAO, TIPO_OS_HIGIENIZACAO];
