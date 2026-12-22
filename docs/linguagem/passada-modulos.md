# Passada de linguagem (6): módulos que faltavam

Data: 22/12/2026. Base: master. Módulos: Licitações, Frota, Obras, Folha e custo de pessoal, Estoque, Configurações e a tela do dono do Frivo.

As telas foram abertas de verdade na base de QA local, com os dados de demonstração da Polar Climatização, em 1440 e 390 px: 88 rotas, as gavetas de Nova licitação, Nova obra, Nova contagem e Novo modelo de encargos, e /admin/empresas com um usuário dono de demonstração. Para abrir as fichas, foram criados só na base local uma licitação, uma obra e uma contagem.

## Trocas

| Onde | Antes | Depois |
|---|---|---|
| Licitações, excluir | Não dá para desfazer. | Esta ação não pode ser desfeita. |
| Licitações, campo | Nossa proposta | Valor da proposta |
| Frota, inativar checklist | dá para reativar na aba Inativos | reativação na aba Inativos |
| Frota, ⓘ do veículo padrão | (37 palavras, com "dá para trocar") | Veículo do dia do colaborador. Vem preenchido nas OS dele (pode ser trocado na OS) e vale para o checklist obrigatório do app. Não é o responsável do cadastro do veículo. |
| Obras, Planilha de custo | "Sem planilha de custo" no cartão e logo abaixo | a linha do cartão fica só no Resumo |
| Obras, Entrega | "Nenhum equipamento na obra." duas vezes | Start-up: "Sem equipamentos para o start-up." |
| Estoque, separação | dá para separar no máximo o que falta / Não dá para separar mais do que o necessário | o máximo a separar é o que falta / A separação não pode passar do necessário |
| Estoque, material sem produto | …: não dá para separar/baixar/devolver. | … não pode ser separado/baixado/devolvido. |
| Estoque, preço por margem | Sem custo não dá para calcular pela margem | Sem custo, o preço não pode sair da margem |
| Estoque, ficha do produto | frase solta sob Dados fiscais | foi para a ⓘ de Dados fiscais |
| Folha, planilha de importação | se você marcar… / antes de você conferir… | com "atualizar existentes" marcado / antes da conferência da prévia e da confirmação |
| App do colaborador, OS de outro | Esta OS não está atribuída a você. / Esta OS não é sua. | Esta OS não está atribuída a este colaborador. / Esta OS é de outro colaborador. |
| Configurações, Módulos (ⓘ) | 28 palavras, "Nada é apagado" | duas frases; "Nada é excluído" |
| Configurações, Comissões, Orçamento, Marcadores, Pendências técnicas, Inter (ⓘ) | "dá para…", "não consegue", frases acima de 25 palavras | voz impessoal, frases curtas |
| Configurações, modelo de WhatsApp (exemplo) | Olá {{1}}, seu atendimento… | Olá, {{1}}. O atendimento… |
| Dono do Frivo, trilha | Admin (tirado da URL) | Administração |
| Dono do Frivo, inativar empresa | Ninguém da empresa consegue entrar até ser reativada. Nenhum dado é apagado. | O acesso da empresa fica bloqueado até a reativação. Nenhum dado é excluído. |

O teste de despoluição desceu: tom de 39 para 33 e frase longa de 24 para 20.

## Prints (dados de demonstração)

Em `docs/linguagem/prints/`: obra-custo, obra-entrega, estoque-dados-fiscais e admin-empresas (a trilha), cada um com `-antes-` e `-depois-`, em 1440 e 390. De licitacao-nova há o antes em 1440 e o depois em 1440 e 390.

## Foram por comentário, com a frase pronta

- `components/cadastros/cadastro-padrao.tsx` ("Não deu para…", "Não dá para excluir…"): o #1333 reescreve esse trecho.
- O subtítulo de /admin/empresas, "As empresas que usam o Frivo. Área só do dono do Frivo." → "Área do dono do Frivo.": o #1312 e o #1346 mexem nessa linha.

## Ficaram como estão

- "Status" na Frota: é a palavra do Field, a mesma das OS.
- "Nosso número" na integração do Itaú: é o termo do banco.
- "Start-up" na Entrega: é o termo do setor.
- "Projeto executivo" no exemplo de documento da obra: é um tipo de documento, não o nome do módulo.
- Na base local, o detalhe da contagem e Configurações › Contador deram erro 500 porque o banco estava sem colunas novas. Depois do `prisma db push` na base local, abriram normalmente. Não é defeito do código.
