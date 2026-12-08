/**
 * P-05 (varredura do app, g4-03 a g4-05): o EQUIPAMENTO em campo segue a permissão do perfil. Regras PURAS (página,
 * retrato, fila e testes).
 *
 * A permissão do perfil decide QUEM pode; a configuração da empresa decide SE o app oferece e, na correção, o modo:
 *  - cadastro em campo (cadastrar, a série e a etiqueta lidas, a foto do cadastro): "Permitir cadastrar equipamento em
 *    campo" (configuração) E "Equipamentos › Criar" (perfil). Sem a permissão, o cadastro some do app e o servidor
 *    recusa (403, sem travar o resto da atividade, como as outras recusas do cadastro);
 *  - correção do cadastro: o modo da empresa (com conferência, só sugere, ou não) e "Equipamentos › Editar". Sem a
 *    permissão, "com conferência" vira "só sugere": a sugestão vai para o escritório conferir, nada é gravado direto;
 *  - a unidade externa (ligar e fotografar) continua como estava: a configuração do cadastro em campo e "Editar".
 * Administrador (ADMIN, SUPER_ADMIN) pode tudo (lib/permissoes › pode).
 */
import { pode, type Permissoes } from "@/lib/permissoes";
import type { ModoCorrecao } from "@/lib/equipamento/alteracoes-campo";

export const MSG_CADASTRO_SEM_PERMISSAO = "Sem permissão para cadastrar equipamento (Equipamentos › Criar): fale com o escritório.";

export interface PermissaoEquipamento {
  /** Equipamentos › Criar: cadastra em campo */
  criar: boolean;
  /** Equipamentos › Editar: grava a correção do cadastro (sem ela, só sugere) e liga a unidade externa */
  editar: boolean;
}

/** A permissão efetiva do perfil (administrador pode tudo) */
export function permissaoEquipamento(permissoes: Permissoes | null | undefined, role?: string): PermissaoEquipamento {
  return { criar: pode(permissoes, "equipamentos", "criar", role), editar: pode(permissoes, "equipamentos", "editar", role) };
}

/** O app oferece o cadastro em campo a esta pessoa? A empresa ligou E o perfil tem "Criar" */
export function cadastroEmCampo(config: { cadastrarEquipamento: boolean }, podeCriar: boolean): boolean {
  return config.cadastrarEquipamento && podeCriar;
}

/** O modo da correção para esta pessoa: sem "Editar", "com conferência" vira "só sugere" (desligado continua) */
export function modoCorrecaoEfetivo(modo: ModoCorrecao, podeEditar: boolean): ModoCorrecao {
  return modo === "CONFERENCIA" && !podeEditar ? "SUGERE" : modo;
}

/**
 * A configuração que a página entrega ao app desta pessoa: a correção já no modo efetivo. O cadastro em campo vai à
 * parte (UsuarioApp.podeCadastrarEquipamento), porque o mesmo interruptor da empresa também liga a unidade externa,
 * que segue "Editar".
 */
export function configDoPerfil<T extends { corrigirEquipamento: ModoCorrecao }>(config: T, p: PermissaoEquipamento): T {
  return { ...config, corrigirEquipamento: modoCorrecaoEfetivo(config.corrigirEquipamento, p.editar) };
}

/** No aparelho: o cadastro em campo aparece? (ausente na página = sim: páginas guardadas de antes e testes antigos) */
export function cadastroNoAparelho(config: { cadastrarEquipamento: boolean }, usuario: { podeCadastrarEquipamento?: boolean } | null | undefined): boolean {
  return config.cadastrarEquipamento && usuario?.podeCadastrarEquipamento !== false;
}
