// src/server.js
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.js';
import usuariosRoutes from './routes/usuarios.js';
import categoriasRoutes from './routes/categorias.js';
import produtosRoutes from './routes/produtos.js';
import estoqueRoutes from './routes/estoque.js';
import pedidosRoutes from './routes/pedidos.js';

dotenv.config();

const app = express();
app.use(helmet());                // cabeçalhos de segurança
app.use(cors());                  // ajuste conforme necessidade de front‑end
app.use(express.json());          // parse de bodies JSON
app.use(express.urlencoded({ extended: true }));

// ----------- Rotas ----------
app.use('/api/auth', authRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/categorias', categoriasRoutes);
app.use('/api/produtos', produtosRoutes);
app.use('/api/estoque', estoqueRoutes);
app.use('/api/pedidos', pedidosRoutes);

// ----------- 404 ----------
app.use((req, res) => {
  res.status(404).json({ message: 'Rota não encontrada' });
});

// ----------- Tratamento de erro genérico ----------
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ message: 'Erro interno do servidor' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 API rodando em http://localhost:${PORT}`);
});
