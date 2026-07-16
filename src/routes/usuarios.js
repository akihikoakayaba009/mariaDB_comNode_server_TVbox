// src/routes/usuarios.js
import { Router } from 'express';
import { body, validationResult } from 'express-validator';
import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

/**
 * POST /api/usuarios      – cadastro (público)
 */
router.post(
  '/',
  body('nome').isString().isLength({ min: 2 }),
  body('email').isEmail(),
  body('senha').isLength({ min: 6 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty())
      return res.status(400).json({ errors: errors.array() });

    const { nome, email, senha } = req.body;

    // verifica e‑mail duplicado
    const [exist] = await pool.execute(
      'SELECT id FROM usuarios WHERE email = ?',
      [email]
    );
    if (exist.length) return res.status(409).json({ message: 'E‑mail já cadastrado' });

    const hash = await bcrypt.hash(senha, 10);
    const [result] = await pool.execute(
      'INSERT INTO usuarios (nome,email,senha_hash) VALUES (?,?,?)',
      [nome, email, hash]
    );

    const [rows] = await pool.execute(
      'SELECT id,nome,email,telefone,endereco,criado_em,atualizado_em FROM usuarios WHERE id = ?',
      [result.insertId]
    );

    res.status(201).json(rows[0]);
  }
);

/**
 * GET /api/usuarios              – listar (apenas admin; aqui aberto)
 */
router.get('/', authenticate, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT id,nome,email,telefone,endereco,criado_em,atualizado_em FROM usuarios`
  );
  res.json(rows);
});

/**
 * GET /api/usuarios/:id          – buscar por id
 */
router.get('/:id', authenticate, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT id,nome,email,telefone,endereco,criado_em,atualizado_em FROM usuarios WHERE id = ?`,
    [req.params.id]
  );
  if (!rows.length) return res.status(404).json({ message: 'Usuário não encontrado' });
  res.json(rows[0]);
});

/**
 * PUT /api/usuarios/:id          – atualizar (apenas o próprio usuário)
 */
router.put(
  '/:id',
  authenticate,
  body('nome').optional().isString(),
  body('email').optional().isEmail(),
  async (req, res) => {
    if (Number(req.params.id) !== req.userId)
      return res.status(403).json({ message: 'Não autorizado' });

    const { nome, email } = req.body;
    const fields = [];
    const values = [];

    if (nome) {
      fields.push('nome = ?');
      values.push(nome);
    }
    if (email) {
      fields.push('email = ?');
      values.push(email);
    }
    if (!fields.length) return res.status(400).json({ message: 'Nenhum campo para atualizar' });

    values.push(req.params.id);
    await pool.execute(
      `UPDATE usuarios SET ${fields.join(', ')}, atualizado_em = CURRENT_TIMESTAMP WHERE id = ?`,
      values
    );

    const [rows] = await pool.execute(
      `SELECT id,nome,email,telefone,endereco,criado_em,atualizado_em FROM usuarios WHERE id = ?`,
      [req.params.id]
    );
    res.json(rows[0]);
  }
);

/**
 * DELETE /api/usuarios/:id       – excluir (apenas o próprio usuário)
 */
router.delete('/:id', authenticate, async (req, res) => {
  if (Number(req.params.id) !== req.userId)
    return res.status(403).json({ message: 'Não autorizado' });

  await pool.execute('DELETE FROM usuarios WHERE id = ?', [req.params.id]);
  res.status(204).send();
});

export default router;
