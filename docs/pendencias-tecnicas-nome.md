# Pendências técnicas (item 5 da sessão PMOC de 12/2026)

O painel Operacional que se chamava **Ocorrências** (A34: equipamentos parados e em atenção, reclamações e
impedimentos) passa a se chamar **Pendências técnicas** em tudo que a pessoa vê. "Ocorrência" fica só no PMOC, que é o
termo legal (aba Ocorrências do plano, documento, sino "Ocorrência nova Alta ou Crítica no PMOC", portal do cliente
"Com ocorrência aberta" — essa situação vem das ocorrências do PMOC).

## O que mudou (só texto)

- **Menu** Operacional › Operações: "Pendências técnicas" (o número de abertas continua).
- **Título** da página (aba do navegador e cabeçalho): "Pendências técnicas"; dentro do painel, cada item é uma
  "pendência": "Registrar pendência", "Pesquisar pendências", "Nenhuma pendência aberta aqui.", coluna "Pendência",
  "Pendência resolvida.", "Dispensar 2 pendências", a OS corretiva "com 3 pendências" etc.
- **Sino**: "Pendências técnicas a tratar". **Push**: tipo "Pendências técnicas a tratar", título "Nova pendência",
  ação "Ver a pendência". **E-mail** do resumo: "Pendências técnicas abertas: N", botão "Abrir Pendências técnicas".
- **Configuração**: cartão e tela "Pendências técnicas", "Pendências técnicas ligadas", "Pendências técnicas salvas.";
  a busca das configurações ainda acha pelo nome antigo ("ocorrência").
- **Perfis de acesso**: o grupo de permissões "Pendências técnicas" (as quatro ações: tratar parado, atenção,
  reclamação, impedimento).
- Mensagens de erro e avisos ligados ao painel (desligadas, sem permissão, lote, orçamento das pendências), a conversa
  registrada como reclamação ("Reclamação registrada em Pendências técnicas") e a descrição da corretiva em lote
  ("Corretiva das pendências:").

## O que NÃO mudou

- Rotas (`/ocorrencias`, `/api/ocorrencias/*`, `/api/configuracoes/ocorrencias`, `/api/cron/ocorrencias`), chaves de
  permissão (módulo `ocorrencias`, ações `tratar*`), tipo de push `OCORRENCIA`, campos do banco e nomes no código.
  Perfis gravados continuam valendo sem nenhum UPDATE. Sem SQL.
- Comentários do código e os registros de log (`[ocorrências]`).
- O PMOC (termo legal) e a "ocorrência" das contas recorrentes do financeiro (outro sentido: cada vez que a conta se
  repete).

## Atenção

O menu já tem "Pendências" (a lista geral do Operacional, `/pendencias`) logo acima; os dois nomes ficam próximos.
Se confundir, dá para trocar o novo por outro rótulo mudando só o texto (as chaves não dependem dele).

## Testes

- `tests/unit/pendencias-tecnicas-nome.test.ts`: perfis, sino, push, configuração, mensagens; rota e chaves de sempre;
  o PMOC com "Ocorrência".
- Ajustados ao nome novo: `ocorrencias-topo-ui` (título e "Registrar pendência") e `navegacao-configuracoes`.

## Prints (docs/prints/pendencias-tecnicas)

- 01 — menu e painel (1366)
- 02 — Configurações › Pendências técnicas (1366)
- 03 — o painel no celular (390): não quebra
