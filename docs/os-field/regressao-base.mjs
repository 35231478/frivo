// O que a demonstração não traz e a conferência contra o Field precisa ver: quatro solicitações (duas pendentes, uma aceita
// e uma recusada), avisos no sino em dois dias, um colaborador com o app aberto, o
// módulo Frivo IA ligado e um plano com limite de colaboradores de campo.
// Só na base de teste deste computador, com dados fictícios. Pode rodar de novo: refaz só o que este arquivo criou.
//
//   E2E_BANCO=postgresql://frivo:frivo@localhost:5432/frivo_field_qa node docs/os-field/regressao-base.mjs
import { execFileSync } from "node:child_process";
import { motivoBanco } from "../../tests/robo/seguranca.mjs";
import { ORDENS, sqlDoDespacho } from "./despacho-base.mjs";

const banco = process.env.E2E_BANCO ?? "";
const recusa = motivoBanco(banco);
if (recusa) throw new Error(`E2E_BANCO: ${recusa}.`);
const sql = (q) => execFileSync("psql", [banco, "-w", "-At", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" }).trim();

const [admin, empresa] = sql("select id, empresa_id from usuarios where email = 'marina@polarclima.exemplo'").split("|");
if (!admin) throw new Error("Falta a empresa de demonstração (npm run demo:seed).");

const SOLICITACOES = [
  ["regfield-s1", "OS-9001", "PORTAL_CLIENTE", "AGUARDANDO_ATENDIMENTO", "Aparelho da recepção parou de gelar desde ontem à tarde.", 1],
  ["regfield-s2", "OS-9002", "PORTAL_CLIENTE", "AGUARDANDO_ATENDIMENTO", "Barulho forte na condensadora do segundo andar. O ruído começa ao ligar e continua o dia todo.", 3],
  ["regfield-s3", "OS-9003", "WHATSAPP", "AGENDADA", "Pedido de limpeza dos filtros da sala de reunião.", 26],
  ["regfield-s4", "OS-9004", "PORTAL_CLIENTE", "CANCELADA", "Pedido repetido da mesma sala.", 30],
];
const AVISOS = [
  ["regfield-a1", "OS_COMENTARIO", "Mensagem nova no chat", "OS-1306 · Robô Colégio Teste", 1, false],
  ["regfield-a2", "SOLICITACAO_PORTAL", "Nova solicitação", "OS-9001 · Aparelho da recepção parou de gelar", 2, false],
  ["regfield-a3", "ORCAMENTO_RESPOSTA", "Orçamento aprovado", "ORC-2413 · Academia Movimento", 27, true],
];
const t = (s) => `'${String(s).replace(/'/g, "''")}'`;

sql(`begin;
  delete from ordens_servico where id like 'regfield-%';
  delete from push_envios where id like 'regfield-%';
  ${SOLICITACOES.map(([id, numero, origem, status, descricao, horas]) => `
  create temp table n on commit drop as select * from ordens_servico where empresa_id = ${t(empresa)} and unidade_id is not null and cliente_id <> 'regdesp-cli' order by criado_em limit 1;
  update n set id = ${t(id)}, numero = ${t(numero)}, chamado_numero = null, origem = ${t(origem)}, status = ${t(status)}, status_manual = false,
    descricao = ${t(descricao)}, orcamento_origem_id = null, contrato_id = null, equipamento_id = null, data_inicio = null, data_conclusao = null,
    criado_em = now() - interval '${horas} hours', atualizado_em = now() - interval '${horas} hours';
  insert into ordens_servico select * from n; drop table n;`).join("")}
  insert into os_historico (id, ordem_servico_id, usuario_id, acao, detalhes, criado_em)
    values ('regfield-h4', 'regfield-s4', ${t(admin)}, 'STATUS_ALTERADO', 'AGUARDANDO_ATENDIMENTO → CANCELADA. Motivo: pedido repetido', now() - interval '29 hours');
  ${AVISOS.map(([id, tipo, titulo, corpo, horas, favorito]) => `
  insert into push_envios (id, empresa_id, usuario_id, tipo, chave, titulo, url, corpo, favorito, criado_em)
    values (${t(id)}, ${t(empresa)}, ${t(admin)}, ${t(tipo)}, ${t(id)}, ${t(titulo)}, '/ordens', ${t(corpo)}, ${favorito}, now() - interval '${horas} hours');`).join("")}
  delete from empresa_modulos where id = 'regfield-ia';
  insert into empresa_modulos (id, empresa_id, modulo, ativo, criado_em, atualizado_em)
    select 'regfield-ia', ${t(empresa)}, 'frivoIa', true, now(), now() where not exists (select 1 from empresa_modulos where empresa_id = ${t(empresa)} and modulo = 'frivoIa');
  delete from assinaturas_frivo where id = 'regfield-ass'; delete from planos_frivo where id = 'regfield-plano';
  insert into planos_frivo (id, ordem, nome, dias_teste, ativo, limite_tecnicos, frivo_ia, licitacoes, criado_em, atualizado_em)
    values ('regfield-plano', 99, 'Plano da conferência', 14, true, 30, true, false, now(), now());
  insert into assinaturas_frivo (id, empresa_id, plano_id, situacao, primeiro_pagamento_em, criado_em, atualizado_em)
    select 'regfield-ass', ${t(empresa)}, 'regfield-plano', 'ATIVA', now(), now(), now() where not exists (select 1 from assinaturas_frivo where empresa_id = ${t(empresa)});
  -- "Acessados recentemente" do Início
  insert into preferencias_usuario (id, usuario_id, chave, valor, atualizado_em)
    select 'regfield-recentes', ${t(admin)}, 'recentes', jsonb_build_object('itens', jsonb_agg(jsonb_build_object('tipo', 'cliente', 'id', c.id, 'em', '2026-01-01T12:00:00.000Z'))), now()
    from (select id from clientes where empresa_id = ${t(empresa)} and id not like 'regdesp-%' order by nome limit 3) c on conflict (usuario_id, chave) do nothing;
  update usuarios set ultimo_contato_em = now(), ultimo_acesso = coalesce(ultimo_acesso, now()) where email = 'rafael@polarclima.exemplo';
  -- O relatório do cliente como numa empresa nova: horários e duração à vista
  update configuracoes set relatorio_os_config = coalesce(relatorio_os_config, '{}'::jsonb) || '{"tempos":{"ativo":true,"cliente":true}}'::jsonb where empresa_id = ${t(empresa)};
  ${sqlDoDespacho(empresa)}
commit;`);
console.log(`Base pronta: ${SOLICITACOES.length} solicitações, ${AVISOS.length} avisos, 1 colaborador no app e ${ORDENS.length} OS do despacho por largura.`);
