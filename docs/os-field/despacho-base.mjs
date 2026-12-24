// Os registros do dia de quem despacha (cenas em despacho-casos.mjs). Cada largura tem os seus, porque as cenas gravam e as
// duas larguras rodam ao mesmo tempo. Tudo fictício, com código começando em "regdesp-", e datas daqui a quatro semanas ou
// mais, para não mudar o dia de hoje das outras cenas. Quem usa é o regressao-base.mjs.
const t = (s) => `'${String(s).replace(/'/g, "''")}'`;
const LARGURAS = [1440, 390];

/** [nome, situação da OS, situação da atividade, dia (0 = segunda da semana da largura; negativo = passado), hora, colaborador, descrição] */
export const ORDENS = [
  ["remarcar", "AGENDADA", "AGENDADA", 0, "09:00", "Igor Nogueira", "Limpeza dos filtros da recepção."],
  ["trocar", "AGENDADA", "AGENDADA", 0, "14:00", "Igor Nogueira", "Ruído na evaporadora da sala de reunião."],
  ["cancelar", "AGENDADA", "AGENDADA", 1, "09:00", "Igor Nogueira", "Visita aberta em duplicidade."],
  ["reabrir", "CONCLUIDA", "CONCLUIDA", -90, "09:00", "Diego Santana", "Troca do capacitor da condensadora."],
  ["repetir", "AGENDADA", "AGENDADA", 1, "14:00", "Igor Nogueira", "Conferência mensal da casa de máquinas."],
  ["ligar-a", "AGENDADA", "AGENDADA", 2, "09:00", "Igor Nogueira", "Aparelho da portaria desligando."],
  ["ligar-b", "AGENDADA", "AGENDADA", 2, "14:00", "Igor Nogueira", "Segundo chamado da portaria."],
  ["arrastar", "AGENDADA", "AGENDADA", 3, "09:00", "Lucas Pereira", "Teste de pressão da linha."],
  ["ocupado", "AGENDADA", "AGENDADA", 3, "15:00", "Lucas Pereira", "Visita que já ocupa a tarde."],
  ["lote-1", "AGENDADA", "AGENDADA", 4, "08:00", "Igor Nogueira", "Primeira visita do lote."],
  ["lote-2", "AGENDADA", "AGENDADA", 4, "11:00", "Igor Nogueira", "Segunda visita do lote."],
  ["lote-3", "EM_ANDAMENTO", "EM_ANDAMENTO", 4, "14:00", "Igor Nogueira", "Visita do lote que já começou."],
  ["dupla", "AGENDADA", "AGENDADA", 2, "16:30", "Diego Santana", "Aberta por duas pessoas."],
];
/** O número é próprio: a lista de OS mostra a mais nova primeiro e as outras cenas não podem achar estas no lugar das delas */
export const numeroDe = (w, nome) => `OS-${w === 1440 ? 91 : 92}${String(ORDENS.findIndex(([n]) => n === nome) + 1).padStart(2, "0")}`;
export const idDe = (w, nome) => `regdesp-${w}-${nome}`;
export const DESPACHANTE = "despacho.robo@polarclima.exemplo";

/** Copia uma linha que já existe e troca só o que esta base precisa */
const copiar = (tabela, onde, trocas) => `
  create temp table n on commit drop as select * from ${tabela} where ${onde} limit 1;
  update n set ${trocas}; insert into ${tabela} select * from n; drop table n;`;

/** O SQL que refaz tudo. `empresa` = a empresa de demonstração */
export function sqlDoDespacho(empresa) {
  const semana = (w) => `(date_trunc('week', now() at time zone 'America/Sao_Paulo') + interval '${w === 1440 ? 35 : 49} days')`;
  const ordens = LARGURAS.flatMap((w) => ORDENS.map(([nome, status, situacao, dia, hora, tecnico, descricao]) => {
    const id = idDe(w, nome);
    const quando = `((${semana(w)} + interval '${dia} days' + time '${hora}') at time zone 'America/Sao_Paulo' at time zone 'UTC')`;
    const fim = situacao === "CONCLUIDA", comecou = situacao !== "AGENDADA";
    return `
  insert into ordens_servico (id, empresa_id, numero, cliente_id, unidade_id, criado_por_id, responsavel_id, status, descricao, previsao_conclusao, data_inicio, data_conclusao, criado_em, atualizado_em)
    select ${t(id)}, ${t(empresa)}, ${t(numeroDe(w, nome))}, 'regdesp-cli', 'regdesp-uni', u.id, null, ${t(status)}, ${t(descricao)}, ${quando},
      ${comecou ? quando : "null"}, ${fim ? `${quando} + interval '2 hours'` : "null"}, now() - interval '100 days', now() from usuarios u where u.email = 'marina@polarclima.exemplo';
  insert into atividades_os (id, empresa_id, ordem_servico_id, tecnico_id, titulo, status, data_agendada, duracao_min, iniciada_em, concluida_em, criado_em, atualizado_em)
    select ${t(`${id}-a`)}, ${t(empresa)}, ${t(id)}, tec.id, ${t(descricao)}, ${t(situacao)}, ${quando}, 60,
      ${comecou ? quando : "null"}, ${fim ? `${quando} + interval '2 hours'` : "null"}, now() - interval '100 days', now() from tecnicos tec where tec.empresa_id = ${t(empresa)} and tec.nome = ${t(tecnico)};`;
  })).join("");
  return `
  delete from ordens_servico where cliente_id = 'regdesp-cli';
  delete from unidades where id like 'regdesp-%'; delete from clientes where id like 'regdesp-%';
  delete from usuarios where id = 'regdesp-usu'; delete from perfis_acesso where id = 'regdesp-perfil';
  insert into clientes (id, empresa_id, nome, tipo_pessoa, atualizado_em) values ('regdesp-cli', ${t(empresa)}, 'Robô Despacho Condomínio', 'JURIDICA', now());
  insert into unidades (id, empresa_id, cliente_id, nome, atualizado_em) values ('regdesp-uni', ${t(empresa)}, 'regdesp-cli', 'Bloco A', now());
  ${LARGURAS.flatMap((w) => [1, 2].map((n) => `insert into clientes (id, empresa_id, nome, tipo_pessoa, atualizado_em) values ('regdesp-${w}-loja${n}', ${t(empresa)}, 'Robô Despacho Loja ${w} ${n}', 'JURIDICA', now());`)).join("\n  ")}
  -- Quem despacha: edita a OS, mas não cancela nem reabre
  ${copiar("perfis_acesso", "id = (select perfil_acesso_id from usuarios where email = 'gestor.robo@polarclima.exemplo')",
    `id = 'regdesp-perfil', nome = 'Despacho sem cancelar (robô)', permissoes = jsonb_set(jsonb_set(permissoes::jsonb, '{ordens,excluir}', 'false'), '{ordens,reabrir}', 'false')`)}
  ${copiar("usuarios", "email = 'gestor.robo@polarclima.exemplo'", `id = 'regdesp-usu', email = ${t(DESPACHANTE)}, nome = 'Dora Despacho (robô)', perfil_acesso_id = 'regdesp-perfil'`)}
  ${ordens}
  -- Clonar leva o tipo; sem ele a Nova OS não salva
  update ordens_servico set tipo_os_id = (select id from tipos_os where empresa_id = ${t(empresa)} and nome = 'Visita técnica' limit 1) where id like 'regdesp-%-repetir';`;
}
