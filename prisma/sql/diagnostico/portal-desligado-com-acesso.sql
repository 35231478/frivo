-- CLI-07 (Portal pelo convite): a chave "Portal ativo" saiu do cadastro do cliente.
-- Sobra o caso antigo: cliente com portal_ativo = false e contatos com acesso liberado (senha gravada).
-- Esses contatos NÃO entram no portal e a tela não tem mais a chave para religar: a ficha mostra um aviso e
-- "Salvar acesso" ou "Enviar convite por e-mail" de qualquer contato religa o portal do cliente.
--
-- Este arquivo é só de PRÉVIA. Nada aqui é executado pelo deploy.

-- 1) Prévia (somente leitura): quantos clientes e contatos estão nesse caso, por empresa.
SELECT e.nome AS empresa,
       COUNT(DISTINCT c.id) AS clientes_com_portal_desligado,
       COUNT(cc.id) AS contatos_com_acesso_que_nao_entram
FROM clientes c
JOIN empresas e ON e.id = c.empresa_id
JOIN contatos_cliente cc ON cc.cliente_id = c.id AND cc.senha IS NOT NULL AND cc.ativo = true
WHERE c.portal_ativo = false AND c.ativo = true
GROUP BY e.nome
ORDER BY e.nome;

-- 2) Prévia por cliente (somente leitura), para conferir um a um.
SELECT e.nome AS empresa, c.nome AS cliente, cc.nome AS contato, cc.email, cc.acesso_concedido_em
FROM clientes c
JOIN empresas e ON e.id = c.empresa_id
JOIN contatos_cliente cc ON cc.cliente_id = c.id AND cc.senha IS NOT NULL AND cc.ativo = true
WHERE c.portal_ativo = false AND c.ativo = true
ORDER BY e.nome, c.nome, cc.nome;

-- 3) DECISÃO DO EDIONE, não executar sem ele: religar o portal desses clientes de uma vez.
--    Efeito: os contatos acima voltam a entrar com a senha que já têm. Quem desligou de propósito perde o desligamento;
--    o jeito novo de tirar alguém é "Revogar acesso" no contato.
-- UPDATE clientes c SET portal_ativo = true
-- WHERE c.portal_ativo = false AND c.ativo = true
--   AND EXISTS (SELECT 1 FROM contatos_cliente cc WHERE cc.cliente_id = c.id AND cc.senha IS NOT NULL AND cc.ativo = true);
