// src/routes/categorias.js
import { Router } from 'express';
import { body, validationResult } from 'express-validator';
import { pool } from '../config/db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

/* LISTAR */
router.get('/', async (req, res) => {
  const [rows] = await pool.execute('SELECT * FROM categorias ORDER BY nome');
  res.json(rows);
});

/* CRIAR */
router.post(
  '/',
  authenticate,
  body('nome').isString().isLength({ min: 2 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { nome, descricao } = req.body;
    const [result] = await pool.execute(
      'INSERT INTO categorias (nome, descricao) VALUES (?, ?)',
      [nome, descricao || null]
    );
    const [rows] = await pool.execute('SELECT * FROM categorias WHERE id = ?', [result.insertId]);
    res.status(201).json(rows[0]);
  }
);

/* BUSCAR POR ID */
router.get('/:id', async (req, res) => {
  const [rows] = await pool.execute('SELECT * FROM categorias WHERE id = ?', [req.params.id]);
  if (!rows.length) return res.status(404).json({ message: 'Categoria não encontrada' });
  res.json(rows[0]);
});

/* ATUALIZAR */
router.put(
  '/:id',
  authenticate,
  body('nome').optional().isString(),
  async (req, res) => {
    const { nome, descricao } = req.body;
    const fields = [];
    const values = [];

    if (nome) { fields.push('nome = ?'); values.push(nome); }
    if (descricao !== undefined) { fields.push('descricao = ?'); values.push(descricao); }

    if (!fields.length) return res.status(400).json({ message: 'Nenhum campo para atualizar' });

    values.push(req.params.id);
    await pool.execute(`UPDATE categorias SET ${fields.join(', ')}, atualizado_em = CURRENT_TIMESTAMP WHERE id = ?`, values);
    const [rows] = await pool.execute('SELECT * FROM categorias WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  }
);

/* REMOVER */
router.delete('/:id', authenticate, async (req, res) => {
  await pool.execute('DELETE FROM categorias WHERE id = ?', [req.params.id]);
  res.status(204).send();
});

export default router;
