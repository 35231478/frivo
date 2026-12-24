/**
 * O que a ficha do colaborador (/colaboradores/[id]/editar) manda ao navegador: só os campos do formulário.
 * Fica de fora o que tem tela e permissão próprias:
 * - salário (aba Folha, Financeiro › Custo de pessoal);
 * - banco, agência, conta, PIX e titular (Dados de pagamento, Financeiro › Fluxo de caixa ou Custo de pessoal);
 * - PIS, CTPS, filiação e o resto da admissão (Admissão digital › gerenciar);
 * - assinatura (seção própria);
 * - posição GPS (Mapa).
 */
export const SELECT_FICHA_COLABORADOR = {
  id: true, nome: true, cpf: true, rg: true, dataNascimento: true, email: true, telefone: true, celular: true, whatsapp: true,
  endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true, avatar: true,
  tipo: true, tipoEquipe: true, crea: true, especialidades: true, cargoId: true, perfilAcessoId: true, veiculoId: true,
  dataAdmissao: true, statusColaborador: true, observacoes: true, ativo: true, dataDemissao: true, motivoDemissao: true,
  jornadaFaixas: true, jornadaEntrada: true, jornadaSaida: true, jornadaDias: true, jornadaEscala: true,
  competencias: { select: { id: true } },
} as const;

/** Campos que nunca saem na ficha nem nas respostas do cadastro do colaborador (`semCamposForaDaFicha`). */
export const FORA_DA_FICHA = [
  "salario", "banco", "agencia", "conta", "contaTipo", "pixChave", "pixTipo", "titularNome", "titularDocumento",
  "pis", "ctpsNumero", "ctpsSerie", "ctpsUf", "nomeMae", "nomePai", "tituloEleitor", "reservista",
  "assinaturaUrl", "assinaturaChave", "latitude", "longitude", "ultimaLocalizacao",
] as const;

/** A linha do colaborador sem o que tem tela e permissão próprias. `salario`: true só para quem tem Custo de pessoal */
export function semCamposForaDaFicha<T extends object>(t: T, o: { salario?: boolean } = {}): Partial<T> {
  const r = { ...t } as Record<string, unknown>;
  for (const campo of FORA_DA_FICHA) if (campo !== "salario" || !o.salario) delete r[campo];
  return r as Partial<T>;
}
