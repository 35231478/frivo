# Robô: acessibilidade básica

Rodada **completo** de 2026-12-19 00:20 (UTC), 1 min. Gerado por `tests/robo/acessibilidade.mjs`: não editar à mão.

Em cada tela do administrador, do app do técnico (390), do portal e das telas públicas, o axe-core procura botão ou link só com ícone e sem nome, campo sem rótulo e contraste ruim (abaixo de 4,5:1, ou 3:1 em texto grande). Nas telas, os botões que abrem diálogo são clicados: o foco tem de entrar no diálogo, ficar preso com Tab e voltar ao botão quando o Esc fecha.

O mesmo problema em várias telas (o mesmo componente) é um achado só, com as telas onde aparece. Cada ocorrência fica no artefato, em `acessibilidade/ocorrencias.json`.

## Resumo

| Grupo | Verificações | ok | Achados |
|---|---|---|---|
| botão sem nome (só ícone) | 4 | 0 | ROBO-06, ROBO-07, ROBO-08, ROBO-09 |
| link sem nome (só ícone) | 1 | 0 | ROBO-10 |
| campo sem rótulo | 6 | 0 | ROBO-11, ROBO-12, ROBO-13, ROBO-14, ROBO-15, ROBO-16 |
| lista de opções sem rótulo | 2 | 0 | ROBO-17, ROBO-18 |
| resumo | 1 | 1 | — |
| contraste ruim | 5 | 0 | ROBO-19, ROBO-20, ROBO-21, ROBO-22, ROBO-23 |
| foco em modal | 13 | 0 | ROBO-24, ROBO-25, ROBO-26, ROBO-27, ROBO-28, ROBO-29, ROBO-30, ROBO-31, ROBO-32, ROBO-33, ROBO-34, ROBO-35, ROBO-36 |

## Achados

