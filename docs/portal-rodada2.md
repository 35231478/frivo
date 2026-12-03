# Portal do cliente: rodada 2

O dono testou o #367 em produção com o contato da SSP e pediu ajustes. A rodada sai em PRs pequenos:

- **A:** largura, menu lateral recolhível e tabela de Equipamentos;
- **B+C:** tipo do problema configurável e urgência com critério;
- **D:** aceitar o chamado na própria gaveta de Solicitações.

Regras seguidas em todos:

- SQL só aditivo e separado;
- multiempresa e RBAC;
- testes e dados fictícios;
- um jeito só;
- nenhum dado existente alterado.

## PR A: largura e tabela

### Levantamento (antes)

- O conteúdo ficava numa coluna central de no máximo 1280 px (`max-w-7xl`). Em 1366 a 1536 px sobravam margens e a
  tabela espremia as colunas.
- O menu lateral tinha largura fixa e não recolhia.
- Na tabela de Equipamentos tudo cortava em uma linha:
  - "Ic - Instituto de Cri…";
  - "Split Hi-Wall (p…";
  - o nome do equipamento.
- A marca "Não informada" (texto gravado pela importação) quebrava a coluna em duas linhas e ocupava o espaço da
  marca de verdade.
- O resumo mostrava "Sem programação" com a contagem, e cada equipamento sem plano levava a pílula. No cliente sem
  plano/PMOC, eram todos.

### Decisões de produto

1. **Largura toda da tela.** O cabeçalho e a área de conteúdo do portal deixaram a coluna central limitada. O
   formulário de abrir chamado continua com a largura de formulário (`max-w-3xl`): um campo de texto de 1300 px
   não ajuda a preencher.
2. **Menu lateral recolhível, com a mesma regra do menu do painel** (`lib/layout/menu-lateral`):
   - O botão recolhe para só os ícones. O nome fica no tooltip e para o leitor de tela.
   - A escolha fica lembrada no navegador (`frivo:portal-menu-lateral`). O portal não tem o usuário interno, por
     isso a chave é uma só por navegador.
   - Sem escolha feita, a tela de menos de 1280 px começa recolhida, como no painel. Em 1366 começa aberto.
   - O passar do mouse não abre o menu por cima no portal. É um site de consulta: um menu que abre sozinho atrapalha
     mais do que ajuda.
3. **Coluna Equipamento com prioridade.** É a coluna elástica (mínimo de 200 px) e quebra em até 2 linhas em vez de
   cortar. A linha de apoio (modelo, TAG, etiqueta) continua em uma linha.
4. **Local e Tipo abreviados com critério** (`abreviarRotulo`, regra pura), só quando passam do limite e parando
   assim que cabem:
   1. tira o complemento entre parênteses ("Split Hi-Wall (parede)" vira "Split Hi-Wall");
   2. abrevia as palavras longas de uso comum ("Instituto" vira "Inst.", "Departamento" vira "Depto.",
      "Secretaria" vira "Secr." e outras).

   Se ainda passar, o texto quebra em até 2 linhas, nunca no meio da palavra. O texto inteiro fica no tooltip da
   célula.
5. **Marca:**
   - "Não informada", "Não informado", "N/I", "-" e "Sem marca" valem como **sem marca**: a tela mostra "—" e o
     detalhe esconde a linha.
   - O dado no banco não muda: é só leitura no portal.
   - A coluna Marca começa **escondida** quando a maioria dos equipamentos do cliente não tem marca (mais da
     metade). O contato liga no menu "Colunas", e a busca continua encontrando pela marca.
6. **Nada de rolagem horizontal em 1366.**
   - Somadas as larguras, a tabela cabe com o menu aberto. Com o menu recolhido, sobra mais.
   - O nº de série continua escondido por padrão, como no #367.
7. **"Sem programação" saiu:**
   - O resumo do topo não tem mais o cartão "Sem programação". Ele não ajuda o cliente.
   - Na linha, o equipamento sem nada previsto mostra "—" na situação, com o tooltip "Sem manutenção prevista", em
     vez da pílula.
   - O detalhe do equipamento também não mostra a pílula. A "Última manutenção" e a "Próxima prevista" continuam lá.
8. **Cliente sem plano/PMOC nenhum**, ou seja, nenhum equipamento com manutenção prevista nem ocorrência aberta:
   - as colunas Situação e Próxima saem;
   - o resumo some;
   - a **última manutenção** fica à vista: na tabela e, no celular, no lugar da "Próxima".
9. **A regra da situação não mudou** (atrasada > ocorrência > em dia > sem programação): mudou só o que a tela mostra.
   O Início continua contando "Equipamentos com atenção" (atrasados e com ocorrência).

### Testes

`tests/unit/portal-rodada2-a-ui.test.ts`:

- **regras puras:**
  - marca não informada;
  - Marca escondida pela maioria;
  - cliente com ou sem programação;
  - abreviação, que para quando cabe e nunca põe reticências.
- **tabela:**
  - nome em 2 linhas;
  - local e tipo abreviados, com o texto inteiro no tooltip;
  - Marca escondida;
  - sem "Sem programação";
  - cliente sem plano, sem Situação nem Próxima e com a última manutenção no celular.
- **esqueleto:**
  - sem coluna central limitada;
  - recolher e expandir lembrados no navegador;
  - abaixo de 1280 px começa recolhido.

`tests/unit/portal-cliente-pro-ui.test.ts` passou a fixar a tela em 1366 px nos testes da navegação.

### Prints

Os prints estão em `docs/prints/portal-rodada2-a/`, com `antes-*` e `depois-*` em 1366 px (`-desktop`) e 390 px
(`-iphone`), de Equipamentos e Início. Os dados são fictícios, do banco local de demonstração. Para mostrar o caso da
SSP, o banco local ganhou um local de nome longo ("Ic - Instituto de Criminalística Regional") com equipamentos de
marca "Não informada" e sem plano.
