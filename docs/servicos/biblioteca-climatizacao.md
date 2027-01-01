# Biblioteca de climatização: serviços e produtos

A empresa marca o que usa e importa de uma vez. Entram serviços com tempo previsto, equipe, descrição e materiais padrão.

- **Onde abre:** Serviços e Produtos (setinha do Novo e lista vazia) e Primeiros passos, enquanto não há serviço.
- **Conteúdo:** `lib/climatizacao/biblioteca/`. São 62 serviços e 63 produtos, só no código.
- **Tela:** `components/climatizacao/biblioteca.tsx`, com as peças das listas do comercial: Pesquisar, filtros com rótulo, quadros Disponíveis, No cadastro e Todos, registros selecionados, colunas e Detalhes na linha.
- **Rota:** `/api/climatizacao/biblioteca`. O pedido diz quais itens; o conteúdo sai do servidor.
- **SQL:** `prisma/sql/2027-07-25_biblioteca_climatizacao.sql`, 4 colunas vazias.

## Regras

- Nada é criado sem a pessoa importar, em empresa nenhuma.
- O que já existe (mesma origem ou mesmo nome) não muda e não é criado de novo, nem o inativo.
- Preço, custo, LC 116, NBS, NCM e CEST ficam em branco.
- Sem marca e sem nome de empresa. O teste do conteúdo confere.
- Produto da empresa com outra unidade usa a unidade de uso. Sem ela, fica fora dos materiais, e o aviso diz qual.

## O que a empresa confere

Tempo, equipe e quantidades são ponto de partida, sem fonte de mercado. A linha da instalação cobre 3 m; o que passa entra
pelo metro adicional. A bitola segue o manual do fabricante, e a carga de fluido segue a etiqueta do equipamento.

## Mudar um item

Editar o arquivo e subir `VERSAO` em `index.ts`. O `id` não muda: é ele que evita importar de novo.
