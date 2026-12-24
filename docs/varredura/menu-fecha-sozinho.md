# Menu que fechava sozinho depois da busca

**Defeito:** com um termo longo na busca de qualquer lista, o primeiro clique em Ações ou no ⋮ abria o menu e ele fechava na mesma
hora. Só o segundo clique funcionava.

**Causa:** ao sair do campo, o navegador rola o texto de volta ao começo. O menu fecha em qualquer rolagem, e contava essa também. A
rolagem de dentro do próprio menu, quando ele é mais alto que a tela, tinha o mesmo efeito.

**Correção:** só a rolagem da página ou de uma área em volta do botão fecha o menu (`rolagemMoveAncora`, em `lib/ui/flutuante.ts`).
Vale para o menu de ações, a dica (ⓘ), "Acessar outro relatório" e "Colunas" da relação de contas.

**Como reproduzir:** em 1440, Configurações › Marcas, pesquisar o nome inteiro de uma marca de nome longo e abrir o menu da linha.

Teste: `menu-acoes-esc-ui`. Sem SQL.
