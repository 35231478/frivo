/** Os tipos da biblioteca de climatização (serviços e produtos prontos para importar). Só código, sem banco. */

export type EquipamentoBib = "hi-wall" | "piso-teto" | "cassete" | "vrf";
export type CategoriaBib = "instalacao" | "limpeza" | "higienizacao" | "preventiva" | "fluido" | "corretiva";
export type FamiliaBib = "cobre" | "eletrica" | "fixacao" | "fluidos" | "limpeza" | "pecas";

export interface ProdutoBib {
  id: string;
  nome: string;
  /** Sigla do cadastro de unidades (lib/estoque/unidades-medida) */
  unidade: string;
  familia: FamiliaBib;
  /** PECA = cobrada à parte, em linha própria; MATERIAL = dentro do serviço */
  uso: "MATERIAL" | "PECA";
  descricao?: string;
}

export interface MaterialBib { produto: string; quantidade: number }

export interface ServicoBib {
  id: string;
  nome: string;
  categoria: CategoriaBib;
  /** Os tipos de equipamento em que o serviço aparece no filtro; vazio = todos */
  equipamentos: readonly EquipamentoBib[];
  unidade: "un" | "m";
  /** Tempo previsto no local, em horas, por unidade do serviço */
  horas: number;
  /** Quantas pessoas da equipe */
  pessoas: number;
  /** Descrição técnica: vai para o cadastro e, dele, para a linha do orçamento */
  descricao: string;
  materiais: readonly MaterialBib[];
}
