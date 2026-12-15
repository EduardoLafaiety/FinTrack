# API HTTP do FinTrack

O cliente consome `/api` na mesma origem. No desenvolvimento, o Vite encaminha essas requisições de `http://localhost:5173` para `http://127.0.0.1:3001`. Para inspecionar a API sem o navegador, use a segunda URL. Os tipos de retorno ficam em [shared/types.ts](../shared/types.ts). Os [testes de integração](../tests/test_api.py) também servem de exemplos executáveis.

## Convenções

- Use `Content-Type: application/json` quando houver corpo. O limite por requisição é 32 KiB. Sucessos retornam HTTP 200 e JSON, exceto o arquivo CSV.
- IDs são UUIDs. O servidor determina o titular pela sessão, inclusive durante buscas, exportações e validações de referências.
- Valores monetários viajam como inteiros em centavos. `12590` representa R$ 125,90. Valores e limites devem ser positivos e o saldo inicial pode ser negativo ou zero. A magnitude máxima por campo é R$ 999.999.999,99.
- Datas seguem `AAAA-MM-DD` e meses seguem `AAAA-MM`. O banco guarda dias civis como `DATE`. Para lançamentos e confirmações, a data de referência é a do fuso `America/Sao_Paulo` nos perfis cadastrados e 15/12/2026 na demonstração. A expiração das sessões segue sempre o relógio real.
- Um `PUT` substitui todos os campos editáveis. Para contas e categorias, inclua `archived`. Para recorrências, inclua `paused`. Alterações financeiras e de cadastros auxiliares retornam `{ "id": "…" }`, inclusive nas exclusões.

## Verificação da implantação

As duas consultas são públicas e não retornam dados de usuários.

| Método e rota | O que verifica |
| --- | --- |
| `GET /api/health` | Retorna `{"status":"ok"}` quando a API responde. Use nas sondagens periódicas da hospedagem. |
| `GET /api/ready` | Verifica a conexão com o PostgreSQL e o acesso à tabela `User`. Retorna `{"status":"ok"}` em caso de sucesso e HTTP 503 se a consulta falhar. |

## Acesso e perfil

| Método e rota | Corpo | Resultado |
| --- | --- | --- |
| `POST /auth/register` | `name`, `email`, `password` | Cria o perfil, as categorias iniciais e uma sessão. Retorna o usuário. |
| `POST /auth/login` | `email`, `password` | Abre uma sessão e retorna o usuário. |
| `POST /auth/demo` | — | Abre uma sessão nova para a demonstração deste navegador. No primeiro acesso, cria o espaço de Ana Lima. |
| `POST /auth/demo/reset` | — | Restaura os dados iniciais e o nome apenas na sessão de demonstração. Devolve o usuário. |
| `GET /auth/me` | — | Restaura o usuário da sessão atual. |
| `POST /auth/logout` | — | Revoga a sessão atual e limpa o cookie. Retorna `{ "ok": true }`. |
| `PUT /profile` | `name`, `email` | Atualiza e retorna o usuário. |
| `PUT /password` | `currentPassword`, `newPassword` | Confere a senha, revoga todas as sessões, abre uma nova e retorna o usuário. |

Somente cadastro, login e abertura da demonstração são públicos. O usuário retornado contém `id`, `name` e `email`. Na demonstração, inclui `demo: true`, usa e-mail fictício fixo e permite editar apenas o nome. Nomes admitem de 1 a 60 caracteres, e-mails até 254 e senhas de 8 a 128 caracteres.

O cookie `ft_session` contém um identificador aleatório de 256 bits. A sessão dura sete dias, com `HttpOnly`, `SameSite=Lax` e `Secure` em produção. O PostgreSQL guarda somente o SHA-256 do identificador. No navegador, requisições de escrita com origem divergente de `APP_ORIGIN` ou marcadas como `cross-site` são recusadas. Clientes de linha de comando podem omitir o cabeçalho `Origin`. Cadastro, login, troca de senha, abertura e restauração da demonstração têm limite de 12 requisições por minuto por IP e por rota, em memória.

O primeiro acesso à demonstração importa [os dados de Ana](../prisma/fintrack-demo.json) em uma transação e define também `ft_demo`, um cookie aleatório de acesso válido por 30 dias, restrito a `/api/auth/demo`. Ele tem os mesmos atributos de proteção da sessão. O logout encerra a sessão comum e preserva essa chave para reabrir o espaço pelo botão **Explorar demo**. Sem uma chave válida, o servidor cria outro espaço. O comando de restauração exige uma sessão ativa de demonstração, preserva o ID do perfil e substitui os registros financeiros por registros com novos IDs. Após a confirmação, recarregue os dados.

