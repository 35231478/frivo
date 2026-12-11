# Cadastros iguais ao Field: o que cada clique faz

Paridade dos cadastros do operacional com o Field Control: **Clientes** (com Localizações e Contatos), **Equipamentos**
e **Equipes** (Colaboradores e Grupos de permissão). A OS, as Atividades e os Orçamentos são de outra frente
(`passagem.md` e `cliques.md`); o Calendário não muda.

Regras do pedido (11/12): a mesma ordem, os mesmos campos e o mesmo caminho do Field, com a casca do Frivo. Cada botão
funciona de verdade. **Arquivar e Inativar não apagam**: o registro some da lista padrão e volta pelo filtro. A aba
Atendimento e o Histórico vêm dos registros reais e são só leitura. O que só o Frivo tem (PMOC, contratos, portal do
cliente, acessos por local, próxima manutenção) fica no lugar natural. Telas de gestão só no computador: os prints são
em 1366, com a empresa de demonstração; no celular, basta não quebrar. Os prints do Field não entram no repositório:
o Field vem descrito com palavras nossas.

"Ligado" quer dizer que o clique grava, busca ou leva aonde diz, conferido no navegador. Os testes estão citados.

## Clientes: a lista

PR da lista (parte C1). Prints: `prints/cadastros/c-antes-lista-1366.png`, `c-depois-lista-1366.png`,
`c-depois-filtros-1366.png` e `c-depois-mapa-1366.png`.

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Entrar | Clientes › Clientes no menu | Clientes no menu | Sim |
| Alto da lista | Importar, Exportar Excel, Customizados, Mapa, Colunas, Filtrar, Atualizar e Novo cliente | Importar, Exportar para o Excel (o rótulo evita as duas maiúsculas seguidas, regra do Frivo), Mapa, Colunas, Filtrar, Atualizar e Novo cliente, nessa ordem. **Customizados sem par**: o Frivo não tem cadastro de campos customizados | Sim (`clientes-lista-field`) |
| Importar | Importa clientes de outro sistema | Abre a importação por planilha (clientes, locais, contatos e equipamentos, na ordem certa). Só com `clientes.criar` | Sim |
| Exportar Excel | Baixa a planilha | Baixa o .xlsx de todos os clientes no formato da importação (editar e subir de novo atualiza, não duplica) | Sim |
| Mapa | Mostra os clientes no mapa | Abre a janela "Mapa dos clientes" com os locais (com coordenada) dos clientes que a lista mostra, com os mesmos filtros. Diz quantos clientes ficaram fora por não ter coordenada. O cartão de cada local leva ao cliente. Rota `GET /api/clientes/mapa`, só leitura | Sim |
| Colunas | Escolher e ordenar as colunas | O mesmo "Colunas" das tabelas do Frivo, agora no alto da tela: pesquisar, marcar, arrastar, Restaurar padrão; guardado por pessoa | Sim |
| Filtrar | Gaveta de filtros | A gaveta "Filtros" (a mesma da lista de OS): Segmento, Situação financeira (só inadimplentes) e **Arquivados**. Estrela de favorito, Limpar filtros. Os parâmetros do endereço são os de antes (links antigos valem) | Sim |
| Atualizar | Carrega a lista de novo | Igual, girando enquanto carrega | Sim |
| Novo cliente | Abre o cadastro novo | Abre `/clientes/novo` | Sim |
| Pesquisar | — (fica na gaveta) | A busca por nome, fantasia e CPF/CNPJ continua na faixa de cima da tabela, com as sugestões | Sim |
| Colunas da tabela | Nome, CPF/CNPJ, Primeira visita, Última visita, Total de visitas, Média…, Ações | Nome, CPF/CNPJ, **Primeira visita**, **Última visita**, **Total de visitas**, **Média de avaliação** e, do Frivo, Telefone. Segmento, Locais e OS ligam em Colunas | Sim |
| Primeira e Última visita, Total de visitas | Datas e contagem das visitas | Uma visita é uma atividade concluída de uma OS do cliente; o dia é o da conclusão (nas antigas sem essa data, o agendado). Sem visita: "-" e 0. Quem tem "Ver só os próprios" em OS conta só as OS dele | Sim |
| Ordenar pelas colunas | Setas em cada coluna | Nome, CPF/CNPJ, as três de visita (quem não tem visita fica no fim) e, em Colunas, Segmento, Locais e OS | Sim |
| Média de avaliação | A média das avaliações ("Não avaliado" quando não há) | A média das notas do aceite das OS, com quantas avaliações; sem nota, "—" | Sim |
| Selecionar (caixa da linha e da página) | Marca | Marca para as ações em lote | Sim |
| Ações da linha | Lápis abre o cliente | Visualização rápida, Editar (lápis) e Arquivar/Reativar | Sim |
| Paginação | "Por página" e "Exibindo 1-25 de 168", primeira, anterior, próxima, última | "Mostrando 1–8 de 8 clientes", por página (25, 50, 100) e os números das páginas | Sim |

**Arquivados:** no Frivo o cliente arquivado é o inativo de sempre (`ativo = false`): sai da lista padrão e volta pelo
filtro Arquivados; nada é apagado.

## Sem par no Frivo (cadastros)

- **Customizados** (campos customizados do cliente): o Frivo não tem esse cadastro.
