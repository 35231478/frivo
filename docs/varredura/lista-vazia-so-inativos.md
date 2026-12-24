# Lista vazia: só com inativos ou com filtro

**Defeito 1:** com todos os registros inativos, a lista de ativos dizia "Nenhum … cadastrado.", ao lado de "Inativos (2)". A pessoa
cadastraria de novo o que já existe.

**Defeito 2:** nos cadastros com filtro próprio (Produtos, Serviços, Perfis e Tabelas de preço), o filtro sem resultado também dizia
"Nenhum … cadastrado.".

**Correção:** com inativos, a frase é "Nenhum … ativo.". Com filtro, "Nenhum resultado com estes filtros." e o botão Limpar filtros. Vale
para as telas do cadastro padrão, Clientes e fornecedores, Colaboradores, Equipes, Veículos, Equipamentos e Contas financeiras.

Teste: `lista-vazia-so-inativos-ui`. Sem SQL.