| Código | Severidade | Grupo | Etapa | O que aconteceu |
|---|---|---|---|---|
| ROBO-06 | Média | botão sem nome (só ícone) | button[type=button] [role=combobox] [aria-haspopup=listbox] ícone chevron-down "Clínica Vitta — Clínica Vitta Diagnóstic" | em 1 tela(s): /contratos/[id]/editar |
| ROBO-07 | Média | botão sem nome (só ícone) | button[type=button] [role=combobox] [aria-haspopup=listbox] ícone chevron-down "Selecione o cliente" | em 1 tela(s): /contratos/novo |
| ROBO-08 | Média | botão sem nome (só ícone) | button ícone chevron-left | em 1 tela(s): /contratos/relatorio |
| ROBO-09 | Média | botão sem nome (só ícone) | button ícone chevron-right | em 1 tela(s): /contratos/relatorio |
| ROBO-10 | Média | link sem nome (só ícone) | a para /clientes/:id | em 1 tela(s): /clientes |
| ROBO-11 | Média | campo sem rótulo | input [data-campo=quantidade] | em 1 tela(s): /compras/pedidos/novo |
| ROBO-12 | Média | campo sem rótulo | input [data-campo=unidade] | em 1 tela(s): /compras/pedidos/novo |
| ROBO-13 | Média | campo sem rótulo | input | em 1 tela(s): /configuracoes/portal |
| ROBO-14 | Média | campo sem rótulo | input[type=number] | em 1 tela(s): /contratos/relatorio |
| ROBO-15 | Média | campo sem rótulo | input[type=file] [data-arquivo-conversa=true] | em 1 tela(s): /equipes/app-colaborador |
| ROBO-16 | Média | campo sem rótulo | input[type=file] [data-arquivo-setor=true] | em 1 tela(s): /equipes/app-colaborador |
| ROBO-17 | Média | lista de opções sem rótulo | select "Janeiro Fevereiro Março Abril Maio Junho" | em 1 tela(s): /contratos/relatorio |
| ROBO-18 | Média | lista de opções sem rótulo | select "Todos status do mês Concluído Em andamen" | em 1 tela(s): /contratos/relatorio |
| ROBO-19 | Baixa | contraste ruim | texto na cor #8a94a6 | 2,62:1 a 3,05:1 (mínimo 4,5:1) sobre #ffffff, #f7f8fa, #fafbfc, #fbeae8, #e6f2f5, #f0f6f8: 272 texto(s) em 73 tela(s) (/calendario, /clientes/novo, /colaboradores/[id]/editar, /colaboradores/novo e mais 69); por exemplo span "Cliente"; span "Tipo de OS"; span "Todos os locais"; span "Técnico" |
| ROBO-20 | Baixa | contraste ruim | texto na cor #64748b | 4,08:1 a 4,21:1 (mínimo 4,5:1) sobre #f0f1f3, #ebeef1: 10 texto(s) em 2 tela(s) (/financeiro/medicoes, /financeiro/notas-fiscais); por exemplo span [data-categoria=sem-cadastro] "Contrato (sem cadastro)" |
| ROBO-21 | Baixa | contraste ruim | texto na cor #15803d | 3,78:1 a 4,38:1 (mínimo 4,5:1) sobre #e3efe9, #e8f2ec, #e4dfd7: 9 texto(s) em 3 tela(s) (/financeiro/competencia, /financeiro/contas-receber, /financeiro/extrato); por exemplo span [data-categoria=cmxkucfyt03tb7draqzexva6g] "Serviços avulsos" |
| ROBO-22 | Baixa | contraste ruim | texto na cor #b45309 | 3,8:1 a 4,23:1 (mínimo 4,5:1) sobre #f3eae4, #f4dbd2: 4 texto(s) em 3 tela(s) (/financeiro/competencia, /financeiro/contas-pagar, /financeiro/extrato); por exemplo span [data-categoria=cmxkucfyv03td7draix37zrnc] "Materiais e peças" |
| ROBO-23 | Baixa | contraste ruim | texto na cor #7c838e | 3,82:1 (mínimo 4,5:1) sobre #ffffff: 3 texto(s) em 1 tela(s) (/portal/chamados); por exemplo span "n" |
| ROBO-24 | Média | foco em modal | "Nova admissão" | ao abrir, o foco não entra no diálogo; em 1 tela(s): /admissoes |
| ROBO-25 | Média | foco em modal | "Nova ART" | ao abrir, o foco não entra no diálogo; em 1 tela(s): /arts |
| ROBO-26 | Média | foco em modal | "Novo" | o Esc não fecha o diálogo; em 1 tela(s): /clientes/[id] |
| ROBO-27 | Média | foco em modal | "Novo colaborador" | ao fechar com Esc, o foco vai para o início da página e não volta ao botão; em 1 tela(s): /colaboradores |
| ROBO-28 | Média | foco em modal | "Filtros" | o Esc não fecha o diálogo; em 1 tela(s): /colaboradores/[id]/editar |
| ROBO-29 | Média | foco em modal | "Novo grupo do ranking" | ao abrir, o foco não entra no diálogo; em 1 tela(s): /desempenho/configuracao |
| ROBO-30 | Média | foco em modal | "Nova premiação" | ao abrir, o foco não entra no diálogo; em 1 tela(s): /desempenho/premiacoes |
| ROBO-31 | Média | foco em modal | "Novo documento" | ao abrir, o foco não entra no diálogo; em 1 tela(s): /documentos-empresa |
| ROBO-32 | Média | foco em modal | "Filtros" | ao fechar com Esc, o foco vai para o início da página e não volta ao botão; em 1 tela(s): /equipamentos/[id] |
| ROBO-33 | Média | foco em modal | "Nova contagem" | ao abrir, o foco não entra no diálogo; em 1 tela(s): /estoque/contagens |
| ROBO-34 | Média | foco em modal | "Nova licitação" | ao abrir, o foco não entra no diálogo; em 1 tela(s): /licitacoes |
| ROBO-35 | Média | foco em modal | "Adicionar" | com Tab, o foco sai do diálogo aberto (não fica preso); em 2 tela(s): /orcamentos/[id], /ordens/[id] |
| ROBO-36 | Média | foco em modal | "Adicionar" | ao fechar com Esc, o foco vai para o início da página e não volta ao botão; em 2 tela(s): /orcamentos/[id], /ordens/[id] |

## Todas as verificações

### botão sem nome (só ícone)

- falhou **ROBO-06** · button[type=button] [role=combobox] [aria-haspopup=listbox] ícone chevron-down "Clínica Vitta — Clínica Vitta Diagnóstic": em 1 tela(s): /contratos/[id]/editar
- falhou **ROBO-07** · button[type=button] [role=combobox] [aria-haspopup=listbox] ícone chevron-down "Selecione o cliente": em 1 tela(s): /contratos/novo
- falhou **ROBO-08** · button ícone chevron-left: em 1 tela(s): /contratos/relatorio
- falhou **ROBO-09** · button ícone chevron-right: em 1 tela(s): /contratos/relatorio

### link sem nome (só ícone)

- falhou **ROBO-10** · a para /clientes/:id: em 1 tela(s): /clientes

### campo sem rótulo

