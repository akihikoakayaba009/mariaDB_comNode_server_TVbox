// src/routes/estoque.js
import { Router } from 'express';
import { body, validationResult } from 'express-validator';
import { pool } from '../config/db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

/* CONSULTAR quantidade */
router.get('/:produtoId', async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT quantidade FROM estoque WHERE produto_id = ?',
    [req.params.produtoId]
  );
  if (!rows.length) return res.status(404).json({ message: 'Estoque não encontrado' });
  res.json({ produto_id: Number(req.params.produtoId), quantidade: rows[0].quantidade });
});

/* ENTRADA (adicionar ao estoque) */
router.post(
  '/:produtoId/entrada',
  authenticate,
  body('quantidade').isInt({ gt: 0 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const delta = Number(req.body.quantidade);
    await pool.execute(
      `INSERT INTO estoque (produto_id, quantidade) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE quantidade = quantidade + ?`,
      [req.params.produtoId, delta, delta]
    );

    const [rows] = await pool.execute(
      'SELECT quantidade FROM estoque WHERE produto_id = ?',
      [req.params.produtoId]
    );
    res.json({ produto_id: Number(req.params.produtoId), quantidade: rows[0].quantidade });
  }
);

/* SAÍDA (subtrair do estoque) – usado internamente ao criar pedido */
router.post(
  '/:produtoId/saida',
  authenticate,
  body('quantidade').isInt({ gt: 0 }),
  async (req, res) => {
    const delta = -Number(req.body.quantidade);
    // Garantimos que não fique negativo
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const [stockRows] = await conn.execute(
        'SELECT quantidade FROM estoque WHERE produto_id = ? FOR UPDATE',
        [req.params.produtoId]
      );
      const atual = stockRows[0]?.quantidade ?? 0;
      if (atual + delta < 0) {
        await conn.rollback();
        return res.status(400).json({ message: 'Estoque insuficiente' });
      }

      await conn.execute(
        `INSERT INTO estoque (produto_id, quantidade) VALUES (?, 0)
         ON DUPLICATE KEY UPDATE quantidade = quantidade + ?`,
        [req.params.produtoId, delta]
      );

      await conn.commit();

      const [newRow] = await conn.execute(
        'SELECT quantidade FROM estoque WHERE produto_id = ?',
        [req.params.produtoId]
      );
      res.json({ produto_id: Number(req.params.produtoId), quantidade: newRow[0].quantidade });
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  }
);

export default router;
