/** Os campos da ficha do colaborador conferidos quando duas pessoas editam juntas (lib/ao-mesmo-tempo/cadastro) */
import type { CampoDoCadastro } from "@/lib/ao-mesmo-tempo/cadastro";
import { LABELS_STATUS_COLABORADOR } from "@/lib/colaborador-listagem";
import { faixasDoColaborador } from "@/lib/colaborador/jornada";

const TIPO: Record<string, string> = { TECNICO_CAMPO: "Técnico de campo", RESPONSAVEL_TECNICO: "Responsável técnico", ADMINISTRATIVO: "Administrativo", MOTORISTA: "Motorista", OUTRO: "Outro" };
const texto = (rotulos: Record<string, string>) => Object.fromEntries(Object.entries(rotulos).map(([c, rotulo]) => [c, { rotulo }])) as Record<string, CampoDoCadastro>;

export const ENDERECO_E_JORNADA = [["cep", "endereco", "numero", "complemento", "bairro", "cidade", "estado"], ["jornadaFaixas", "jornadaEscala"], ["tipo", "tipoEquipe"]] as const;

export const CAMPOS_DO_COLABORADOR: Record<string, CampoDoCadastro> = {
  ...texto({
    nome: "Nome", cpf: "CPF", rg: "RG", email: "E-mail", telefone: "Telefone", whatsapp: "WhatsApp", cep: "CEP", endereco: "Endereço", numero: "Número",
    complemento: "Complemento", bairro: "Bairro", cidade: "Cidade", estado: "Estado", crea: "CREA", formacao: "Formação", rnp: "RNP", registroUf: "UF do registro", observacoes: "Observações",
  }),
  avatar: { rotulo: "Foto", texto: (v) => (v ? "outra foto" : null) },
  dataNascimento: { rotulo: "Data de nascimento", tipo: "dia" },
  dataAdmissao: { rotulo: "Data de admissão", tipo: "dia" },
  // Os nomes destes quatro a rota completa (o gravado é o id)
  cargoId: { rotulo: "Cargo" },
  perfilAcessoId: { rotulo: "Perfil de acesso" },
  veiculoId: { rotulo: "Veículo" },
  competenciaIds: { rotulo: "Habilidades", tipo: "conjunto", texto: (v) => `${Array.isArray(v) ? v.length : 0} marcadas` },
  tipo: { rotulo: "Função", texto: (v) => TIPO[String(v)] ?? null },
  tipoEquipe: { rotulo: "Usa o app", texto: (v) => (v === "CAMPO" ? "Sim" : "Não") },
  statusColaborador: { rotulo: "Situação", texto: (v) => LABELS_STATUS_COLABORADOR[String(v)] ?? null },
  especialidades: { rotulo: "Especialidades", tipo: "conjunto" },
  jornadaFaixas: { rotulo: "Jornada", tipo: "lista", texto: () => "outros horários" },
  jornadaEscala: { rotulo: "Escala" },
};

type Gravado = { ativo: boolean; statusColaborador: string; competencias: { id: string }[] } & Parameters<typeof faixasDoColaborador>[0] & Record<string, unknown>;
/** O que está gravado, no formato em que a ficha abre e manda */
export const colaboradorNaFicha = (c: Gravado): Record<string, unknown> => ({
  ...c, competenciaIds: c.competencias.map((x) => x.id), statusColaborador: c.ativo ? c.statusColaborador : "INATIVO",
  // Com a escala, a ficha manda as faixas vazias
  jornadaFaixas: c.jornadaEscala ? [] : faixasDoColaborador(c),
});
