// src/routes/produtos.js
import { Router } from 'express';
import { body, validationResult, query } from 'express-validator';
import { pool } from '../config/db.js';
import { authenticate } from '../middleware/auth.js';
import { parsePagination } from '../utils/pagination.js';

const router = Router();

/* LISTAR (opcional filtro por categoria) */
router.get(
  '/',
  query('categoriaId').optional().isInt({ min: 1 }),
  async (req, res) => {
    const { limit, offset } = parsePagination(req);
    const categoriaId = req.query.categoriaId;
    let sql = 'SELECT * FROM produtos';
    const params = [];

    if (categoriaId) {
      sql += ' WHERE categoria_id = ?';
      params.push(categoriaId);
    }
    sql += ' ORDER BY nome LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const [rows] = await pool.execute(sql, params);
    res.json(rows);
  }
);

/* CRIAR */
router.post(
  '/',
  authenticate,
  body('sku').isString(),
  body('nome').isString(),
  body('preco').isFloat({ gt: 0 }),
  body('categoria_id').isInt({ min: 1 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const {
      sku,
      nome,
      descricao,
      preco,
      url_imagem,
      ativo = true,
      categoria_id,
    } = req.body;

    const [result] = await pool.execute(
      `INSERT INTO produtos (sku, nome, descricao, preco, url_imagem, ativo, categoria_id)
       VALUES (?,?,?,?,?, ?, ?)`,
      [sku, nome, descricao || null, preco, url_imagem || null, ativo ? 1 : 0, categoria_id]
    );

    const [rows] = await pool.execute('SELECT * FROM produtos WHERE id = ?', [result.insertId]);
    res.status(201).json(rows[0]);
  }
);

/* BUSCAR POR ID */
router.get('/:id', async (req, res) => {
  const [rows] = await pool.execute('SELECT * FROM produtos WHERE id = ?', [req.params.id]);
  if (!rows.length) return res.status(404).json({ message: 'Produto não encontrado' });
  res.json(rows[0]);
});

/* ATUALIZAR */
router.put(
  '/:id',
  authenticate,
  body('sku').optional().isString(),
  body('nome').optional().isString(),
  body('preco').optional().isFloat({ gt: 0 }),
  async (req, res) => {
    const fields = [];
    const values = [];

    const allowed = ['sku', 'nome', 'descricao', 'preco', 'url_imagem', 'ativo', 'categoria_id'];
    allowed.forEach((k) => {
      if (req.body[k] !== undefined) {
        fields.push(`${k} = ?`);
        values.push(req.body[k]);
      }
    });

    if (!fields.length) return res.status(400).json({ message: 'Nenhum campo para atualizar' });

    values.push(req.params.id);
    await pool.execute(`UPDATE produtos SET ${fields.join(', ')}, atualizado_em = CURRENT_TIMESTAMP WHERE id = ?`, values);

    const [rows] = await pool.execute('SELECT * FROM produtos WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  }
);

/* DELETAR */
router.delete('/:id', authenticate, async (req, res) => {
  await pool.execute('DELETE FROM produtos WHERE id = ?', [req.params.id]);
  res.status(204).send();
});

export default router;
