-- DIAGNÓSTICO (só leitura — não altera nada). App do técnico (PR6): relatório ao cliente automático.
--
-- A opção "OS concluída" (Configurações › E-mail › Notificações) existia, mas não enviava nada. Com o PR6 ela passa a
-- mandar ao cliente, quando a OS conclui, o link do relatório. Rode ANTES do merge para ver quais empresas já estão com
-- ela ligada (essas passam a enviar assim que o PR entrar). Se alguma não deve enviar, desligue a opção na tela de
-- Configurações › E-mail daquela empresa antes do merge. Esta consulta não muda nada.
--
-- Rodar:  psql "$DATABASE_URL" -f prisma/sql/diagnostico/relatorio-automatico-quem-tem-ligado.sql

SELECT
  e.nome                                   AS empresa,
  ec.ativo                                 AS email_ativo,
  ec.notif_os_concluida                    AS os_concluida_ligada
FROM email_config ec
JOIN empresas e ON e.id = ec.empresa_id
WHERE ec.notif_os_concluida = true
ORDER BY e.nome;
