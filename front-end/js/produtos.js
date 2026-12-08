var produtos = {};
var carrinho = null;

class Carrinho {
    constructor() {
        this.produtoQtd = {};
        this.backdrop = document.getElementById("backdrop");
        this.carrinhoSidebar = document.getElementById('carrinho');
        this.carrinhoContainer = document.getElementById('cart-container');
        this.carrinhoBtn = document.getElementById('cart-btn');
        this.total = document.getElementById('total-price');
    }

    abrir() {
        this.backdrop.style.display = 'block';
        this.carrinhoSidebar.classList.add('open');
    }

    fechar() {
        this.backdrop.style.display = 'none';
        this.carrinhoSidebar.classList.remove('open');
    }

    calcularTotal() {
        let total = 0;
        Object.entries(this.produtoQtd).forEach(([id, quantidade]) => {
            const produto = produtos[id];
            if (produto)
                total += produto.preco * quantidade;
        });
        return total;
    }

    addProduto(produtoId) {
        if (produtos[produtoId]) {
            this.produtoQtd[produtoId] = (this.produtoQtd[produtoId] || 0) + 1;
            this.atualizarCarrinho();
            mostrarFeedbackCarrinho("Produto adicionado ao carrinho!");
        } else {
            console.error(`Produto com ID ${produtoId} não encontrado.`);
        }

        console.log(`Produto com ID ${produtoId} adicionado ao carrinho.`);
    }

    removeProduto(produtoId) {
        this.produtoQtd[produtoId] = (this.produtoQtd[produtoId] || 0) - 1;
        if (this.produtoQtd[produtoId] <= 0)
            delete this.produtoQtd[produtoId];
        this.atualizarCarrinho();
        mostrarFeedbackCarrinho("Produto removido do carrinho!");
        console.log(`Produto com ID ${produtoId} removido do carrinho.`);
    }

    limpar() {
        this.produtoQtd = {};
        this.atualizarCarrinho();
    }

    atualizarCarrinho() {
        var qtd = 0;

        this.carrinhoContainer.innerHTML = '';
        Object.entries(carrinho.produtoQtd).map(([id, quantidade]) => {
            const produto = produtos[id];
            if (produto) {
                this.carrinhoContainer.innerHTML += `
                    <div class="produto-card">
                        <div class="produto-info">
                            <h3>${produto.nome}</h3>
                            <p>R$${produto.preco.toFixed(2)}</p>
                        </div>
                        <div class="produto-footer">
                            <button onclick="removeProduto(${produto.idProduto})" class="btn-icon btn-remove">
                                <span class="material-symbols-outlined">remove</span>
                            </button>
                            <span>${quantidade}</span>
                            <button onclick="addProduto(${produto.idProduto})" class="btn-icon btn-add">
                                <span class="material-symbols-outlined">add</span>
                            </button>
                        </div>
                    </div>
                `;

                qtd += quantidade;
            }
        });

        this.total.innerHTML = `R$${this.calcularTotal().toFixed(2)}`;
        this.carrinhoBtn.setAttribute('data-count', qtd);
    }
}

function removeProduto(produtoId) {
    carrinho.removeProduto(produtoId);
}

function addProduto(produtoId) {
    carrinho.addProduto(produtoId);
}

function adicionarNotificacao(mensagem, tipo, link = null) {
    const container = document.getElementById("pedido-container");
    var btn = document.getElementById("pedido-btn");
    // document.getElementById("sem-pedidos").style.display = "none";

    const icone = tipo === "promocao"
        ? "sell"
        : "notification_important";

    const notificacao = document.createElement("div");
    notificacao.className = "pedido-content";

    const conteudo = document.createElement("div");
    conteudo.className = "pedido-content";

    const icon = document.createElement("span");
    icon.className = "material-symbols-outlined";
    icon.textContent = icone;

    const texto = document.createElement("p");
    texto.textContent = mensagem;

    conteudo.appendChild(icon);
    conteudo.appendChild(texto);

    if (link) {
        const a = document.createElement("a");
        a.href = link;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.appendChild(conteudo);
        notificacao.appendChild(a);
    } else {
        notificacao.appendChild(conteudo);
    }

    container.insertAdjacentElement("afterbegin", notificacao);

    const qtd = parseInt(btn.getAttribute("data-count")) || 0;
    btn.setAttribute("data-count", qtd + 1);

    // Exibir a área de notificações
    const semPedidos = document.getElementById("sem-pedidos");
    if (semPedidos) {
        semPedidos.style.display = "none";
    }
}

