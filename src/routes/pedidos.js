// src/routes/pedidos.js
import { Router } from 'express';
import { body, validationResult } from 'express-validator';
import { pool } from '../config/db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

/**
 * POST /api/pedidos
 * body: { itens: [{ produto_id, quantidade }, ...] }
 * - Verifica estoque
 * - Cria pedido, linhas de pedido_itens, total
 * - Deduz estoque
 */
router.post(
  '/',
  authenticate,
  body('itens').isArray({ min: 1 }),
  body('itens.*.produto_id').isInt({ min: 1 }),
  body('itens.*.quantidade').isInt({ min: 1 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const itens = req.body.itens;
    const conn = await pool.getConnection();

    try {
      await conn.beginTransaction();

      // ---------- 1️⃣ Verifica estoque ----------
      for (const i of itens) {
        const [stockRows] = await conn.execute(
          'SELECT quantidade FROM estoque WHERE produto_id = ? FOR UPDATE',
          [i.produto_id]
        );
        const quantidadeAtual = stockRows[0]?.quantidade ?? 0;
        if (quantidadeAtual < i.quantidade) {
          await conn.rollback();
          return res.status(400).json({
            message: `Estoque insuficiente para o produto ${i.produto_id}`,
          });
        }
      }

      // ---------- 2️⃣ Cria pedido ----------
      const [pedidoRes] = await conn.execute(
        'INSERT INTO pedidos (usuario_id, status, total) VALUES (?, "ABERTO", 0)',
        [req.userId]
      );
      const pedidoId = pedidoRes.insertId;
      let total = 0;

      // ---------- 3️⃣ Insere itens e deduz estoque ----------
      for (const i of itens) {
        // preço atual do produto
        const [prodRows] = await conn.execute(
          'SELECT preco FROM produtos WHERE id = ?',
          [i.produto_id]
        );
        const preco = prodRows[0].preco;
        const subtotal = Number(preco) * i.quantidade;
        total += subtotal;

        // linha do pedido
        await conn.execute(
          `INSERT INTO pedido_itens (pedido_id, produto_id, quantidade, preco_unitario)
           VALUES (?,?,?,?)`,
          [pedidoId, i.produto_id, i.quantidade, preco]
        );

        // diminui estoque
        await conn.execute(
          'UPDATE estoque SET quantidade = quantidade - ? WHERE produto_id = ?',
          [i.quantidade, i.produto_id]
        );
      }

      // ---------- 4️⃣ Atualiza total ----------
      await conn.execute('UPDATE pedidos SET total = ? WHERE id = ?', [total, pedidoId]);

      await conn.commit();

      // ---------- 5️⃣ Retorna o pedido completo ----------
      const [pedidoRows] = await conn.execute('SELECT * FROM pedidos WHERE id = ?', [pedidoId]);
      const pedido = pedidoRows[0];

      const [itensRows] = await conn.execute(
        `SELECT pi.id, pi.produto_id, pi.quantidade, pi.preco_unitario,
                (pi.quantidade * pi.preco_unitario) AS subtotal,
                p.nome AS produto_nome
         FROM pedido_itens pi
         JOIN produtos p ON pi.produto_id = p.id
         WHERE pi.pedido_id = ?`,
        [pedidoId]
      );

      pedido.itens = itensRows;
      res.status(201).json(pedido);
    } catch (err) {
      await conn.rollback();
      console.error(err);
      res.status(500).json({ message: 'Erro interno ao criar pedido' });
    } finally {
      conn.release();
    }
  }
);

/**
 * GET /api/pedidos           – lista os pedidos do usuário autenticado
 *      ?limit=&offset=
 */
router.get('/', authenticate, async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100);
  const offset = Math.max(parseInt(req.query.offset) || 0, 0);

  const [pedidos] = await pool.execute(
    `SELECT * FROM pedidos WHERE usuario_id = ? ORDER BY criado_em DESC LIMIT ? OFFSET ?`,
    [req.userId, limit, offset]
  );

  // opcional: inclui itens de cada pedido (pode ser caro, mas ok para demo)
  for (const p of pedidos) {
    const [itens] = await pool.execute(
      `SELECT pi.id, pi.produto_id, pi.quantidade, pi.preco_unitario,
              (pi.quantidade * pi.preco_unitario) AS subtotal,
              p.nome AS produto_nome
         FROM pedido_itens pi
         JOIN produtos p ON pi.produto_id = p.id
        WHERE pi.pedido_id = ?`,
      [p.id]
    );
    p.itens = itens;
  }

  res.json(pedidos);
});

