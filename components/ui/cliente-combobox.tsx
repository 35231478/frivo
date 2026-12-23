"use client";

/**
 * O campo de escolher cliente. Desde a fase 2 do cadastro único (22/12) é o CampoCadastro no papel cliente (um
 * componente só para cliente e fornecedor): busca em todos os cadastros, mostra o tipo ao lado do nome e avisa ao
 * escolher quem ainda não é Cliente. Telas cuja gravação ainda não marca o tipo que falta passam `soDoTipo`.
 */
import { CampoCadastro, type CadastroEscolhido } from "@/components/cadastros/campo-cadastro";

export { semAcento, filtrarClientes, CLIENTES_SEM_BUSCA, CLIENTES_NA_BUSCA } from "@/components/cadastros/campo-cadastro";

export type ClienteOpcao = CadastroEscolhido;

interface Props {
  value: string;
  onChange: (clienteId: string, cliente?: ClienteOpcao) => void;
  initialLabel?: string;
  error?: boolean;
  disabled?: boolean;
  /** Um cliente que não entra na lista (ex.: o próprio cliente, ao escolher o contratante do orçamento) */
  excluirId?: string;
  /** Sem o "Novo cliente" no fim da lista (onde só faz sentido escolher quem já existe) */
  semCriar?: boolean;
  /** Só quem já é Cliente (a gravação desta tela ainda não marca o tipo que falta) */
  soDoTipo?: boolean;
  placeholder?: string;
  /** O nome do campo, para o erro do servidor voltar a ele */
  nome?: string;
}

export function ClienteCombobox(props: Props) {
  return <CampoCadastro papel="cliente" {...props} />;
}
