# Cadastros: nome repetido e exclusão

Varredura de 24/12/2026 em uma empresa recém-criada: criar, editar, buscar, ordenar, filtrar, inativar, reativar e excluir em
cada cadastro das Configurações, com e sem uso.

| Cadastro | Antes | Agora |
|---|---|---|
| Todos os que conferem o nome | "Manutencao" era aceito com "Manutenção" já cadastrada | Recusa o nome igual sem acento e sem caixa, no campo Nome |
| Naturezas de operação | Só inativava | Exclui a que nunca saiu em nota; em uso, diz em quantas notas está |
| Séries da NF-e | Só inativava | Exclui a que nunca emitiu; em uso, diz em quantas notas está |
| Categorias, marcas, tabelas (femininos) | Abas "Ativos / Inativos / Todos" e "Criar primeiro" | "Ativas / Inativas / Todas" e "Criar primeira" |
| Perfis de acesso | A bola da cor caía na linha de cima do nome | Cor e nome na mesma linha |

## Decisão a confirmar

- Dois nomes que só diferem pelo acento passam a ser o mesmo nome, regra que Equipes já tinha. Os cadastros já gravados não mudam;
  a recusa vale ao criar e ao trocar o nome.

## Testes

`tests/unit/cacada-cadastros-pg.test.ts`, `tests/unit/nfe-series-pg.test.ts` e `tests/unit/busca-sem-acento-pg.test.ts`.
Prints em `docs/varredura/prints/cadastros-nome-exclusao/`. Sem SQL.
