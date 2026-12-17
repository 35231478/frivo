# Empresas (Frivo) organizada (16/12)

Anotação do Edione: "'Empresas (Frivo)' desorganizado". A área é só do dono do Frivo (SUPER_ADMIN).

- Resumo no topo: empresas ativas, inativas e usuários nas ativas.
- Lista com a coluna Situação (Ativa / Inativa), em vez do selo solto ao lado do nome; as ativas primeiro, cada
  grupo em ordem alfabética pelo nome que aparece (nome fantasia, ou a razão social).
- O diagnóstico do armazenamento de arquivos desceu para o rodapé, em texto pequeno (é informação técnica).
- Descrição curta no título; nos formulários Nova empresa e Editar, os títulos das seções em caixa de frase.
- As ações (Editar, Nova senha do admin, Inativar/Reativar) e as rotas não mudaram.

Código: `components/admin/empresas-admin.tsx` (`ordenarEmpresas`, `resumoEmpresas`). Teste: `tests/unit/leva-i2d-ui.test.ts`.
Prints: `prints/admin_empresas-1366.png`, `prints/admin_empresas-1920.png` (a base de demonstração tem uma empresa).
