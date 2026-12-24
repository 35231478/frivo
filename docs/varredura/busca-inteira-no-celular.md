# A busca inteira no celular

- Em 390, "Pesquisar serviços…" aparecia como "Pesquisar serviç" e "Pesquisar cadastros" como "Pesquisar cadastrc". O campo guardava 64 px à direita para o atalho "/", que só existe no computador.
- Vazio, o campo usa a largura toda. O espaço do Limpar entra quando há texto. O que não couber termina em reticências.
- O filtro único dividia a linha com a busca. No celular ele desce para a linha de baixo; no computador nada muda.
- Vale em todas as listas com o campo comum. Teste: `busca-inteira-celular-ui`.