async function consumirSubscription(query, variables, callback, signal) {
    const response = await fetch("http://localhost:8000/graphql", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Accept": "text/event-stream"
        },
        body: JSON.stringify({
            query,
            variables
        }),
        signal
    });

    if (!response.ok) {
        throw new Error(`Erro na subscription: ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");

    let buffer = "";

    while (true) {
        const { done, value } = await reader.read();

        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // Separar eventos completos, preservando fragmentos
        const eventos = buffer.split(/\r?\n\r?\n/);
        buffer = eventos.pop();

        for (const evento of eventos) {
            const tipo = evento.match(/^event:\s*(.+)$/m)?.[1];

            if (tipo === "next") {
                const linha = evento
                    .split(/\r?\n/)
                    .find(linha => linha.startsWith("data:"));

                if (!linha) continue;

                const resultado = JSON.parse(
                    linha.replace(/^data:\s?/, "")
                );

                if (resultado.errors) {
                    console.error("Erro GraphQL:", resultado.errors);
                    continue;
                }

                if (resultado.data) {
                    callback(resultado.data);
                }
            }

            if (tipo === "error") {
                console.error("Erro na subscription:", evento);
            }
        }
    }
}

function setupSSE(pedido_id) {
    const semPedidos = document.getElementById("sem-pedidos");

    if (semPedidos) {
        semPedidos.style.display = "none";
    }

    const query = `
        subscription PedidoStatus($pedidoId: Int!) {
            pedidoStatus(pedidoId: $pedidoId) {
                status
                message
                link
            }
        }
    `;

    consumirSubscription(query, { pedidoId: pedido_id }, (data) => {
        const statusData = data?.pedidoStatus;
        if (!statusData) return;
        adicionarNotificacao(statusData.message, "pedido", statusData.link);
        }
    ).catch((error) => {
        console.error("Erro no SSE:", error);
    });
}

let controllerPromocoes = null;

function setupPromocoesSSE(email) {
    if (controllerPromocoes)
        return;

    controllerPromocoes = new AbortController();
    
    const query = `
        subscription Promocoes($email: String!) {
            promocoes(email: $email) {
                nome
                categoria
                desconto
            }
        }
    `;

    consumirSubscription(query, { email: email }, (data) => {
        const promocaoData = data?.promocoes;
        if (!promocaoData) return;
        const mensagem = `Promoção: ${promocaoData.categoria} - ${promocaoData.desconto}% de desconto em ${promocaoData.nome}!`;
        adicionarNotificacao(mensagem, "promocao");
    }, controllerPromocoes.signal
    )
    .catch((error) => {
        if (error.name !== "AbortError")
            console.error("Erro no SSE das promoções:", error);
    });
}

function fazerPedido() {
    if (Object.keys(carrinho.produtoQtd).length === 0) {
        alert('O carrinho está vazio. Adicione produtos antes de fazer o pedido.');
        return;
    }

    var url = `http://localhost:8000/graphql`;
    var headers = new Headers({'Content-Type': 'application/json'});

    var data = {
        produtos: Object.entries(carrinho.produtoQtd).map(([id, quantidade]) => {
            return {
                idProduto: produtos[id].idProduto,
                nome: produtos[id].nome,
                quantidade: quantidade,
                preco: produtos[id].preco
            };
        })
    };

    fetch(url, { method: 'POST', headers: headers, body: JSON.stringify({
        query: `
            mutation CriarPedido($produtos: [PedidoInput!]!) {
                criarPedido(produtos: $produtos) {
                    pedidoId
                    status
                    message
                }
            }
        `,
        variables: { produtos: data.produtos }
    })})
        .then(response => response.json())
        .then(res => {
            console.log(res);
            const pedido = res?.data?.criarPedido;
            carrinho.limpar();
            setupSSE(pedido.pedidoId);
        })
        .catch(error => {
            console.error('Erro ao fazer pedido:', error);
        });
}

function displayProdutos(produtos) {
    if (!Array.isArray(produtos)) {
        console.error('O parâmetro "produtos" deve ser um array.');
        return;
    }
    
    var produtosContainer = document.getElementById('product-list');
    produtosContainer.innerHTML = '<h2 class="col-12">Produtos</h2>';
    
    produtos.forEach(function(produto) {
        produtosContainer.innerHTML += `
            <div class="produto col-md-4">
                <div class="produto-card">
                    <div class="produto-info">
                        <h3>${produto.nome}</h3>
                        <p>R$${produto.preco.toFixed(2)}</p>
                    </div>
                    <div class="produto-footer">
                        <button onclick="removeProduto(${produto.idProduto})" class="btn-icon btn-remove">
                            <span class="material-symbols-outlined">remove</span>
                        </button>
                        <button onclick="addProduto(${produto.idProduto})" class="btn-icon btn-add">
                            <span class="material-symbols-outlined">add</span>
                        </button>
                    </div>
                </div>
            </div>
        `;
    });
}

function getProdutos() {
    var url = `http://localhost:8000/graphql`;
    var headers = new Headers({'Content-Type': 'application/json'});

    fetch(url, { method: 'POST', headers: headers, body: JSON.stringify({
        query: `
            query ListarProdutos {
                produtos {
                    idProduto
                    nome
                    preco
                }
            }
        `
    })})
        .then(response => response.json())
        .then(res => {
            console.log(res);
            var list = res?.data?.produtos || [];
            displayProdutos(list);

            list.forEach(function(produto) {
                produtos[produto.idProduto] = produto;
            });
        })
        .catch(error => {
            console.error('Erro ao buscar produtos:', error);
        });
}

document.addEventListener('DOMContentLoaded', function() {
    carrinho = new Carrinho();
    getProdutos();
});

let feedbackTimeout;

function mostrarFeedbackCarrinho(mensagem) {
    const feedback = document.getElementById("cart-feedback");
    const botaoCarrinho = document.getElementById("cart-btn");

    if (!feedback || !botaoCarrinho) return;

    feedback.textContent = mensagem;
    feedback.classList.add("show");

    clearTimeout(feedbackTimeout);
    feedbackTimeout = setTimeout(() => {
        feedback.classList.remove("show");
    }, 2000);

    // Reinicia a animação do carrinho
    botaoCarrinho.classList.remove("cart-bounce");
    void botaoCarrinho.offsetWidth;
    botaoCarrinho.classList.add("cart-bounce");
}