/**
 * GET /api/pedidos/:id      – detalhes de um pedido (somente do dono ou admin)
 */
router.get('/:id', authenticate, async (req, res) => {
  const [rows] = await pool.execute('SELECT * FROM pedidos WHERE id = ?', [req.params.id]);
  if (!rows.length) return res.status(404).json({ message: 'Pedido não encontrado' });

  const pedido = rows[0];
  if (pedido.usuario_id !== req.userId) {
    return res.status(403).json({ message: 'Acesso não permitido' });
  }

  const [itens] = await pool.execute(
    `SELECT pi.id, pi.produto_id, pi.quantidade, pi.preco_unitario,
            (pi.quantidade * pi.preco_unitario) AS subtotal,
            p.nome AS produto_nome
       FROM pedido_itens pi
       JOIN produtos p ON pi.produto_id = p.id
      WHERE pi.pedido_id = ?`,
    [pedido.id]
  );
  pedido.itens = itens;
  res.json(pedido);
});

/**
 * PATCH /api/pedidos/:id/status   – mudar status (ex.: PAGO → ENVIADO)
 * body: { status: "ENVIADO" }
 */
router.patch(
  '/:id/status',
  authenticate,
  body('status').isIn(['ABERTO', 'PAGO', 'ENVIADO', 'ENTREGUE', 'CANCELADO']),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const [pedidoRows] = await pool.execute('SELECT * FROM pedidos WHERE id = ?', [req.params.id]);
    if (!pedidoRows.length) return res.status(404).json({ message: 'Pedido não encontrado' });

    const pedido = pedidoRows[0];
    if (pedido.usuario_id !== req.userId) {
      return res.status(403).json({ message: 'Não autorizado' });
    }

    await pool.execute('UPDATE pedidos SET status = ? WHERE id = ?', [
      req.body.status,
      req.params.id,
    ]);
    const [atual] = await pool.execute('SELECT * FROM pedidos WHERE id = ?', [
      req.params.id,
    ]);
    res.json(atual[0]);
  }
);

/**
 * DELETE /api/pedidos/:id   – cancelar pedido (só se ainda estiver ABERTO)
 */
router.delete('/:id', authenticate, async (req, res) => {
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute('SELECT * FROM pedidos WHERE id = ? FOR UPDATE', [
      req.params.id,
    ]);
    if (!rows.length) {
      await conn.rollback();
      return res.status(404).json({ message: 'Pedido não encontrado' });
    }
    const pedido = rows[0];
    if (pedido.usuario_id !== req.userId) {
      await conn.rollback();
      return res.status(403).json({ message: 'Não autorizado' });
    }
    if (pedido.status !== 'ABERTO') {
      await conn.rollback();
      return res
        .status(400)
        .json({ message: 'Somente pedidos com status ABERTO podem ser cancelados' });
    }

    // devolve estoque
    const [itens] = await conn.execute(
      'SELECT produto_id, quantidade FROM pedido_itens WHERE pedido_id = ?',
      [pedido.id]
    );
    for (const i of itens) {
      await conn.execute(
        'UPDATE estoque SET quantidade = quantidade + ? WHERE produto_id = ?',
        [i.quantidade, i.produto_id]
      );
    }

    // muda status para CANCELADO
    await conn.execute('UPDATE pedidos SET status = "CANCELADO" WHERE id = ?', [pedido.id]);

    await conn.commit();
    res.status(204).send();
  } catch (err) {
    await conn.rollback();
    console.error(err);
    res.status(500).json({ message: 'Erro ao cancelar pedido' });
  } finally {
    conn.release();
  }
});

export default router;
