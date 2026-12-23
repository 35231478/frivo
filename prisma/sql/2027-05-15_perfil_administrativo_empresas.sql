-- FICHA DA OS, parte 5b: o perfil pronto "Administrativo" nas empresas que JÁ EXISTEM. INSERT DE DADO.
--
-- NÃO RODA SOZINHO e não faz parte das migrações: roda à mão, só se o Edione quiser, DEPOIS de
-- prisma/sql/2027-05-15_perfil_administrativo.sql (o valor 'ADMINISTRATIVO' do enum precisa existir).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-15_perfil_administrativo_empresas.sql
-- O psql mostra antes quantas empresas vão ganhar o perfil (a consulta de conferência) e depois "INSERT 0 n", o mesmo n.
--
-- Sem rodar isto, cada empresa cria o perfil quando quiser: Configurações › Pessoas e acesso › Perfis de acesso › Novo, tipo "Administrativo" (o tipo
-- carrega as mesmas permissões).
--
-- O que faz: cria em cada empresa o perfil "Administrativo", igual ao que a empresa nova ganha ao nascer
-- (lib/empresa/padroes.ts › perfisPadrao: o preset ADMINISTRATIVO mais Conversas). Pula a empresa que já tem um perfil
-- com esse nome (sem olhar caixa e espaços, como lib/empresa/padroes.ts › faltando) ou do tipo ADMINISTRATIVO. Ninguém
-- é posto no perfil: quem administra a empresa escolhe quem usa, em Configurações › Pessoas e acesso › Usuários. Nenhum UPDATE, nenhum DELETE, nenhum
-- perfil existente muda. Rodar de novo não cria nada (a empresa já tem o perfil).
--
-- Para desfazer: apagar os perfis criados por este arquivo ainda sem ninguém, pelo nome e pela data em que rodou
-- (a consulta de conferência, trocando o NOT EXISTS por EXISTS, lista as empresas que têm o perfil).

BEGIN;

-- Conferência: as empresas que vão ganhar o perfil
SELECT count(*) AS "empresas que ganham o perfil Administrativo"
FROM "empresas" e
WHERE NOT EXISTS (
  SELECT 1 FROM "perfis_acesso" p
  WHERE p."empresa_id" = e."id"
    AND (lower(regexp_replace(btrim(p."nome"), '\s+', ' ', 'g')) = 'administrativo' OR p."tipo" = 'ADMINISTRATIVO')
);

INSERT INTO "perfis_acesso" ("id", "empresa_id", "nome", "descricao", "tipo", "cor", "ativo", "padrao_sistema", "permissoes", "criado_em", "atualizado_em")
SELECT
  gen_random_uuid()::text, e."id", 'Administrativo',
  'Confere e fatura as OS concluídas, contas a receber (sem agenda)',
  'ADMINISTRATIVO', '#0F766E', true, true,
  '{"dashboard":{"visualizar":true},"ordens":{"visualizar":true,"criar":false,"editar":true,"concluir":false,"excluir":false,"liberarSemPedido":false,"verSoProprios":false,"enviarRelatorio":false,"conferirMateriais":true,"concluirSemFotos":false,"reabrir":false,"garantiaCortesia":false},"conversas":{"visualizar":true,"enviar":true},"clientes":{"visualizar":true,"criar":false,"editar":false,"excluir":false},"equipamentos":{"visualizar":false,"criar":false,"editar":false,"excluir":false},"pmoc":{"visualizar":false,"criar":false,"editar":false,"excluir":false},"ocorrencias":{"tratarParado":false,"tratarAtencao":false,"tratarReclamacao":false,"tratarImpedimento":false},"retornos":{"visualizar":false,"gerenciar":false},"projetos":{"visualizar":false,"criar":false,"editar":false,"excluir":false,"verCusto":false,"medicoes":false},"calendario":{"visualizar":false},"qrcodes":{"visualizar":false,"gerenciar":false},"estoque":{"visualizar":true,"gerenciar":false,"separar":false,"contar":false,"aprovarContagem":false},"compras":{"visualizar":false,"gerenciar":false},"orcamentos":{"visualizar":true,"criar":false,"editar":false,"aprovar":false,"excluir":false,"verCusto":false,"alterarPrecoTabela":false,"trocarVendedor":false,"verSoProprios":false},"contratos":{"visualizar":true,"criar":false,"editar":false,"excluir":false},"atendimento":{"atender":false,"verTodas":false,"gerenciar":false},"documentosEmpresa":{"visualizar":false,"criar":false,"editar":false,"excluir":false},"licitacao":{"visualizar":false,"criar":false,"editar":false,"excluir":false},"financeiro":{"visualizar":true,"medicoes":true,"contasReceber":true,"fluxoCaixa":false,"conciliar":false,"folha":false,"fiscal":false,"perdas":false,"anteciparReembolso":false,"encargosBoleto":false,"emitirNfe":false},"equipes":{"visualizar":false,"gerenciar":false,"excluir":false,"ocultarDadosPessoais":false},"veiculos":{"visualizar":false,"checklist":false,"gerenciar":false,"excluir":false},"desempenho":{"visualizar":false,"revisar":false,"gerenciar":false},"admissao":{"gerenciar":false},"documentos":{"criar":false,"gerenciar":false,"disciplinar":false,"enviar":false},"configuracoes":{"visualizar":false,"gerenciar":false},"relatorios":{"visualizar":false,"exportar":false}}'::jsonb,
  now(), now()
FROM "empresas" e
WHERE NOT EXISTS (
  SELECT 1 FROM "perfis_acesso" p
  WHERE p."empresa_id" = e."id"
    AND (lower(regexp_replace(btrim(p."nome"), '\s+', ' ', 'g')) = 'administrativo' OR p."tipo" = 'ADMINISTRATIVO')
);

COMMIT;
