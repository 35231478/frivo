/**
 * QA-57 — dois vínculos entre colaborador e veículo, cada um com o seu papel:
 *  - RESPONSÁVEL DO VEÍCULO (cadastro do veículo, `veiculos.responsavel_id`): quem responde pelo veículo; recebe o
 *    pedido de fotos do veículo no app;
 *  - VEÍCULO PADRÃO DO COLABORADOR (cadastro do colaborador, `tecnicos.veiculo_id`): o veículo que ele usa no dia; vem
 *    preenchido na OS que ele executa, é de onde sai o material no campo e é o veículo do checklist obrigatório no app.
 * Quem cadastrou só o responsável fica sem checklist. "Usar o responsável como veículo padrão" preenche o veículo
 * padrão de quem não tem nenhum e é responsável por exatamente um veículo em uso; nunca troca um padrão já escolhido.
 */

/** No cadastro do veículo, campo "responsável" */
export const DICA_RESPONSAVEL_DO_VEICULO =
  "Quem responde pelo veículo e recebe o pedido de fotos no app. O veículo que o colaborador usa no dia (OS e checklist obrigatório) é o veículo padrão, no cadastro do colaborador.";
/** No cadastro do colaborador, campo "Veículo padrão" */
export const DICA_VEICULO_PADRAO =
  "Veículo do dia do colaborador. Vem preenchido nas OS dele (pode ser trocado na OS) e vale para o checklist obrigatório do app. Não é o responsável do cadastro do veículo.";
/** Em Configurações › Checklists de veículo */
export const DICA_RESPONSAVEL_X_PADRAO =
  "O checklist obrigatório usa o veículo padrão do colaborador (cadastro do colaborador). O responsável do veículo (cadastro do veículo) é outro vínculo: quem responde pelo veículo e recebe o pedido de fotos.";

export interface VeiculoParaPadrao { id: string; placa: string; status: string; responsavelId: string | null }
export interface ColaboradorParaPadrao { id: string; nome: string; ativo: boolean; veiculoId: string | null }

export interface SugestaoPadrao {
  /** Ficam com o veículo de que são responsáveis como veículo padrão */
  aplicar: { tecnicoId: string; nome: string; veiculoId: string; placa: string }[];
  /** Responsáveis por mais de um veículo, sem veículo padrão: a escolha é no cadastro do colaborador */
  variosVeiculos: { tecnicoId: string; nome: string; placas: string[] }[];
}

/** Inativo não entra (não é puxado em OS nova); em manutenção entra (o padrão continua sendo ele) */
const emUso = (v: VeiculoParaPadrao) => v.status !== "INATIVO";

export function sugestaoResponsavelComoPadrao(veiculos: readonly VeiculoParaPadrao[], colaboradores: readonly ColaboradorParaPadrao[]): SugestaoPadrao {
  const porResponsavel = new Map<string, VeiculoParaPadrao[]>();
  for (const v of veiculos) {
    if (!v.responsavelId || !emUso(v)) continue;
    porResponsavel.set(v.responsavelId, [...(porResponsavel.get(v.responsavelId) ?? []), v]);
  }
  const r: SugestaoPadrao = { aplicar: [], variosVeiculos: [] };
  for (const c of [...colaboradores].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))) {
    const seus = porResponsavel.get(c.id);
    if (!c.ativo || c.veiculoId || !seus?.length) continue;
    if (seus.length === 1) r.aplicar.push({ tecnicoId: c.id, nome: c.nome, veiculoId: seus[0].id, placa: seus[0].placa });
    else r.variosVeiculos.push({ tecnicoId: c.id, nome: c.nome, placas: seus.map((v) => v.placa).sort() });
  }
  return r;
}

/**
 * Na ficha do veículo, quem o usa como padrão. O rodízio que troca só o responsável não muda o checklist nem as OS novas:
 * com outro responsável escolhido, a ficha avisa. null = nada a dizer.
 */
export function usoComoPadrao(padraoDe: readonly { id: string; nome: string }[], responsavel: { id: string; nome: string } | null): { texto: string; aviso: boolean } | null {
  const nomes = new Intl.ListFormat("pt-BR").format(padraoDe.map((c) => c.nome));
  if (!responsavel || padraoDe.some((c) => c.id === responsavel.id)) return nomes ? { texto: `Veículo padrão de ${nomes}.`, aviso: false } : null;
  return { aviso: true, texto: `${nomes ? `Veículo padrão de ${nomes}` : "Ninguém usa este veículo como padrão"}. Para o checklist e as OS novas, altere o veículo padrão no cadastro de ${responsavel.nome}.` };
}

/** "Rafael (FCT1A23), Thiago (FCT2B34)" */
export const listaDaSugestao = (s: SugestaoPadrao["aplicar"]) => s.map((x) => `${x.nome} (${x.placa})`).join(", ");
