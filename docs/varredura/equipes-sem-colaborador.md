# Montar equipes sem colaborador cadastrado

**Defeito:** na empresa nova, a lista de colaboradores dizia "Nenhum colaborador." e oferecia "Limpar filtros", sem filtro nenhum.

**Correção:** "Nenhum colaborador cadastrado." com o botão Novo colaborador, só para quem pode cadastrar. Com pessoas cadastradas e busca
sem resultado, a frase cita o termo pesquisado e "Limpar filtros" continua.

Teste: `anotacoes-01-12-equipes-ui`. Sem SQL.