- falhou **ROBO-11** · input [data-campo=quantidade]: em 1 tela(s): /compras/pedidos/novo
- falhou **ROBO-12** · input [data-campo=unidade]: em 1 tela(s): /compras/pedidos/novo
- falhou **ROBO-13** · input: em 1 tela(s): /configuracoes/portal
- falhou **ROBO-14** · input[type=number]: em 1 tela(s): /contratos/relatorio
- falhou **ROBO-15** · input[type=file] [data-arquivo-conversa=true]: em 1 tela(s): /equipes/app-colaborador
- falhou **ROBO-16** · input[type=file] [data-arquivo-setor=true]: em 1 tela(s): /equipes/app-colaborador

### lista de opções sem rótulo

- falhou **ROBO-17** · select "Janeiro Fevereiro Março Abril Maio Junho": em 1 tela(s): /contratos/relatorio
- falhou **ROBO-18** · select "Todos status do mês Concluído Em andamen": em 1 tela(s): /contratos/relatorio

### resumo

- ok · telas e diálogos: 190 telas examinadas e 43 diálogos abertos

### contraste ruim

- falhou **ROBO-19** · texto na cor #8a94a6: 2,62:1 a 3,05:1 (mínimo 4,5:1) sobre #ffffff, #f7f8fa, #fafbfc, #fbeae8, #e6f2f5, #f0f6f8: 272 texto(s) em 73 tela(s) (/calendario, /clientes/novo, /colaboradores/[id]/editar, /colaboradores/novo e mais 69); por exemplo span "Cliente"; span "Tipo de OS"; span "Todos os locais"; span "Técnico"
- falhou **ROBO-20** · texto na cor #64748b: 4,08:1 a 4,21:1 (mínimo 4,5:1) sobre #f0f1f3, #ebeef1: 10 texto(s) em 2 tela(s) (/financeiro/medicoes, /financeiro/notas-fiscais); por exemplo span [data-categoria=sem-cadastro] "Contrato (sem cadastro)"
- falhou **ROBO-21** · texto na cor #15803d: 3,78:1 a 4,38:1 (mínimo 4,5:1) sobre #e3efe9, #e8f2ec, #e4dfd7: 9 texto(s) em 3 tela(s) (/financeiro/competencia, /financeiro/contas-receber, /financeiro/extrato); por exemplo span [data-categoria=cmxkucfyt03tb7draqzexva6g] "Serviços avulsos"
- falhou **ROBO-22** · texto na cor #b45309: 3,8:1 a 4,23:1 (mínimo 4,5:1) sobre #f3eae4, #f4dbd2: 4 texto(s) em 3 tela(s) (/financeiro/competencia, /financeiro/contas-pagar, /financeiro/extrato); por exemplo span [data-categoria=cmxkucfyv03td7draix37zrnc] "Materiais e peças"
- falhou **ROBO-23** · texto na cor #7c838e: 3,82:1 (mínimo 4,5:1) sobre #ffffff: 3 texto(s) em 1 tela(s) (/portal/chamados); por exemplo span "n"

### foco em modal

- falhou **ROBO-24** · "Nova admissão": ao abrir, o foco não entra no diálogo; em 1 tela(s): /admissoes
- falhou **ROBO-25** · "Nova ART": ao abrir, o foco não entra no diálogo; em 1 tela(s): /arts
- falhou **ROBO-26** · "Novo": o Esc não fecha o diálogo; em 1 tela(s): /clientes/[id]
- falhou **ROBO-27** · "Novo colaborador": ao fechar com Esc, o foco vai para o início da página e não volta ao botão; em 1 tela(s): /colaboradores
- falhou **ROBO-28** · "Filtros": o Esc não fecha o diálogo; em 1 tela(s): /colaboradores/[id]/editar
- falhou **ROBO-29** · "Novo grupo do ranking": ao abrir, o foco não entra no diálogo; em 1 tela(s): /desempenho/configuracao
- falhou **ROBO-30** · "Nova premiação": ao abrir, o foco não entra no diálogo; em 1 tela(s): /desempenho/premiacoes
- falhou **ROBO-31** · "Novo documento": ao abrir, o foco não entra no diálogo; em 1 tela(s): /documentos-empresa
- falhou **ROBO-32** · "Filtros": ao fechar com Esc, o foco vai para o início da página e não volta ao botão; em 1 tela(s): /equipamentos/[id]
- falhou **ROBO-33** · "Nova contagem": ao abrir, o foco não entra no diálogo; em 1 tela(s): /estoque/contagens
- falhou **ROBO-34** · "Nova licitação": ao abrir, o foco não entra no diálogo; em 1 tela(s): /licitacoes
- falhou **ROBO-35** · "Adicionar": com Tab, o foco sai do diálogo aberto (não fica preso); em 2 tela(s): /orcamentos/[id], /ordens/[id]
- falhou **ROBO-36** · "Adicionar": ao fechar com Esc, o foco vai para o início da página e não volta ao botão; em 2 tela(s): /orcamentos/[id], /ordens/[id]