### Explorar a demonstração pelo terminal

Com a API no ar e as migrações aplicadas, execute no Bash usando um arquivo temporário para os cookies. A demonstração dispensa `db:seed`. No PowerShell, as mesmas chamadas funcionam com `curl.exe`, ajustando a sintaxe das variáveis e das aspas.

```bash
api=http://127.0.0.1:3001/api
cookie=$(mktemp)
trap 'rm -f "$cookie"' EXIT
curl -sS -c "$cookie" -X POST "$api/auth/demo"
curl -sS -b "$cookie" "$api/summary?month=2026-12"
curl -sS -b "$cookie" "$api/accounts?month=2026-12"
curl -sS -b "$cookie" "$api/categories"
curl -sS -b "$cookie" "$api/transactions?type=EXPENSE&pageSize=3"
curl -sS -b "$cookie" -X POST "$api/auth/logout"
```

## Contas e categorias

| Rotas | Campos editáveis |
| --- | --- |
| `GET /accounts`, `POST /accounts`, `PUT /accounts/:id` | `name`, `type` e `initialBalance` |
| `GET /categories`, `POST /categories`, `PUT /categories/:id` | `name`, `type`, `icon` e `color` |

As listagens incluem itens arquivados. `GET /accounts` inclui o saldo atual em `balance`. Com `GET /accounts?month=2026-12`, o saldo usa apenas lançamentos efetivados até o fim de dezembro. Os tipos de conta são `CHECKING`, `SAVINGS`, `CASH`, `INVESTMENT` e `OTHER`. A categoria é de receita (`INCOME`) ou despesa (`EXPENSE`), com tipo imutável. Informe a cor como `#D2FF00` e o identificador de ícone como `shopping-cart`. Consulte os [ícones da interface](../src/manage/labels.ts).

O arquivamento pausa as recorrências ligadas ao item. Restaurá-lo mantém a pausa até uma retomada explícita. Edições no histórico ou em um orçamento existente podem manter a referência arquivada. Novos vínculos exigem itens ativos.

`DELETE /categories/:id` aceita corpo vazio quando não há vínculos. Se houver lançamentos, recorrências ou orçamentos vinculados, envie `{ "replacementId": "<UUID>" }` com outra categoria ativa do titular e do mesmo tipo. A API move todos os vínculos e exclui a categoria em uma única transação. Se as duas categorias tiverem limites no mesmo mês, a API devolve 400 em `fields.replacementId` e preserva todos os registros.

## Movimentações, extrato e relatórios

| Método e rota | Resultado |
| --- | --- |
| `POST /transactions` | Registra uma movimentação efetivada. |
| `GET /transactions/:id` | Devolve o lançamento do titular, inclusive IDs das contas e da categoria. |
| `PUT /transactions/:id` | Substitui os dados do lançamento e recalcula seus efeitos nas consultas seguintes. |
| `DELETE /transactions/:id` | Remove o lançamento, incluindo ambos os efeitos em uma transferência. |
| `GET /transactions` | Retorna `items` da página, `total` de registros e somas `income` e `expense` de toda a seleção. |
| `GET /transactions/export` | Exporta toda a seleção com os mesmos filtros do histórico. |
| `GET /summary?month=2026-12` | Retorna indicadores e séries do mês. O filtro opcional `accountId` restringe todos os cálculos e lançamentos à conta indicada. |

Uma despesa de R$ 150,00 usa o corpo abaixo. Substitua os UUIDs pelos da sua conta e categoria. Para uma receita, use `INCOME` e uma categoria de receita. A descrição tem de 1 a 160 caracteres.

```json
{
  "type": "EXPENSE",
  "accountId": "8640b315-293a-47fd-90a6-df0aaab79b30",
  "categoryId": "13e92a48-b6f3-4697-ab88-07d5bd524849",
  "description": "Supermercado",
  "date": "2026-03-14",
  "amount": 15000
}
```

Uma transferência usa contas distintas de um mesmo titular, sem categoria. A descrição é opcional.

```json
{
  "type": "TRANSFER",
  "accountId": "8640b315-293a-47fd-90a6-df0aaab79b30",
  "destinationId": "422c7ca7-40d2-41a2-920c-311fd5d9cc38",
  "date": "2026-03-14",
  "amount": 10000
}
```

### Filtros combináveis

- `from` e `to` delimitam o intervalo inclusivo. Ambos são opcionais.
- `accountId` fornece o extrato da conta. Numa transferência, `destinationId` indica entrada e `accountId` indica saída.
- `categoryId` filtra uma categoria e `type` aceita `INCOME`, `EXPENSE` ou `TRANSFER`.
- `search` procura um trecho literal da descrição, sem distinguir maiúsculas de minúsculas.
- `page` começa em 1 e `pageSize` em 10, com máximo de 100 itens por página. A ordenação é por data, criação e UUID decrescentes. A exportação ignora a paginação.

Exemplo de busca por despesas de mercado na segunda página de março de 2026

```http
GET /api/transactions?from=2026-03-01&to=2026-03-31&type=EXPENSE&search=mercado&page=2&pageSize=10
```

O CSV usa UTF-8 com BOM, linhas CRLF, separador ponto e vírgula, data ISO e valor positivo em reais com duas casas decimais. A coluna Tipo determina o efeito financeiro. Campos com aspas, quebras de linha ou separador ficam entre aspas duplas, com aspas internas duplicadas. Textos iniciados por `=`, `+`, `-` ou `@` recebem apóstrofo para reduzir o risco de execução de fórmulas em planilhas.

```csv
Data;Tipo;Descrição;Conta;Destino;Categoria;Valor (R$)
2026-03-14;Despesa;Supermercado;Conta principal;;Alimentação;150,00
2026-03-14;Transferência;;Conta principal;Carteira;;100,00
```

### Indicadores

- `balance` soma os saldos iniciais e os efeitos das movimentações efetivadas até o fechamento do mês. Contas arquivadas continuam no consolidado.
- `daily` contém pares `{ date, balance }` ordenados pelo dia civil, em centavos. Há um ponto no dia 01 e outro em cada dia com atividade. Cada ponto inclui todas as movimentações da data. Transferir entre contas gera um ponto sem variação no consolidado e efeitos opostos nas séries individuais.
- `income`, `expense`, `spending` (despesas por categoria) e `recent` (até cinco movimentações) refletem apenas o mês selecionado.
- `monthly` contém receitas e despesas de seis meses em ordem cronológica até a competência escolhida. Os meses sem atividade aparecem zerados. Transferências ficam fora dos totais de receitas e despesas.

## Orçamentos e recorrências

| Rotas | Corpo ou filtro |
| --- | --- |
| `GET /budgets?month=2026-03` | Devolve cada limite com `spent`, total de despesas efetivadas na categoria e no mês. |
| `POST /budgets`, `PUT /budgets/:id` | `categoryId` de despesa, `month` e `limit`. Um orçamento por mês e categoria. |
| `DELETE /budgets/:id` | Exclui somente o limite. |
| `GET /recurrences` | Lista por pausa e próximo vencimento. |
| `POST /recurrences`, `PUT /recurrences/:id` | `type` de receita ou despesa, `accountId`, `categoryId`, `description`, `amount`, `frequency` e `nextDate`. |
| `POST /recurrences/:id/confirm` | Envie `{ "date": "2026-03-14" }` com o vencimento exibido. Retorna o ID da movimentação. |

A frequência aceita `WEEKLY`, `MONTHLY` e `YEARLY`. Uma previsão passa a contar somente quando confirmada no vencimento ou depois dele. A confirmação avança um vencimento por vez. Um dia inexistente cai no último dia válido do mês e o cálculo seguinte usa o dia de referência original. A edição redefine essa referência somente se mudar `nextDate`.

O par recorrência e vencimento identifica a ocorrência. Reenviar a mesma confirmação devolve o ID anterior, inclusive se a data contábil tiver sido editada. Excluir a movimentação mantém o calendário avançado e impede reconfirmar o vencimento excluído. Uma edição de recorrência deve manter `nextDate` após a última confirmação.

## Erros

A resposta contém `message` e, quando aplicável, `fields` com as mensagens por campo.

```json
{
  "message": "Confira os dados informados.",
  "fields": { "amount": "O valor precisa ser maior que zero." }
}
```

| HTTP | Significado |
| --- | --- |
| 400 | Campos inválidos ou regra de negócio violada |
| 401 | Login inválido ou sessão ausente ou expirada |
| 403 | Origem não permitida, restauração fora da demonstração ou troca de senha na demonstração |
| 404 | Registro inexistente ou pertencente a outro usuário |
| 409 | Duplicidade, recorrência em pausa ou vencimento desatualizado |
| 413 | Corpo da requisição acima de 32 KiB |
| 429 | Limite de tentativas alcançado |
| 500 | Falha operacional registrada pelo servidor |
